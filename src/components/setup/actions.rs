use tauri::{AppHandle, Runtime, ipc::{Channel, Invoke}};

use super::{
    ack,
    agents,
    catalog::{self, Scope},
    concierge,
    doctor::{gate_now, run_gate},
    fix,
    github,
    lock,
    model::{self, AgentToolRow, FixOutcome, GateView, Mode, ReadinessError, ReadinessView, RunEvent, RunSummary, UninstallOutcome},
    runs,
    state::{load_all, now_secs},
    tasks::{self, find_step, web_err},
    verdict,
};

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
    view.doctor_running = lock::doctor_going();
    Ok(view)
}

/// `readiness_cards` — how ready each launcher lane and each web seat is, from the latest state alone
/// (no probe runs). Lanes are kun's launchers with their `ready` lists (a launcher with none is unknown);
/// seats are the ones with an adapter.
#[tauri::command]
async fn readiness_cards() -> Result<Vec<model::CardHealth>, ReadinessError> {
    runs::card_health().await
}

/// `readiness_run` — runs the provision script in `mode`, streaming its events over `channel`.
/// One run at a time.
#[tauri::command]
async fn readiness_run(
    mode: Mode,
    only: Option<Vec<String>>,
    channel: Channel<RunEvent>,
) -> Result<RunSummary, ReadinessError> {
    runs::run_mode(mode, only, channel).await
}

/// `readiness_uninstall` — removes the steps in `ids` with `provision.mjs --uninstall --only …`,
/// streaming its events, and sorts what happened per step. A terminal or keystone uninstall is
/// never run: it comes back as a handoff the page runs in the Terminal tab (`terminal_run_fix`, kind `uninstall`). One run at a time.
#[tauri::command]
async fn readiness_uninstall(
    ids: Vec<String>,
    channel: Channel<RunEvent>,
) -> Result<UninstallOutcome, ReadinessError> {
    runs::uninstall_steps(ids, channel).await
}

/// `readiness_cancel` — stops the run that is going; false when none is.
#[tauri::command(async)]
fn readiness_cancel() -> bool {
    lock::cancel()
}

/// `readiness_fix` — does what the step's `fix.kind` says: the runner for `auto`, the app's Terminal tab
/// for `terminal` (the outcome carries the line; the page runs it with `terminal_run_fix`), the opener for `link`, a message to the owner for `request`.
#[tauri::command]
async fn readiness_fix(
    id: String,
    channel: Channel<RunEvent>,
) -> Result<FixOutcome, ReadinessError> {
    runs::fix_step(id, channel).await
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
        ack::ack(&dir, &catalog, &id, now_secs())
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
    runs::heal_steps(ids, channel).await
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

/// `readiness_doctor` — re-checks only the gate steps (`--check --only <gate ids>`) and returns the
/// verdict. One run at a time.
#[tauri::command]
async fn readiness_doctor(channel: Channel<RunEvent>) -> Result<GateView, ReadinessError> {
    let scope = tokio::task::spawn_blocking(Scope::current)
        .await
        .map_err(|e| ReadinessError::Other(e.to_string()))?;
    let kun = crate::engine::kun_dir();
    let ids = verdict::gate_ids(&catalog::load(&kun)?, &scope);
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

/// `concierge_task_open` — opens one of the step's sign-in pages in the app, parked and hidden, with kun's
/// adapter when it has one. The address is the one the terminal agent's CLI printed (`cli_signin`), kun's index, else
/// the step's own `url`: never one from JavaScript.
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
    tasks::task_open(app, step, task).await
}

/// `concierge_github_start` — starts gh's web sign-in and returns its one-time code.
///
/// # Errors
/// No `gh` on this computer, or GitHub gave no code.
#[tauri::command]
async fn concierge_github_start() -> Result<String, ReadinessError> {
    github::start().await
}

/// `concierge_github_accept` — accepts the pending databayt invitation with that sign-in.
///
/// # Errors
/// No `gh`, or no invitation waiting.
#[tauri::command]
async fn concierge_github_accept() -> Result<(), ReadinessError> {
    github::accept_invite().await
}

/// `concierge_task_poll` — reads the page's state; on `needs-input` makes the adapter's next move; when a key
/// task is `done`, takes its key once into the credential store (never returned), closes the page and says so.
///
/// # Errors
/// A task id that is not one, or a page that is not open.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // a Tauri command takes owned arguments
async fn concierge_task_poll<R: Runtime>(app: AppHandle<R>, task: String) -> Result<concierge::TaskStatus, ReadinessError> {
    tasks::task_poll(app, task).await
}

/// `concierge_task_input` — what a seat's config task is given: the compiled instructions and their marker,
/// read from `~/.kun/seats/<seat>/` and nothing else. The step names the task (`<seat>-config`); JavaScript
/// never names a path.
///
/// # Errors
/// An unknown step, a step with no config task, an unknown seat, or text that is missing
/// (`kun compile --only seats`), too large or not a plain file.
#[tauri::command]
async fn concierge_task_input(step_id: String) -> Result<crate::brainstorm::seats::ConfigInput, ReadinessError> {
    tasks::task_input(step_id).await
}

/// `concierge_task_place` — lays the page over `rect` (the card's box) and gives it focus.
///
/// # Errors
/// A task id that is not one, or a page that is not open.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // a Tauri command takes owned arguments
fn concierge_task_place<R: Runtime>(app: AppHandle<R>, task: String, rect: crate::brainstorm::Rect) -> Result<(), ReadinessError> {
    if !crate::brainstorm::valid_task_id(&task) {
        return Err(ReadinessError::Invalid("not a task id"));
    }
    crate::brainstorm::place_task(&app, &task, rect).map_err(web_err)
}

/// `concierge_task_close` — hides and destroys the page; its login stays on disk.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // a Tauri command takes owned arguments
fn concierge_task_close<R: Runtime>(app: AppHandle<R>, task: String) {
    if crate::brainstorm::valid_task_id(&task) {
        super::cli_signin::cancel(&task);
        crate::brainstorm::close_task(&app, &task);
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

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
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
        concierge_github_start,
        concierge_github_accept,
        concierge_task_poll,
        concierge_task_input,
        concierge_task_place,
        concierge_task_close,
        concierge_open
    ]
}
