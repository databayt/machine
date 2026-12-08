//! readiness — Machine as the control room over this computer's configuration.
//!
//! kun owns every check and every fix (`<kun>/.claude/machine/readiness.json` and
//! `<kun>/.claude/skills/provision/scripts/provision.mjs`). This feature loads the catalog, runs the
//! script, streams its NDJSON to the page, and does the three small fixes that are not the runner's
//! (hand a line to the app's Terminal tab, open a link, message an owner). Nothing here probes the computer itself.
//!
//! Commands: `readiness_state`, `readiness_run`, `readiness_cancel`, `readiness_fix`,
//! `readiness_ack`, `readiness_bootstrap`, `readiness_bootstrap_line`, `readiness_uninstall`, `heal_with_agent`, `readiness_agents_tools`,
//! `readiness_doctor`, `readiness_doctor_fix`, `readiness_cards`, `concierge_task_input`. The doctor also runs by itself in the background (`auto_doctor`).
//!
//! The doctor is the gate: the steps flagged `gate` (`core` or `extra`) that apply to this person's
//! departments. Its level (green, orange, red or unknown) is computed from the latest state
//! (`catalog::gate_view`); only red blocks. `readiness_doctor` re-checks only those steps,
//! `readiness_doctor_fix` runs the auto fixes for the failing ones.

use std::{path::PathBuf, time::Duration};

use tauri::{
    AppHandle, Emitter, Runtime,
    ipc::Channel,
    plugin::{Builder, TauriPlugin},
};

#[path = "agents.rs"]
mod agents;
#[path = "catalog.rs"]
mod catalog;
#[path = "concierge.rs"]
pub mod concierge;
#[path = "fix.rs"]
mod fix;
#[path = "heal.rs"]
mod heal;
#[path = "model.rs"]
pub mod model;
#[path = "run.rs"]
mod run;
#[path = "uninstall.rs"]
mod uninstall;

use crate::brain::ladder::{self, Rung};
use catalog::Scope;
pub use model::{GateLevel, GateView, ReadinessBeat};
use model::{
    AgentToolRow, Catalog, FixKind, FixOutcome, Mode, ReadinessError, ReadinessState,
    ReadinessView, RunEvent, RunSummary, UninstallOutcome,
};

/// The kun login readiness requests go to.
const OWNER: &str = "abdout";

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

/// Now as `YYYY-MM-DDTHH:MM:SSZ`.
#[must_use]
pub fn iso_now() -> String {
    catalog::iso(now_secs())
}

/// Re-checks only `seat.<seat>.*` in the background (`--check --only …`), after the seat's cache file
/// changed. Waits up to a minute for a run that is going; never blocks the caller and never raises.
pub fn recheck_seat(seat: &str) {
    let seat = seat.to_owned();
    tauri::async_runtime::spawn(async move {
        let Ok((scope, Some(catalog))) = tokio::task::spawn_blocking(|| (Scope::current(), catalog::load(&crate::engine::kun_dir()).ok())).await else {
            return;
        };
        let ids = catalog::seat_step_ids(&catalog, &scope, &seat);
        if ids.is_empty() {
            return;
        }
        let Some(_guard) = acquire_within(Duration::from_mins(1), Duration::from_secs(5)).await else { return };
        if let Err(e) = run::provision(&crate::engine::kun_dir(), Mode::Check, &ids, &scope, &mut |_| {}).await {
            tracing::debug!("the {seat} re-check did not run: {e}");
        }
    });
}

fn ledger_path() -> Option<PathBuf> {
    crate::pack::machine_dir()
        .ok()
        .map(|d| d.join("heal-attempts.json"))
}

fn load_all() -> (Option<Catalog>, Option<ReadinessState>) {
    let catalog = catalog::load(&crate::engine::kun_dir()).ok();
    (catalog, catalog::load_state(&crate::engine::claude_dir()))
}

/// The heartbeat's readiness field, from the state file; `None` before the first run.
#[must_use]
pub fn beat() -> Option<ReadinessBeat> {
    let state = catalog::load_state(&crate::engine::claude_dir())?;
    let catalog = catalog::load(&crate::engine::kun_dir()).ok();
    Some(catalog::beat(
        &state,
        catalog.as_ref(),
        &Scope::current(),
        now_secs(),
    ))
}

/// The doctor's verdict from the latest state: unknown (never blocking) when no state or no catalog
/// is here. Blocking: reads files.
#[must_use]
pub fn gate() -> GateView {
    let (catalog, state) = load_all();
    gate_of(catalog.as_ref(), state.as_ref(), &Scope::current())
}

/// [`gate`] over what was loaded: no catalog is unknown, never red (the setup screen leads from there).
fn gate_of(catalog: Option<&Catalog>, state: Option<&ReadinessState>, scope: &Scope) -> GateView {
    catalog.map_or_else(GateView::default, |c| catalog::gate_view(state, c, scope))
}

