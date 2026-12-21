//! Runs an opened plan step by step after the person's one Accept. kun's `plan next` picks, runs and judges one step; this owns
//! the loop, so leaving the chat does not stop it. It ends when the plan is done, a step fails or is held, or only the owner can
//! go on. Stop ends the step's whole process group and frees the step to run again.

use std::{
    collections::HashMap,
    future::Future,
    process::Stdio,
    sync::{Mutex, MutexGuard, PoisonError},
    time::Duration,
};

use serde::Deserialize;
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, BufReader},
    process::Command,
    task::AbortHandle,
};

use super::{
    config::{MAX_STEPS_RUN, STATUS_TIMEOUT, STEP_TIMEOUT},
    run::{node_and_script, run_script},
    types::{GabrielError, PlanRun, RunState, RunStep},
    validation::{next_args, stop_args},
};

/// What `plan next --json` prints: a line when a step starts, then its end.
#[derive(Debug, Clone, Deserialize)]
pub(super) struct Line {
    #[serde(default)]
    event: Option<String>,
    #[serde(default)]
    result: Option<String>,
    #[serde(default)]
    step: Option<RunStep>,
    #[serde(default)]
    missing: Vec<String>,
    #[serde(default)]
    refs: Vec<String>,
    #[serde(default)]
    reason: Option<String>,
}

/// How one `plan next` ended, as the plan stands after it. A step that ran and was accepted leaves the plan running, or waiting
/// for the next press when each step needs one. Pure.
pub(super) fn after(parent: &str, end: Line, once: bool) -> PlanRun {
    let state = match end.result.as_deref() {
        Some("ran") if once => RunState::Waiting,
        Some("ran") => RunState::Running,
        Some("done") => RunState::Done,
        Some("held") => RunState::Held,
        Some("needs-owner") => RunState::NeedsOwner,
        Some("busy") => RunState::Busy,
        Some("blocked") => RunState::Blocked,
        _ => RunState::Failed,
    };
    PlanRun { parent: parent.to_owned(), state, step: end.step, missing: end.missing, refs: end.refs, reason: end.reason }
}

/// Runs steps until the plan stops by itself. `next` runs one; `tell` hears every state. Pure but for those two.
pub(super) async fn drive<F, Fut>(parent: &str, once: bool, mut next: F, tell: impl Fn(PlanRun))
where
    F: FnMut() -> Fut,
    Fut: Future<Output = Result<Line, GabrielError>>,
{
    for _ in 0..MAX_STEPS_RUN {
        let now = match next().await {
            Ok(end) => after(parent, end, once),
            Err(e) => PlanRun { reason: Some(e.to_string()), ..PlanRun::of(parent, RunState::Failed) },
        };
        let on = now.state == RunState::Running;
        tell(now);
        if !on {
            return;
        }
    }
    tell(PlanRun { reason: Some("the plan ran more steps than it has".into()), ..PlanRun::of(parent, RunState::Failed) });
}

// ── the runs of this app ────────────────────────────────────────────────────
struct Entry {
    run: PlanRun,
    abort: Option<AbortHandle>,
}
static RUNS: Mutex<Option<HashMap<String, Entry>>> = Mutex::new(None);

fn runs() -> MutexGuard<'static, Option<HashMap<String, Entry>>> {
    RUNS.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The plan's run as it stands; `None` when this app has not run it.
pub(super) fn state_of(parent: &str) -> Option<PlanRun> {
    runs().as_ref()?.get(parent).map(|e| e.run.clone())
}

/// A run that was stopped hears nothing more.
fn tell(run: PlanRun) {
    if let Some(e) = runs().as_mut().and_then(|m| m.get_mut(&run.parent)).filter(|e| e.run.state == RunState::Running) {
        // A step that is over keeps its name until the next one starts.
        let step = run.step.clone().or_else(|| e.run.step.clone());
        e.run = PlanRun { step, ..run };
    }
}

/// Starts the plan, or gives back the run that is already going.
pub(super) fn start(parent: &str, once: bool) -> PlanRun {
    let name = parent.to_owned();
    start_with(parent, once, move || plan_next(&name))
}

fn start_with(parent: &str, once: bool, command: impl Fn() -> Result<Command, GabrielError> + Send + Sync + 'static) -> PlanRun {
    let mut all = runs();
    let map = all.get_or_insert_with(HashMap::new);
    if let Some(e) = map.get(parent).filter(|e| e.run.state == RunState::Running) {
        return e.run.clone();
    }
    let run = PlanRun::of(parent, RunState::Running);
    let name = parent.to_owned();
    // The entry goes in under the same lock the task's first word needs, so nothing it says is lost.
    let task = tauri::async_runtime::spawn(async move { drive(&name, once, || next_step(&name, command()), tell).await });
    map.insert(parent.to_owned(), Entry { run: run.clone(), abort: Some(task.inner().abort_handle()) });
    run
}

