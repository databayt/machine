//! readiness — Machine as the control room over this computer's configuration.
//!
//! kun owns every check and every fix (`<kun>/.claude/machine/readiness.json` and
//! `<kun>/.claude/skills/provision/scripts/provision.mjs`). This feature loads the catalog, runs the
//! script, streams its NDJSON to the page, and does the three small fixes that are not the runner's
//! (open Terminal, open a link, message an owner). Nothing here probes the computer itself.
//!
//! Commands: `readiness_state`, `readiness_run`, `readiness_cancel`, `readiness_fix`,
//! `readiness_ack`, `readiness_bootstrap`, `readiness_bootstrap_line`, `readiness_uninstall`, `readiness_uninstall_terminal`, `heal_with_agent`, `readiness_agents_tools`,
//! `readiness_doctor`, `readiness_doctor_fix`. The doctor also runs by itself in the background (`auto_doctor`).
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

/// Opens a terminal running `line`; the config feature uses it to load secrets.
///
/// # Errors
/// When `osascript` fails on macOS, or when no terminal window can be opened on this computer.
pub async fn run_in_terminal(line: &str) -> Result<(), String> {
    match fix::open_terminal(line).await.map_err(|e| e.to_string())? {
        fix::Opened::Window => Ok(()),
        fix::Opened::TerminalTab => Err("No terminal window could be opened; run the command in the Terminal tab".to_owned()),
    }
}

/// Single-quotes text for a POSIX shell.
#[must_use]
pub fn shell_quote(text: &str) -> String {
    fix::shell_quote(text)
}

/// `readiness_state` — the catalog's steps for this computer with where each stands.
#[tauri::command]
async fn readiness_state() -> Result<ReadinessView, ReadinessError> {
    tokio::task::spawn_blocking(|| {
        let (catalog, state) = load_all();
        catalog::view(catalog.as_ref(), &Scope::current(), state.as_ref())
    })
    .await
    .map_err(|e| ReadinessError::Other(e.to_string()))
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
    let _guard = run::acquire()?;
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
/// never run: it comes back as a handoff for `readiness_uninstall_terminal`. One run at a time.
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
    let _guard = run::acquire()?;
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

/// `readiness_uninstall_terminal` — opens Terminal on one handoff. The command is the catalog's,
/// read from disk here; the webview only names the step. `None`: a window opened. `Some(line)`: none
/// could, and the person runs `line` in the app's Terminal tab.
#[tauri::command]
async fn readiness_uninstall_terminal(id: String) -> Result<Option<String>, ReadinessError> {
    if !catalog::valid_id(&id) {
        return Err(ReadinessError::BadId(id));
    }
    let kun = crate::engine::kun_dir();
    let catalog = catalog::load(&kun)?;
    let step = catalog
        .steps
        .iter()
        .find(|s| s.id == id)
        .ok_or(ReadinessError::UnknownStep(id))?;
    let line = fix::uninstall_line(fix::LineShell::host(), &kun, step)?;
    Ok(match fix::open_terminal(&line).await? {
        fix::Opened::Window => None,
        fix::Opened::TerminalTab => Some(line),
    })
}

/// `readiness_cancel` — stops the run that is going; false when none is.
#[tauri::command]
fn readiness_cancel() -> bool {
    run::cancel()
}

/// `readiness_fix` — does what the step's `fix.kind` says: the runner for `auto`, Terminal for
/// `terminal`, the opener for `link`, a message to the owner for `request`.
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
            let _guard = run::acquire()?;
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
            let opened = fix::open_terminal(&line).await?;
            let note = step.fix.as_ref().and_then(|f| f.message.clone());
            Ok(fix::terminal_outcome(kind, note, &line, opened))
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

/// `readiness_bootstrap` — a computer with no kun checkout: opens the keystone installer in a terminal
/// (or hands back the line for the Terminal tab). The line is fixed here, never sent from the page.
#[tauri::command]
async fn readiness_bootstrap() -> Result<FixOutcome, ReadinessError> {
    fix::bootstrap().await
}

/// `readiness_bootstrap_line` — the installer one-liner for this computer's OS, to show and copy.
#[tauri::command]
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

/// `heal_with_agent` — starts the default driver (Claude) in the kun folder with the provision
/// skill, streaming the driver's events. Shares the one-run lock with `readiness_run`.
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
    let _guard = run::acquire()?;
    heal_run(&ids, |e| {
        let _ = channel.send(e);
    })
    .await
}

/// Runs the default driver (Claude) with the provision skill over `ids`. The caller holds the lock.
async fn heal_run(
    ids: &[String],
    emit: impl FnMut(crate::driver::Event) + Send,
) -> Result<(), ReadinessError> {
    let job = crate::driver::Job {
        job_id: format!("heal-{}", now_secs()),
        driver: crate::driver::DriverKind::Claude,
        prompt: format!("Use the provision skill to heal: {}", ids.join(", ")),
        cwd: crate::engine::kun_dir().display().to_string(),
        session: None,
        timeout_secs: Some(1800),
        extra_args: Vec::new(),
        env: Vec::new(),
        permission_mode: crate::driver::PermissionMode::Auto,
        seat: None,
    };
    crate::driver::run(&job, emit)
        .await
        .map_err(|e| ReadinessError::Other(e.to_string()))
}

/// Whether Claude is signed in here: `claude auth status --json`, 15 seconds at most. Any failure
/// (not installed, no answer) is "no".
async fn claude_signed_in() -> bool {
    let dirs = crate::driver::search_dirs();
    let Some(bin) = crate::driver::find_driver(crate::driver::DriverKind::Claude, &dirs) else {
        return false;
    };
    let mut cmd = crate::quiet::hidden(tokio::process::Command::new(bin));
    cmd.args(["auth", "status", "--json"])
        .env("PATH", crate::driver::run_path(&dirs))
        .stdin(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true);
    match tokio::time::timeout(Duration::from_secs(15), cmd.output()).await {
        Ok(Ok(out)) => heal::parse_logged_in(&String::from_utf8_lossy(&out.stdout)),
        _ => false,
    }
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
/// if steps still fail and Claude is signed in, let the agent finish them. Each phase writes its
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
        let signed = if done.complete && !done.heal { claude_signed_in().await } else { false };
        let plan = heal::first_plan(&heal::FirstRun {
            catalog_present: true,
            gate,
            done,
            claude_signed_in: signed,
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
        let _guard = run::acquire()?;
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
        if !ids.is_empty()
            && let Ok(_guard) = run::acquire()
        {
            let sink = app.clone();
            let result = run::provision(&crate::engine::kun_dir(), Mode::Check, &ids, &scope, &mut |e| {
                let _ = sink.emit("readiness:event", e);
            })
            .await;
            if let Err(e) = result {
                tracing::debug!("the automatic doctor did not run: {e}");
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

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("readiness")
        .invoke_handler(tauri::generate_handler![
            readiness_state,
            readiness_run,
            readiness_cancel,
            readiness_fix,
            readiness_ack,
            readiness_bootstrap,
            readiness_bootstrap_line,
            readiness_uninstall,
            readiness_uninstall_terminal,
            heal_with_agent,
            readiness_agents_tools,
            readiness_doctor,
            readiness_doctor_fix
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