/// Failing catalog steps the health pass may fix by itself (auto, under the attempt cap).
#[must_use]
pub fn failing_auto_steps() -> Vec<String> {
    let (Ok(catalog), Some(state)) = (
        catalog::load(&crate::engine::kun_dir()),
        catalog::load_state(&crate::engine::claude_dir()),
    ) else {
        return Vec::new();
    };
    let ledger = ledger_path().map(|p| heal::load(&p)).unwrap_or_default();
    heal::candidates(&catalog, &Scope::current(), &state, &ledger, now_secs())
}

/// Fixes one step with `provision.mjs --complete --only <id>`, counting the attempt. Blocking: the
/// health pass calls it from its worker thread.
///
/// # Errors
/// When the step id is bad, a run is already going, or the step is still failing afterwards.
pub fn heal_step(id: &str) -> Result<(), String> {
    if !catalog::valid_id(id) {
        return Err(ReadinessError::BadId(id.to_owned()).to_string());
    }
    if catalog::load(&crate::engine::kun_dir()).is_ok_and(|c| heal::is_ack(&c, id)) {
        return Err(format!("step {id} is read-and-confirm: only the person does it"));
    }
    let _guard = run::acquire().map_err(|e| e.to_string())?;
    if let Some(path) = ledger_path() {
        heal::record(&path, id, now_secs()).map_err(|e| e.to_string())?;
    }
    let only = [id.to_owned()];
    let summary = tokio::runtime::Handle::try_current()
        .map_err(|e| e.to_string())?
        .block_on(run::provision(
            &crate::engine::kun_dir(),
            Mode::Complete,
            &only,
            &Scope::current(),
            &mut |_| {},
        ))
        .map_err(|e| e.to_string())?;
    if summary.failing.iter().any(|f| f == id) {
        Err("still failing after the fix".to_owned())
    } else {
        Ok(())
    }
}

/// The terminal line for `kind` (`fix`, `uninstall`, `bootstrap`) and the step `id`, rebuilt here from
/// kun's catalog; the page never sends command text. The terminal feature runs it in its own tab.
///
/// # Errors
/// On an unknown kind, an unsafe or unknown id, a step without that terminal line, or no catalog.
pub fn terminal_fix_line(kind: &str, id: Option<&str>) -> Result<String, String> {
    let kun = crate::engine::kun_dir();
    // Refused before anything is read from disk.
    if matches!(kind, "fix" | "uninstall") && id.is_none_or(|i| !catalog::valid_id(i)) {
        return Err("not a step id".to_owned());
    }
    let catalog = if matches!(kind, "fix" | "uninstall") {
        Some(catalog::load(&kun).map_err(|e| e.to_string())?)
    } else {
        None
    };
    fix::resolve_line(fix::LineShell::host(), &kun, catalog.as_ref(), kind, id).map_err(|e| e.to_string())
}

/// Single-quotes text for a POSIX shell.
#[must_use]
pub fn shell_quote(text: &str) -> String {
    fix::shell_quote(text)
}

/// `readiness_state` — the catalog's steps for this computer with where each stands.
#[tauri::command]
async fn readiness_state() -> Result<ReadinessView, ReadinessError> {
    let mut view = tokio::task::spawn_blocking(|| {
        let (catalog, state) = load_all();
        catalog::view(catalog.as_ref(), &Scope::current(), state.as_ref())
    })
    .await
    .map_err(|e| ReadinessError::Other(e.to_string()))?;
    // A page opened while the launch doctor runs missed its start event.
    view.doctor_running = run::doctor_going();
    Ok(view)
}

/// `readiness_cards` — how ready each launcher lane and each web seat is, from the latest state alone
/// (no probe runs). Lanes are kun's launchers with their `ready` lists (a launcher with none is unknown);
/// seats are the ones with an adapter.
#[tauri::command]
async fn readiness_cards() -> Result<Vec<model::CardHealth>, ReadinessError> {
    tokio::task::spawn_blocking(|| {
        let (catalog, state) = load_all();
        let Some(catalog) = catalog else {
            return Ok(Vec::new());
        };
        let seats: Vec<String> = crate::web::seat_infos().into_iter().filter(|s| s.adapter).map(|s| s.id).collect();
        Ok(catalog::card_view(&catalog, state.as_ref(), &Scope::current(), &crate::launchers::lanes_ready(), &seats))
    })
    .await
    .map_err(|e| ReadinessError::Other(e.to_string()))?
}

/// `readiness_run` — runs the provision script in `mode`, streaming its events over `channel`.
/// One run at a time.
#[tauri::command]
async fn readiness_run(
    mode: Mode,
    only: Option<Vec<String>>,
    channel: Channel<RunEvent>,
) -> Result<RunSummary, ReadinessError> {
    if mode == Mode::Uninstall {
        return Err(ReadinessError::Invalid(
            "uninstalling goes through readiness_uninstall",
        ));
    }
    let _guard = acquire_person().await?;
    let scope = tokio::task::spawn_blocking(Scope::current)
        .await
        .map_err(|e| ReadinessError::Other(e.to_string()))?;
    run::provision(
        &crate::engine::kun_dir(),
        mode,
        &only.unwrap_or_default(),
        &scope,
        &mut |e| {
            let _ = channel.send(e);
        },
    )
    .await
}

