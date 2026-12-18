//! drive — runs a `DriverKind::Native` job: Kun's own agent loop inside the app, on the `OmniRoute` gateway. `driver::run`
//! hands the job here; the events come back as the usual `driver::Event`s.
//!
//! - Only the `OmniRoute` route is exposed. A missing gateway key is an `error` event, not a panic.
//! - The permission mode follows `PermissionMode::flag()`: plan and read-only are `Mode::Plan`, auto is `Mode::Auto`.
//!   Nobody can be asked yet (the approver is `Headless`), so a call that needs a yes is refused, with the reason.
//!   Settings deny rules and hooks still apply through `Setup`.
//! - Environment is per run: `Job.env` (profile secrets, the run token `KUN_BUS_RUN`) reaches `${VAR}` in MCP files,
//!   MCP servers, hooks and every process a tool starts. The process environment is never written; the app runs
//!   several jobs at once.
//! - Stopping: the chat stops a job by dropping this future. `Stop` flips the loop's cancel watch when it drops,
//!   which makes `bash` kill its whole process group; background shells die with the run's state. A timeout drops
//!   the future the same way.

use std::{path::{Path, PathBuf}, sync::Arc, time::{Duration, Instant}};

use tokio::sync::{mpsc, watch};

use super::{
    events::to_driver,
    model::{Message, Role},
    policy::{Headless, Mode},
    route::{Resolved, Route, resolve},
    run::{Deps, Gate, RunConfig, RunEvent, Stop as Ended, run as run_loop},
    session::{self, Session},
    setup::{Options, Setup},
    tools,
};
use crate::driver::{DriverError, DriverKind, Event, Job, MAX_PROMPT_BYTES, PermissionMode, run_path, search_dirs, validate_extras};

const DEFAULT_TIMEOUT_SECS: u32 = 30 * 60;
const MAX_TURNS: u32 = 30;

/// Flips the cancel watch when the run is dropped (a stop, a timeout), so a tool running in its own task notices.
struct Stop(watch::Sender<bool>);

impl Drop for Stop {
    fn drop(&mut self) {
        let _ = self.0.send(true);
    }
}

/// The agent's mode for a job, grouped like `PermissionMode::flag()`.
#[must_use]
pub const fn mode_for(p: PermissionMode) -> Mode {
    match p {
        PermissionMode::Plan | PermissionMode::ReadOnly => Mode::Plan,
        PermissionMode::Auto | PermissionMode::Manual | PermissionMode::AcceptEdits | PermissionMode::Bypass => Mode::Auto,
    }
}

/// The value of the last `flag` in `[flag, value, …]` extras.
fn pair<'a>(job: &'a Job, flag: &str) -> Option<&'a str> {
    job.extra_args.as_chunks::<2>().0.iter().rev().find(|p| p[0] == flag).map(|p| p[1].as_str())
}

fn check(job: &Job) -> Result<(), DriverError> {
    if job.prompt.trim().is_empty() {
        return Err(DriverError::Invalid("empty prompt"));
    }
    if job.prompt.len() > MAX_PROMPT_BYTES {
        return Err(DriverError::Invalid("prompt too large"));
    }
    if job.session.as_deref().is_some_and(|s| !session::valid_id(s)) {
        return Err(DriverError::Invalid("session id"));
    }
    validate_extras(job)?;
    if !Path::new(&job.cwd).is_dir() {
        return Err(DriverError::Invalid("cwd is not a folder"));
    }
    Ok(())
}

/// Runs a native job to completion on the `OmniRoute` route, calling `emit` for every event.
///
/// # Errors
/// When the job is invalid or the run times out. A run that cannot start (no gateway key) is an `error` event.
pub async fn run(job: &Job, mut emit: impl FnMut(Event) + Send) -> Result<(), DriverError> {
    debug_assert_eq!(job.driver, DriverKind::Native);
    check(job)?;
    let dir = match session::default_dir() {
        Ok(d) => d,
        Err(e) => {
            emit(Event::Error { message: format!("the agent's session folder: {e}") });
            return Ok(());
        }
    };
    drive(job, emit, resolve(Route::OmniRoute, pair(job, "--model")), &dir, dirs::home_dir()).await
}

/// The run itself, with the model (or why there is none), the session folder and the home folder given; tests pass a
/// scripted model and a bare home so the person's own settings and hooks stay out.
pub(crate) async fn drive(job: &Job, mut emit: impl FnMut(Event) + Send, resolved: Result<Resolved, String>, dir: &Path, home: Option<PathBuf>) -> Result<(), DriverError> {
    check(job)?;
    let resolved = match resolved {
        Ok(r) => r,
        Err(message) => {
            emit(Event::Error { message });
            return Ok(());
        }
    };
    let secs = job.timeout_secs.unwrap_or(DEFAULT_TIMEOUT_SECS);
    tokio::time::timeout(Duration::from_secs(u64::from(secs)), go(job, emit, resolved, dir, home)).await.map_err(|_| DriverError::Timeout(secs))
}

