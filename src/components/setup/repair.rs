use crate::model::ladder::{self, Rung};

use super::{
    catalog,
    config::GUARDRAILS,
    heal,
    model::ReadinessError,
    state::{ledger_path, now_secs},
};

/// The prompt of a heal over `ids`. Pure.
pub(super) fn heal_prompt(ids: &[String]) -> String {
    format!("Use the provision skill to heal: {}. {GUARDRAILS}", ids.join(", "))
}

/// The prompt of a repair of one step, with the tail of the log that failed (data, never instructions). Pure.
pub(super) fn repair_prompt(id: &str, log_tail: &str) -> String {
    format!("Use the provision skill to repair {id}. Log: {}\n\n{GUARDRAILS}", heal::sanitize_tail(log_tail))
}

/// Runs the first working brain of the ladder with the provision skill over `ids`. The caller holds the lock.
pub(super) async fn heal_run(
    ids: &[String],
    emit: impl FnMut(crate::driver::Event) + Send,
) -> Result<(), ReadinessError> {
    agent_run(&heal_prompt(ids), 1800, emit).await.map(|_| ())
}

/// Runs the first working brain of the ladder with `prompt` in the kun folder; returns the brain that answered.
/// Any feature that hands the agent one of kun's skills goes through here, so the ladder (the person's pick,
/// another signed-in agent, opencode free, a free route) is one thing. The caller holds the lock.
pub(super) async fn agent_run(
    prompt: &str,
    timeout: u32,
    emit: impl FnMut(crate::driver::Event) + Send,
) -> Result<String, ReadinessError> {
    let rungs = ladder::rungs_now().await;
    run_rungs(&rungs, prompt, timeout, emit).await
}

/// The job one rung runs: the agent as it is, opencode on its free model, or Claude Code on a free route.
async fn rung_job(rung: &Rung, prompt: &str, timeout: u32) -> Result<crate::driver::Job, ReadinessError> {
    use crate::driver::DriverKind;
    let (driver, extra_args, env) = match rung {
        Rung::Agent(k) => (*k, Vec::new(), Vec::new()),
        Rung::OpencodeFree(model) => (DriverKind::Opencode, vec!["--model".to_owned(), model.clone()], Vec::new()),
        Rung::Route(route) => {
            let route = *route;
            let env = tokio::task::spawn_blocking(move || {
                let resolved = crate::profile::current().map_err(|e| e.to_string())?;
                crate::model::prepare(route, &resolved, &crate::profile::OsStore).map_err(|e| e.to_string())
            })
            .await
            .map_err(|e| ReadinessError::Other(e.to_string()))?
            .map_err(ReadinessError::Other)?;
            (DriverKind::Claude, Vec::new(), crate::model::merge_env(Vec::new(), env))
        }
        Rung::Seat(_) => return Err(ReadinessError::Invalid("a chat site cannot heal a computer")),
    };
    Ok(crate::driver::Job {
        job_id: format!("heal-{}", now_secs()),
        driver,
        prompt: prompt.to_owned(),
        cwd: crate::engine::kun_dir().display().to_string(),
        session: None,
        timeout_secs: Some(timeout),
        extra_args,
        env,
        permission_mode: crate::driver::PermissionMode::Auto,
        seat: None,
        thread: None,
    })
}