/// `readiness_uninstall` — removes the steps in `ids` with `provision.mjs --uninstall --only …`,
/// streaming its events, and sorts what happened per step. A terminal or keystone uninstall is
/// never run: it comes back as a handoff the page runs in the Terminal tab (`terminal_run_fix`, kind `uninstall`). One run at a time.
#[tauri::command]
async fn readiness_uninstall(
    ids: Vec<String>,
    channel: Channel<RunEvent>,
) -> Result<UninstallOutcome, ReadinessError> {
    if ids.is_empty() {
        return Err(ReadinessError::Invalid("nothing to uninstall"));
    }
    if let Some(bad) = ids.iter().find(|i| !catalog::valid_id(i)) {
        return Err(ReadinessError::BadId(bad.clone()));
    }
    let mut only: Vec<String> = Vec::with_capacity(ids.len());
    for id in ids {
        if !only.contains(&id) {
            only.push(id);
        }
    }
    let _guard = acquire_person().await?;
    let scope = tokio::task::spawn_blocking(Scope::current)
        .await
        .map_err(|e| ReadinessError::Other(e.to_string()))?;
    let kun = crate::engine::kun_dir();
    let mut seen: Vec<RunEvent> = Vec::new();
    let summary = run::provision(&kun, Mode::Uninstall, &only, &scope, &mut |e| {
        seen.push(e.clone());
        let _ = channel.send(e);
    })
    .await?;
    let catalog = catalog::load(&kun).ok();
    Ok(uninstall::outcome(
        &only,
        &seen,
        catalog.as_ref(),
        summary.cancelled,
    ))
}

/// `readiness_cancel` — stops the run that is going; false when none is.
#[tauri::command(async)]
fn readiness_cancel() -> bool {
    run::cancel()
}

/// `readiness_fix` — does what the step's `fix.kind` says: the runner for `auto`, the app's Terminal tab
/// for `terminal` (the outcome carries the line; the page runs it with `terminal_run_fix`), the opener for `link`, a message to the owner for `request`.
#[tauri::command]
async fn readiness_fix(
    id: String,
    channel: Channel<RunEvent>,
) -> Result<FixOutcome, ReadinessError> {
    if !catalog::valid_id(&id) {
        return Err(ReadinessError::BadId(id));
    }
    let kun = crate::engine::kun_dir();
    let catalog = catalog::load(&kun)?;
    let step = catalog
        .steps
        .iter()
        .find(|s| s.id == id)
        .ok_or_else(|| ReadinessError::UnknownStep(id.clone()))?;
    let kind = step.fix.as_ref().map_or(FixKind::Auto, |f| f.kind);
    let done = |message: Option<String>| FixOutcome {
        kind,
        ok: true,
        message,
        command: None,
    };
    match fix::plan(fix::LineShell::host(), step, &kun)? {
        fix::Action::Provision(only) => {
            let _guard = acquire_person().await?;
            let scope = tokio::task::spawn_blocking(Scope::current)
                .await
                .map_err(|e| ReadinessError::Other(e.to_string()))?;
            let summary = run::provision(
                &kun,
                Mode::Complete,
                std::slice::from_ref(&only),
                &scope,
                &mut |e| {
                    let _ = channel.send(e);
                },
            )
            .await?;
            let failed = summary.failing.contains(&only);
            Ok(FixOutcome {
                kind,
                ok: !failed && !summary.cancelled,
                message: failed.then(|| "still failing after the fix".to_owned()),
                command: None,
            })
        }
        fix::Action::Terminal(line) => {
            let note = step.fix.as_ref().and_then(|f| f.message.clone());
            Ok(fix::terminal_outcome(kind, note, &line))
        }
        fix::Action::Link(url) => {
            fix::open_link(&url).await?;
            Ok(done(None))
        }
        fix::Action::Request(text) => {
            let api = crate::network::api::HttpApi::from_process()
                .map_err(|e| ReadinessError::Other(e.to_string()))?;
            crate::network::send_with(
                &api,
                OWNER,
                crate::network::model::MessageKind::Note,
                &text,
                None,
            )
            .await
            .map_err(|e| ReadinessError::Other(e.to_string()))?;
            Ok(done(Some(format!("sent to {OWNER}"))))
        }
    }
}

/// `readiness_bootstrap` — a computer with no kun checkout: the keystone installer's line. The page
/// runs it in the app's Terminal tab with `terminal_run_fix`; the line is fixed here, never sent from the page.
#[tauri::command]
async fn readiness_bootstrap() -> Result<FixOutcome, ReadinessError> {
    Ok(fix::bootstrap())
}

/// `readiness_bootstrap_line` — the installer one-liner for this computer's OS, to show and copy.
#[tauri::command(async)]
fn readiness_bootstrap_line() -> &'static str {
    fix::bootstrap_line(cfg!(windows))
}