/// This run's variables for the processes it starts: the job's own, and the dirs the CLIs were found in (a Finder
/// launch hands the app a bare PATH).
fn child_env(job: &Job) -> Vec<(String, String)> {
    let mut env = job.env.clone();
    let path = run_path(&search_dirs());
    if !path.is_empty() && !env.iter().any(|(k, _)| k == "PATH") {
        env.push(("PATH".to_owned(), path.to_string_lossy().into_owned()));
    }
    env
}

async fn go(job: &Job, mut emit: impl FnMut(Event) + Send, resolved: Resolved, dir: &Path, home: Option<PathBuf>) {
    let started = Instant::now();
    let id = job.session.clone().unwrap_or_else(session::new_id);
    let (session, mut messages) = match Session::open(dir, &id).and_then(|s| s.load().map(|m| (s, m))) {
        Ok(x) => x,
        Err(e) => return emit(Event::Error { message: format!("the agent's session {id}: {e}") }),
    };
    emit(Event::Started { session: id.clone() });
    let env = child_env(job);
    let cwd = PathBuf::from(&job.cwd);
    let mcp_files = job.extra_args.as_chunks::<2>().0.iter().filter(|p| p[0] == "--mcp-config").map(|p| PathBuf::from(&p[1])).collect();
    let opts = Options { cwd: cwd.clone(), home, mode: Some(mode_for(job.permission_mode)), mcp_files, session_id: id.clone(), transcript_path: dir.join(format!("{id}.jsonl")).display().to_string(), env: env.clone() };
    let setup = Setup::new(opts, Arc::new(Headless));
    let mut text = job.prompt.clone();
    match setup.gate.hooks().user_prompt(&text).await {
        Ok(extra) => text.extend(extra.map(|e| format!("\n\n{e}"))),
        Err(why) => return emit(Event::Error { message: format!("a UserPromptSubmit hook blocked the prompt: {why}") }),
    }
    let prompt = Message::user_text(&text);
    if let Err(e) = session.append(&prompt) {
        return emit(Event::Error { message: format!("the agent's session {id}: {e}") });
    }
    messages.push(prompt);

    let gate: Arc<dyn Gate> = setup.gate.clone();
    let task = tools::task_env(Arc::clone(&resolved.wire), Arc::clone(&gate), resolved.model.clone(), resolved.window, RunConfig::default().max_tokens);
    let ready = setup.finish(tools::registry(Some(task)), &resolved.model).await;
    let deps = Deps { wire: resolved.wire, tools: ready.tools.clone(), gate };
    let cfg = RunConfig { model: resolved.model, system: ready.system.clone(), max_turns: MAX_TURNS, window: resolved.window, cwd, mcp: ready.mcp.clone(), env: Arc::new(env), ..RunConfig::default() };
    let (tx, mut rx) = mpsc::unbounded_channel();
    let (flag, cancel) = watch::channel(false);
    let _stop = Stop(flag);
    let relay = async move {
        while let Some(ev) = rx.recv().await {
            let _ = match &ev {
                RunEvent::Message(m) => session.append(m),
                RunEvent::Compacted(all) => session.compacted(all),
                _ => Ok(()),
            };
            // One usage line at the end, not one per turn.
            if !matches!(ev, RunEvent::Usage(_)) {
                to_driver(&ev).into_iter().for_each(&mut emit);
            }
        }
        emit
    };
    let (outcome, mut emit) = tokio::join!(run_loop(&deps, &cfg, messages, tx, cancel), relay);
    let _ = setup.gate.hooks().stop().await;
    let u = &outcome.usage;
    emit(Event::Usage {
        input_tokens: Some(u.input_tokens + u.cache_read_tokens + u.cache_write_tokens),
        output_tokens: Some(u.output_tokens),
        cost_usd: None,
        turns: Some(u64::from(outcome.turns)),
        ms: u64::try_from(started.elapsed().as_millis()).ok(),
        context_pct: None,
    });
    let said = outcome.messages.iter().rev().find(|m| m.role == Role::Assistant && !m.text().trim().is_empty()).map(Message::text);
    match outcome.stop {
        Ended::Failed(message) => emit(Event::Error { message }),
        Ended::Done => emit(Event::Done { session: Some(id), ok: true, result: said }),
        Ended::MaxTurns => emit(Event::Done { session: Some(id), ok: false, result: Some(format!("The agent stopped after {MAX_TURNS} turns without finishing.")) }),
        Ended::Budget => emit(Event::Done { session: Some(id), ok: false, result: Some("The agent stopped: its token budget for the run is used up.".to_owned()) }),
        Ended::Cancelled => emit(Event::Done { session: Some(id), ok: false, result: said }),
    }
}