/// Ends the step that is running, with everything it started, and lets it run again. A busy plan has a step that GitHub shows as
/// running and this app does not run: its run may have died with the computer, so the person can free it here too.
pub(super) async fn stop(parent: &str) -> Option<PlanRun> {
    let (run, freed) = end(parent)?;
    for step in freed {
        free(&step).await;
    }
    Some(run)
}

/// The run after a stop, and the steps that may run again.
fn end(parent: &str) -> Option<(PlanRun, Vec<String>)> {
    let mut all = runs();
    let e = all.as_mut()?.get_mut(parent)?;
    let freed = match e.run.state {
        RunState::Running => {
            if let Some(a) = e.abort.take() {
                a.abort();
            }
            e.run.step.iter().map(|s| s.reference.clone()).collect()
        }
        RunState::Busy => std::mem::take(&mut e.run.refs),
        _ => return Some((e.run.clone(), Vec::new())),
    };
    e.run.state = RunState::Stopped;
    Some((e.run.clone(), freed))
}

/// Takes the running mark off a step whose run is dead. A failure leaves it, and the next run says the plan is busy.
async fn free(step: &str) {
    let _ = run_script(stop_args(step), STATUS_TIMEOUT).await;
}

/// Ends the group a step leads when it is dropped: the script waits on an agent, and killing the script alone leaves it working.
struct Group(Option<u32>);
impl Drop for Group {
    fn drop(&mut self) {
        let Some(pid) = self.0 else { return };
        let end = move |hard: bool| {
            let (program, args) = crate::install::kill_group_command(pid, hard);
            let _ = crate::quiet::hidden(std::process::Command::new(program)).args(args).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
        };
        std::thread::spawn(move || {
            end(false);
            if !cfg!(windows) {
                std::thread::sleep(Duration::from_secs(2));
                end(true);
            }
        });
    }
}

fn plan_next(parent: &str) -> Result<Command, GabrielError> {
    let (node, script, dirs) = node_and_script()?;
    let mut cmd = crate::quiet::hidden(Command::new(node));
    cmd.arg(script)
        .args(next_args(parent))
        .current_dir(crate::engine::kun_dir())
        .env("PATH", crate::driver::run_path(&dirs))
        .env("NO_COLOR", "1");
    Ok(cmd)
}

/// One `plan next`. A run that ended with no last word (too long, or killed) leaves its step marked as running: it is freed.
async fn next_step(parent: &str, command: Result<Command, GabrielError>) -> Result<Line, GabrielError> {
    let _busy = crate::health::busy(); // a silent update waits for the step
    let mut started = None;
    let end = run_step(parent, command?, &mut started).await;
    if let (Err(_), Some(step)) = (&end, &started) {
        free(&step.reference).await;
    }
    end
}

/// The line that names the step goes out as soon as it is read.
async fn run_step(parent: &str, mut cmd: Command, started: &mut Option<RunStep>) -> Result<Line, GabrielError> {
    cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
    #[cfg(unix)]
    cmd.process_group(0);
    let mut child = cmd.spawn().map_err(|e| GabrielError::Spawn(e.to_string()))?;
    let mut group = Group(child.id());
    let said = read(parent, child.stdout.take(), child.stderr.take(), started);
    let (last, err) = tokio::time::timeout(STEP_TIMEOUT, said).await.map_err(|_| GabrielError::Timeout(STEP_TIMEOUT.as_secs()))?;
    let _ = child.wait().await;
    group.0 = None;
    last.ok_or_else(|| GabrielError::Failed(super::run::detail("", &err)))
}

async fn read(
    parent: &str,
    out: Option<tokio::process::ChildStdout>,
    err: Option<tokio::process::ChildStderr>,
    started: &mut Option<RunStep>,
) -> (Option<Line>, String) {
    let errors = async {
        let mut text = Vec::new();
        if let Some(mut e) = err {
            let _ = (&mut e).take(64 * 1024).read_to_end(&mut text).await;
            // The rest is read and dropped: a closed pipe would end the step in the middle.
            let _ = tokio::io::copy(&mut e, &mut tokio::io::sink()).await;
        }
        String::from_utf8_lossy(&text).into_owned()
    };
    let lines = async {
        let mut last = None;
        let Some(out) = out else { return last };
        let mut lines = BufReader::new(out).lines();
        while let Ok(Some(text)) = lines.next_line().await {
            let Ok(line) = serde_json::from_str::<Line>(&text) else { continue };
            if line.event.as_deref() == Some("step") {
                started.clone_from(&line.step);
                tell(PlanRun { step: line.step, ..PlanRun::of(parent, RunState::Running) });
            } else if line.result.is_some() {
                last = Some(line);
            }
        }
        last
    };
    tokio::join!(lines, errors)
}

#[cfg(test)]
#[path = "runner_test.rs"]
mod tests;