/// `readiness_ack` — the person read a read-and-confirm step and says it is done: records it in
/// `<kun_home>/machine/acks.json`, which the step's probe reads. The page re-checks the step after.
#[tauri::command]
async fn readiness_ack(id: String) -> Result<(), ReadinessError> {
    if !catalog::valid_id(&id) {
        return Err(ReadinessError::BadId(id));
    }
    tokio::task::spawn_blocking(move || {
        let catalog = catalog::load(&crate::engine::kun_dir())?;
        let dir = crate::pack::machine_dir().map_err(|e| ReadinessError::Other(e.to_string()))?;
        fix::ack(&dir, &catalog, &id, now_secs())
    })
    .await
    .map_err(|e| ReadinessError::Other(e.to_string()))?
}

/// `heal_with_agent` — starts the first working brain of the ladder (the person's pick when signed in, any
/// other signed-in driver, opencode on a free model, a free route) in the kun folder with the provision
/// skill, streaming its events. Shares the one-run lock with `readiness_run`.
#[tauri::command]
async fn heal_with_agent(
    ids: Vec<String>,
    channel: Channel<crate::driver::Event>,
) -> Result<(), ReadinessError> {
    if ids.is_empty() {
        return Err(ReadinessError::Invalid("nothing to heal"));
    }
    if let Some(bad) = ids.iter().find(|i| !catalog::valid_id(i)) {
        return Err(ReadinessError::BadId(bad.clone()));
    }
    // Read-and-confirm steps are the person's: the agent is never asked to do them.
    let ids: Vec<String> = match catalog::load(&crate::engine::kun_dir()) {
        Ok(c) => ids.into_iter().filter(|i| !heal::is_ack(&c, i)).collect(),
        Err(_) => ids,
    };
    if ids.is_empty() {
        return Err(ReadinessError::Invalid("nothing to heal"));
    }
    let _guard = acquire_person().await?;
    heal_run(&ids, |e| {
        let _ = channel.send(e);
    })
    .await
}

/// What the agent may and may not do, after the step ids (and, for a repair, after the untrusted log).
const GUARDRAILS: &str = "Rules: work on one step at a time; run only the catalog's own fix commands for \
    that step, plus read-only diagnosis; no sudo; never delete anything outside ~/kun and ~/.kun; if a step \
    needs a person (a login, a code, a payment), stop and say so.";

/// The prompt of a heal over `ids`. Pure.
fn heal_prompt(ids: &[String]) -> String {
    format!("Use the provision skill to heal: {}. {GUARDRAILS}", ids.join(", "))
}

/// The prompt of a repair of one step, with the tail of the log that failed (data, never instructions). Pure.
fn repair_prompt(id: &str, log_tail: &str) -> String {
    format!("Use the provision skill to repair {id}. Log: {}\n\n{GUARDRAILS}", heal::sanitize_tail(log_tail))
}

/// Runs the first working brain of the ladder with the provision skill over `ids`. The caller holds the lock.
async fn heal_run(
    ids: &[String],
    emit: impl FnMut(crate::driver::Event) + Send,
) -> Result<(), ReadinessError> {
    let rungs = ladder::rungs_now().await;
    run_rungs(&rungs, &heal_prompt(ids), 1800, emit).await.map(|_| ())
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
                crate::brain::prepare(route, &resolved, &crate::profile::OsStore).map_err(|e| e.to_string())
            })
            .await
            .map_err(|e| ReadinessError::Other(e.to_string()))?
            .map_err(ReadinessError::Other)?;
            (DriverKind::Claude, Vec::new(), crate::brain::merge_env(Vec::new(), env))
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
static REPAIRED: std::sync::LazyLock<std::sync::Mutex<std::collections::BTreeSet<String>>> =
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

/// Eligible failing steps now, with the gate level.
async fn first_run_view(scope: Scope) -> Option<(GateLevel, Vec<String>)> {
    tokio::task::spawn_blocking(move || {
        let (catalog, state) = load_all();
        let catalog = catalog?;
        let level = catalog::gate_view(state.as_ref(), &catalog, &scope).level;
        let ids = state
            .as_ref()
            .map(|s| heal::first_run_steps(&catalog, &scope, s))
            .unwrap_or_default();
        Some((level, ids))
    })
    .await
    .ok()
    .flatten()
}