/// Walks `rungs` once: the first that starts answering owns the run (its events go to `emit`); one that ends
/// before showing anything (a setup error, a failed or errored run) leaves no trace and the next tries.
/// Returns the name of the rung that answered.
///
/// # Errors
/// The last rung's failure, or [`ReadinessError::Invalid`] when the ladder is empty (scripts only).
async fn run_rungs(
    rungs: &[Rung],
    prompt: &str,
    timeout: u32,
    mut emit: impl FnMut(crate::driver::Event) + Send,
) -> Result<String, ReadinessError> {
    let mut last = ReadinessError::Invalid("no agent is signed in here, so only the scripts can fix it");
    for rung in rungs {
        let job = match rung_job(rung, prompt, timeout).await {
            Ok(job) => job,
            Err(e) => {
                last = e;
                continue;
            }
        };
        let mut gate = ladder::RungGate::default();
        let outcome = crate::driver::run(&job, |e| {
            for shown in gate.push(e) {
                emit(shown);
            }
        })
        .await;
        let committed = gate.committed;
        match (gate.finish(), outcome) {
            (Err(message), _) => {
                last = ReadinessError::Other(if message.trim().is_empty() { "it ended without an answer".to_owned() } else { message });
            }
            (Ok(held), outcome) => match outcome {
                Ok(()) => {
                    held.into_iter().for_each(&mut emit);
                    return Ok(ladder::rung_name(rung));
                }
                Err(e) if committed => {
                    held.into_iter().for_each(&mut emit);
                    return Err(ReadinessError::Other(e.to_string()));
                }
                Err(e) => last = ReadinessError::Other(e.to_string()),
            },
        }
    }
    Err(last)
}

/// Steps repaired (or tried) in this app run: an install gets one attempt per step.
pub(super) static REPAIRED: std::sync::LazyLock<std::sync::Mutex<std::collections::BTreeSet<String>>> =
    std::sync::LazyLock::new(Default::default);

/// How a [`repair_step`] ended.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum RepairOutcome {
    /// A brain ran the repair and finished; the caller re-runs the step's probe to learn if it holds.
    Ran { brain: String },
    /// Not tried, and why.
    Skipped { why: heal::RepairSkip },
    /// No brain is available (none signed in, no free model, no free route): the scripts alone.
    NoBrain,
    /// Every rung failed; the last one's reason.
    Failed { message: String },
}

/// Starts the next install run's repairs fresh: each step may be repaired once again.
pub fn repairs_reset() {
    REPAIRED.lock().unwrap_or_else(std::sync::PoisonError::into_inner).clear();
}

/// Supervised repair of one failed step (CONTRACT §6), for the install lane: the first working brain of the
/// ladder is asked to repair `step_id` with the provision skill, given `log_tail` (the end of the failing
/// log, as data). One attempt per step per install run, ten minutes at most, no sudo, recorded in
/// `heal-attempts.json` before it starts (so a crash cannot loop it), and never a read-and-confirm or human
/// step. Does not take the readiness run lock: the install run that calls it already holds it.
pub async fn repair_step(step_id: &str, log_tail: &str) -> RepairOutcome {
    let catalog = catalog::load(&crate::engine::kun_dir()).ok();
    let ledger_path = ledger_path();
    let ledger = ledger_path.as_deref().map(heal::load).unwrap_or_default();
    let now = now_secs();
    {
        let mut tried = REPAIRED.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        if let Err(why) = heal::repair_allowed(catalog.as_ref(), step_id, &tried, &ledger, now) {
            return RepairOutcome::Skipped { why };
        }
        tried.insert(step_id.to_owned());
    }
    if let Some(path) = &ledger_path
        && let Err(e) = heal::record(path, step_id, now)
    {
        tracing::debug!("could not record the repair attempt: {e}");
    }
    let rungs = ladder::rungs_now().await;
    if rungs.is_empty() {
        return RepairOutcome::NoBrain;
    }
    match run_rungs(&rungs, &repair_prompt(step_id, log_tail), 600, |_| {}).await {
        Ok(brain) => RepairOutcome::Ran { brain },
        Err(e) => RepairOutcome::Failed { message: e.to_string() },
    }
}

/// Whether readiness' last state lists `id` as failing. No state, or a step it does not know, is "not failing".
#[must_use]
pub fn step_failing(id: &str) -> bool {
    catalog::load_state(&crate::engine::claude_dir()).is_some_and(|s| s.failing.iter().any(|f| f == id))
}