/// After the launch doctor, once per install: when kun is here and the gate is not green, run the
/// deterministic complete over the person's failing non-human steps (no model, no account), then,
/// if steps still fail and a brain is ready (any signed-in agent, opencode's free model, a free route),
/// let the agent finish them. Each phase writes its
/// marker first, so a crash never loops it. Tells the webview with `readiness:autoheal`
/// (`start`/`end`), the runner's events on `readiness:event` and the agent's on `readiness:heal-event`.
async fn first_run<R: Runtime>(app: &AppHandle<R>, scope: &Scope, fresh: bool) {
    let Ok(dir) = crate::pack::machine_dir() else { return };
    let marker = heal::first_marker_path(&dir);
    // Later launches only finish a first run that began (the agent phase after a sign-in).
    if !fresh && !marker.exists() {
        return;
    }
    let mut started = false;
    for _ in 0..2 {
        let done = heal::read_first_marker(&marker);
        let Some((gate, ids)) = first_run_view(scope.clone()).await else { break };
        let signed = if done.complete && !done.heal { !ladder::rungs_now().await.is_empty() } else { false };
        let plan = heal::first_plan(&heal::FirstRun {
            catalog_present: true,
            gate,
            done,
            brain_ready: signed,
            steps: ids.len(),
        });
        if plan == heal::FirstPlan::Nothing {
            break;
        }
        let phase = if plan == heal::FirstPlan::Complete { "complete" } else { "heal" };
        let Ok(_guard) = run::acquire() else { break };
        if heal::write_first_marker(&marker, phase, &ids, now_secs()).is_err() {
            break;
        }
        if !started {
            started = true;
            let _ = app.emit("readiness:autoheal", serde_json::json!({ "phase": "start", "ids": ids }));
        }
        if plan == heal::FirstPlan::Complete {
            let sink = app.clone();
            let result = run::provision(&crate::engine::kun_dir(), Mode::Complete, &ids, scope, &mut |e| {
                let _ = sink.emit("readiness:event", e);
            })
            .await;
            if let Err(e) = result {
                tracing::debug!("the first complete run failed: {e}");
            }
        } else {
            let sink = app.clone();
            if let Err(e) = heal_run(&ids, |e| {
                let _ = sink.emit("readiness:heal-event", e);
            })
            .await
            {
                tracing::debug!("the first agent run failed: {e}");
            }
        }
    }
    if started {
        if let Ok(g) = gate_now(scope.clone()).await {
            let _ = app.emit("readiness:gate", g);
        }
        let _ = app.emit("readiness:autoheal", serde_json::json!({ "phase": "end" }));
    }
}

/// `readiness_agents_tools` — drivers and tools merged with their catalog steps.
#[tauri::command]
async fn readiness_agents_tools() -> Result<Vec<AgentToolRow>, ReadinessError> {
    let tools = crate::tools::probe().await;
    tokio::task::spawn_blocking(move || {
        let (catalog, state) = load_all();
        agents::merge(
            &crate::driver::detect(),
            &tools,
            catalog.as_ref(),
            state.as_ref(),
        )
    })
    .await
    .map_err(|e| ReadinessError::Other(e.to_string()))
}

/// The gate verdict after a run, from the state the run just wrote.
async fn gate_now(scope: Scope) -> Result<GateView, ReadinessError> {
    tokio::task::spawn_blocking(move || {
        let (catalog, state) = load_all();
        let catalog = catalog.ok_or_else(|| {
            ReadinessError::NoCatalog(catalog::catalog_path(&crate::engine::kun_dir()).display().to_string())
        })?;
        Ok(catalog::gate_view(state.as_ref(), &catalog, &scope))
    })
    .await
    .map_err(|e| ReadinessError::Other(e.to_string()))?
}

/// Runs `mode` over `only`, streaming its events, then reports the gate.
async fn run_gate(
    mode: Mode,
    only: &[String],
    scope: Scope,
    channel: &Channel<RunEvent>,
) -> Result<GateView, ReadinessError> {
    if !only.is_empty() {
        let _guard = acquire_person().await?;
        run::provision(&crate::engine::kun_dir(), mode, only, &scope, &mut |e| {
            let _ = channel.send(e);
        })
        .await?;
    }
    gate_now(scope).await
}

/// `readiness_doctor` — re-checks only the gate steps (`--check --only <gate ids>`) and returns the
/// verdict. One run at a time.
#[tauri::command]
async fn readiness_doctor(channel: Channel<RunEvent>) -> Result<GateView, ReadinessError> {
    let scope = tokio::task::spawn_blocking(Scope::current)
        .await
        .map_err(|e| ReadinessError::Other(e.to_string()))?;
    let kun = crate::engine::kun_dir();
    let ids = catalog::gate_ids(&catalog::load(&kun)?, &scope);
    run_gate(Mode::Check, &ids, scope, &channel).await
}

/// `readiness_doctor_fix` — runs the fixes (`--complete --only <failing gate ids>`) for the gate
/// steps that fail, then returns the verdict. A step only a person can do stays failing. One run at
/// a time.
#[tauri::command]
async fn readiness_doctor_fix(channel: Channel<RunEvent>) -> Result<GateView, ReadinessError> {
    let scope = tokio::task::spawn_blocking(Scope::current)
        .await
        .map_err(|e| ReadinessError::Other(e.to_string()))?;
    let failing = gate_now(scope.clone()).await?.failing;
    run_gate(Mode::Complete, &failing, scope, &channel).await
}

/// The doctor on its own, once per launch, in the background: when no state exists, kun's catalog
/// changed since the state, or the app version differs from the one that last ran it. Check mode,
/// gate steps only. Skips quietly while another readiness run holds the lock. Tells the webview
/// through `readiness:event` (each runner event) and `readiness:gate` (the verdict at the end).
async fn auto_doctor<R: Runtime>(app: AppHandle<R>) {
    // Let the window come up first.
    tokio::time::sleep(Duration::from_secs(4)).await;
    doctor_then_first_run(app).await;
}

/// The Install screen finished: kun and its catalog are on this computer now, and the launch doctor
/// (which ran before the catalog existed and found nothing) never runs again, so run the same path once:
/// the doctor, then the first-run auto setup.
pub async fn after_install<R: Runtime>(app: AppHandle<R>) {
    doctor_then_first_run(app).await;
}

/// Calls `try_take` now and then every `step` until it gives something or `limit` has passed. `None` when
/// it never did.
async fn retry_until<T>(mut try_take: impl FnMut() -> Option<T>, limit: Duration, step: Duration) -> Option<T> {
    let deadline = tokio::time::Instant::now() + limit;
    loop {
        if let Some(v) = try_take() {
            return Some(v);
        }
        if tokio::time::Instant::now() + step > deadline {
            return None;
        }
        tokio::time::sleep(step).await;
    }
}

/// The lock as the background doctor, waiting up to `limit` for the run that holds it to end.
async fn acquire_doctor_within(limit: Duration, step: Duration) -> Option<run::Guard> {
    retry_until(|| run::acquire_doctor().ok(), limit, step).await
}

/// How long a person's action waits for a pre-empted doctor to stop.
const PREEMPT_WAIT: Duration = Duration::from_secs(20);

/// The lock for an action the person started. A background doctor is told to stop and given a moment;
/// a run the person started, the first-run setup and an agent heal are never pre-empted: those are Busy.
async fn acquire_person() -> Result<run::Guard, ReadinessError> {
    let busy = match run::acquire() {
        Ok(guard) => return Ok(guard),
        Err(e) => e,
    };
    if !run::preempt_doctor() {
        return Err(busy);
    }
    let guard = acquire_within(PREEMPT_WAIT, Duration::from_millis(100)).await.ok_or(busy)?;
    // The doctor may have ended before it saw the stop: its leftover must not stop this run.
    run::drain_cancel().await;
    Ok(guard)
}

/// The one-run lock, waiting up to `limit` for the run that holds it to end.
async fn acquire_within(limit: Duration, step: Duration) -> Option<run::Guard> {
    retry_until(|| run::acquire().ok(), limit, step).await
}

async fn doctor_then_first_run<R: Runtime>(app: AppHandle<R>) {
    let version = app.package_info().version.to_string();
    let marker = crate::pack::machine_dir().ok().map(|d| catalog::doctor_marker_path(&d));
    let last = marker.as_deref().and_then(catalog::read_doctor_marker);
    // A fresh install has never run the doctor; an existing one is never touched unattended.
    let fresh = last.is_none();
    let Ok((scope, Some(catalog), state)) = tokio::task::spawn_blocking(|| {
        let (catalog, state) = load_all();
        (Scope::current(), catalog, state)
    })
    .await
    else {
        return;
    };
    if catalog::needs_doctor(state.as_ref(), &catalog, last.as_deref(), &version) {
        let ids = catalog::gate_ids(&catalog, &scope);
        if !ids.is_empty() {
            // Another run is going: wait for it to end instead of marking the doctor as done. A marker
            // written now would make the next launch skip the doctor and the first-run auto setup.
            let Some(guard) = acquire_doctor_within(Duration::from_mins(10), Duration::from_secs(5)).await else {
                return;
            };
            // The page learns the lock is taken, so it shows a run and never offers a button that would find it Busy.
            let _ = app.emit("readiness:doctor", serde_json::json!({ "phase": "start" }));
            let sink = app.clone();
            let result = run::provision(&crate::engine::kun_dir(), Mode::Check, &ids, &scope, &mut |e| {
                let _ = sink.emit("readiness:event", e);
            })
            .await;
            drop(guard);
            let cancelled = matches!(&result, Ok(s) if s.cancelled);
            if let Err(e) = &result {
                tracing::debug!("the automatic doctor did not run: {e}");
            }
            let _ = app.emit("readiness:doctor", serde_json::json!({ "phase": "end", "cancelled": cancelled }));
            // A cancelled doctor (a person's action pre-empted it) leaves no marker: it runs again next launch.
            if cancelled {
                return;
            }
        }
        if let Some(m) = &marker {
            let _ = catalog::write_doctor_marker(m, &version);
        }
        if let Ok(g) = gate_now(scope.clone()).await {
            let _ = app.emit("readiness:gate", g);
        }
    }
    first_run(&app, &scope, fresh).await;
}

/// The step with this id, from kun's catalog on this computer.
fn find_step(id: &str) -> Result<model::Step, ReadinessError> {
    if !catalog::valid_id(id) {
        return Err(ReadinessError::BadId(id.to_owned()));
    }
    let catalog = catalog::load(&crate::engine::kun_dir())?;
    catalog.steps.into_iter().find(|s| s.id == id).ok_or_else(|| ReadinessError::UnknownStep(id.to_owned()))
}

#[allow(clippy::needless_pass_by_value)] // used as `map_err(web_err)`
fn web_err(e: crate::web::WebError) -> ReadinessError {
    ReadinessError::Other(e.to_string())
}

/// `concierge_task_open` — opens one of the step's sign-in pages in the app, parked and hidden, with kun's
/// adapter when it has one. The address is kun's index, else the step's own `url`: never one from JavaScript.
///
/// # Errors
/// An unknown step, a task the step does not list, no https page for it, or the window is gone.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // a Tauri command takes owned arguments
async fn concierge_task_open<R: Runtime>(
    app: AppHandle<R>,
    step: String,
    task: Option<String>,
) -> Result<String, ReadinessError> {
    use concierge::{index_url, page_task_id, step_tasks, step_url};
    let step = find_step(&step)?;
    if !concierge::is_person_step(&step) {
        return Err(ReadinessError::Invalid("this step is not one a person does"));
    }
    let dir = crate::engine::kun_dir().join("scripts/web/tasks");
    // A named task must be one the step lists; no task means the step's own plain page.
    let (id, url, adapter) = if let Some(task) = task {
        if !crate::web::valid_task_id(&task) || !step_tasks(&step).contains(&task.as_str()) {
            return Err(ReadinessError::Invalid("this step does not list that page"));
        }
        let url = std::fs::read_to_string(dir.join("index.json"))
            .ok()
            .and_then(|t| index_url(&t, &task))
            .filter(|u| !u.is_empty())
            .or_else(|| step_url(&step).map(str::to_owned));
        let path = dir.join(format!("{task}.js"));
        let adapter = std::fs::metadata(&path)
            .ok()
            .filter(|m| m.len() <= 256 * 1024)
            .and_then(|_| std::fs::read_to_string(&path).ok())
            .unwrap_or_default();
        (task, url, adapter)
    } else {
        (page_task_id(&step.id), step_url(&step).map(str::to_owned), String::new())
    };
    let url = url.ok_or(ReadinessError::Invalid("this page has no address yet"))?;
    crate::web::open_task_for(&app, &crate::web::TaskPage { id: id.clone(), url }, &adapter).map_err(web_err)?;
    Ok(id)
}

/// Keys a finished key task already stored this run, so a second poll never reads the page again.
static KEYS_TAKEN: std::sync::LazyLock<std::sync::Mutex<std::collections::HashSet<String>>> =
    std::sync::LazyLock::new(Default::default);

/// `concierge_task_poll` — reads the page's state; on `needs-input` makes the adapter's next move; when a key
/// task is `done`, takes its key once into the credential store (never returned), closes the page and says so.
///
/// # Errors
/// A task id that is not one, or a page that is not open.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // a Tauri command takes owned arguments
async fn concierge_task_poll<R: Runtime>(app: AppHandle<R>, task: String) -> Result<concierge::TaskStatus, ReadinessError> {
    use concierge::{TaskState, TaskStatus, key_provider, state_of};
    if !crate::web::valid_task_id(&task) {
        return Err(ReadinessError::Invalid("not a task id"));
    }
    let known = crate::web::known_seat_ids();
    let config_seat = crate::web::seats::config_seat(&task).filter(|s| known.iter().any(|k| k == s)).map(str::to_owned);
    let seen = crate::web::eval_task(&app, &task, crate::web::TASK_STATE_SCRIPT.to_owned()).await.map_err(web_err)?;
    let mut status = state_of(&seen);
    // The page's own words, whole: `state_of` clips them, and a config task's result is JSON.
    let mut raw = seen;
    match status.state {
        TaskState::NeedsInput => {
            // A config task is handed the compiled text for its seat; any other task gets nothing.
            let input = match &config_seat {
                Some(seat) => match crate::web::seats::kun_home().ok_or_else(|| "no home folder".to_owned()).and_then(|h| crate::web::seats::read_config_input(&h, seat, &known)) {
                    Ok(i) => serde_json::json!({ "text": i.text, "marker": i.marker }),
                    Err(e) => return Ok(TaskStatus::new(TaskState::Error, e)),
                },
                None => serde_json::json!({}),
            };
            let after = crate::web::eval_task(&app, &task, crate::web::task_step_script(&input)).await.map_err(web_err)?;
            status = state_of(&after);
            raw = after;
        }
        TaskState::YourTurn => crate::web::bring_to_front(&app),
        _ => {}
    }
    if status.state == TaskState::Done
        && let Some(seat) = &config_seat
    {
        let detail = raw.get("detail").and_then(serde_json::Value::as_str).unwrap_or_default();
        let Some(parsed) = crate::web::seats::parse_config_detail(detail) else {
            return Ok(TaskStatus::new(TaskState::Error, "the setup page finished but its result could not be read"));
        };
        let (dir, now, seat_id) = (crate::web::seats::cache_dir(), iso_now(), seat.clone());
        let wrote = tokio::task::spawn_blocking({
            let parsed = parsed.clone();
            move || match dir {
                Some(d) => crate::web::seats::update(&d, &seat_id, |prev| crate::web::seats::merge_config(prev, &parsed, &now)).map(|_| ()),
                None => Err(std::io::Error::other("no home folder")),
            }
        })
        .await
        .map_err(|e| ReadinessError::Other(e.to_string()))?;
        if let Err(e) = wrote {
            return Ok(TaskStatus::new(TaskState::Error, format!("the result could not be saved: {e}")));
        }
        recheck_seat(seat);
        status.detail = concierge::config_summary(&parsed);
    }
    if status.state == TaskState::Done {
        if let Some(provider) = key_provider(&task) {
            let first = KEYS_TAKEN.lock().unwrap_or_else(std::sync::PoisonError::into_inner).insert(task.clone());
            if first {
                let key = crate::web::eval_task(&app, &task, concierge::KEY_SCRIPT.to_owned()).await.map_err(web_err)?;
                let saved = match key.as_str().map(str::trim).filter(|k| !k.is_empty()) {
                    Some(k) => crate::brain::save_provider_key(provider.to_owned(), k.to_owned()).await,
                    None => Err("the page gave no key".to_owned()),
                };
                if let Err(e) = saved {
                    KEYS_TAKEN.lock().unwrap_or_else(std::sync::PoisonError::into_inner).remove(&task);
                    return Ok(TaskStatus::new(TaskState::Error, format!("the key could not be saved: {e}")));
                }
                status.stored = true;
            }
        }
        crate::web::close_task(&app, &task);
    }
    Ok(status)
}

/// `concierge_task_input` — what a seat's config task is given: the compiled instructions and their marker,
/// read from `~/.kun/seats/<seat>/` and nothing else. The step names the task (`<seat>-config`); JavaScript
/// never names a path.
///
/// # Errors
/// An unknown step, a step with no config task, an unknown seat, or text that is missing
/// (`kun compile --only seats`), too large or not a plain file.
#[tauri::command]
async fn concierge_task_input(step_id: String) -> Result<crate::web::seats::ConfigInput, ReadinessError> {
    let step = find_step(&step_id)?;
    let seat = concierge::step_tasks(&step)
        .into_iter()
        .find_map(crate::web::seats::config_seat)
        .map(str::to_owned)
        .ok_or(ReadinessError::Invalid("this step has no config page"))?;
    tokio::task::spawn_blocking(move || {
        let home = crate::web::seats::kun_home().ok_or_else(|| ReadinessError::Other("no home folder".to_owned()))?;
        crate::web::seats::read_config_input(&home, &seat, &crate::web::known_seat_ids()).map_err(ReadinessError::Other)
    })
    .await
    .map_err(|e| ReadinessError::Other(e.to_string()))?
}

/// `concierge_task_place` — lays the page over `rect` (the card's box) and gives it focus.
///
/// # Errors
/// A task id that is not one, or a page that is not open.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // a Tauri command takes owned arguments
fn concierge_task_place<R: Runtime>(app: AppHandle<R>, task: String, rect: crate::web::Rect) -> Result<(), ReadinessError> {
    if !crate::web::valid_task_id(&task) {
        return Err(ReadinessError::Invalid("not a task id"));
    }
    crate::web::place_task(&app, &task, rect).map_err(web_err)
}

/// `concierge_task_close` — hides and destroys the page; its login stays on disk.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // a Tauri command takes owned arguments
fn concierge_task_close<R: Runtime>(app: AppHandle<R>, task: String) {
    if crate::web::valid_task_id(&task) {
        crate::web::close_task(&app, &task);
    }
}

/// `concierge_open` — opens the step's own link outside the app: an https page, or the OS settings pane its
/// `deeplink` names. A `kun://` link is the app's own route and is handled in the page.
///
/// # Errors
/// An unknown step, or one with no address this app may open.
#[tauri::command]
async fn concierge_open(step: String) -> Result<(), ReadinessError> {
    let step = find_step(&step)?;
    let target = concierge::open_target(&step).ok_or(ReadinessError::Invalid("this step has no link to open"))?;
    fix::open_any(target).await
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("readiness")
        .invoke_handler(tauri::generate_handler![
            readiness_state,
            readiness_cards,
            readiness_run,
            readiness_cancel,
            readiness_fix,
            readiness_ack,
            readiness_bootstrap,
            readiness_bootstrap_line,
            readiness_uninstall,
            heal_with_agent,
            readiness_agents_tools,
            readiness_doctor,
            readiness_doctor_fix,
            concierge_task_open,
            concierge_task_poll,
            concierge_task_input,
            concierge_task_place,
            concierge_task_close,
            concierge_open
        ])
        .setup(|app, _api| {
            tauri::async_runtime::spawn(auto_doctor(app.clone()));
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
