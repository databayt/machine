use base64::{Engine as _, engine::general_purpose::STANDARD};
use tauri::{AppHandle, Runtime, State, Window, ipc::Invoke};

use super::{
    context::{handoff_dir, save_context},
    fix::{fix_line, fix_shell},
    config::FIX_GRID,
    registry::{Terminals, kill_all, notify, now_ms, write_to},
    session::{open_session, size},
    shell::Shell,
    types::{Attached, TerminalError, TerminalLane, TerminalList},
    window,
};
use crate::agents::{LauncherSpec, launcher_specs};

fn installed(spec: &LauncherSpec) -> bool {
    let dirs = crate::driver::search_dirs();
    crate::driver::find_binary(&spec.bin, &dirs).is_some()
        || crate::driver::DriverKind::ALL
            .into_iter()
            .any(|k| k.binary() == spec.bin && crate::driver::find_driver(k, &dirs).is_some())
}

/// `terminal_lanes` — the launchers the picker offers, with whether each program is installed.
#[tauri::command]
async fn terminal_lanes() -> Result<Vec<TerminalLane>, TerminalError> {
    tokio::task::spawn_blocking(|| {
        launcher_specs().map_err(TerminalError::NoCatalog).map(|all| {
            all.iter()
                .map(|s| TerminalLane { id: s.id.clone(), name: s.name.clone(), installed: installed(s), seed: s.seed_arg.is_some() })
                .collect()
        })
    })
    .await
    .map_err(|e| TerminalError::Pty(e.to_string()))?
}

/// `terminal_save_context` — writes a conversation (web content: a seat's transcript or a chat) to a
/// file in the handoff folder and returns its absolute path, for `terminal_open`'s `context`.
#[tauri::command]
async fn terminal_save_context(source: String, text: String) -> Result<String, TerminalError> {
    tokio::task::spawn_blocking(move || {
        let dir = handoff_dir()?;
        save_context(&dir, &source, &text, now_ms() / 1000).map(|p| crate::files::plain(&p).to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| TerminalError::Save(e.to_string()))?
}

/// `terminal_list` — the sessions in tab order and the active id.
#[tauri::command]
async fn terminal_list(state: State<'_, Terminals>) -> Result<TerminalList, TerminalError> {
    Ok(state.reg().list())
}

/// `terminal_open` — starts a shell (lane `local` or none) or a launcher inside a shell, makes it
/// the active session and returns its id. The page may pick the `id`; otherwise one is made. With
/// `context` (a path `terminal_save_context` returned) the launcher starts by reading that file.
#[tauri::command]
#[allow(clippy::too_many_arguments)] // the page's named arguments: one command, one IPC shape
async fn terminal_open<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, Terminals>,
    lane: Option<String>,
    cwd: Option<String>,
    cols: u16,
    rows: u16,
    id: Option<String>,
    context: Option<String>,
    origin: Option<String>,
    task: Option<String>,
) -> Result<String, TerminalError> {
    open_session(&app, &state, lane.as_deref(), cwd.as_deref(), cols, rows, id, context.as_deref(), origin.as_deref(), task.as_deref(), &Shell::host())
}

/// `terminal_attach` — the scrollback of a session, to replay before following the live events.
#[tauri::command]
async fn terminal_attach(state: State<'_, Terminals>, id: String) -> Result<Attached, TerminalError> {
    let (bytes, total) = state.reg().attach(&id)?;
    Ok(Attached { data: STANDARD.encode(bytes), total })
}

/// `terminal_write` — keystrokes (or a paste) into the terminal.
#[tauri::command]
async fn terminal_write(state: State<'_, Terminals>, id: String, data: String) -> Result<(), TerminalError> {
    write_to(&state, &id, &data)
}

/// `terminal_run_fix` — runs a readiness terminal fix in the app's own Terminal tab, never in a window
/// of another app. The page names the fix (`kind`, and the step or gist `id`); the line is looked up in
/// Rust. It opens a local shell, types the line and Enter, makes the session the active one and returns
/// its id.
#[tauri::command]
async fn terminal_run_fix<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, Terminals>,
    kind: String,
    id: Option<String>,
) -> Result<String, TerminalError> {
    let line = fix_line(&kind, id.as_deref())?;
    let sid = open_session(&app, &state, None, None, FIX_GRID.0, FIX_GRID.1, None, None, None, None, &fix_shell())?;
    // A line typed ahead waits in the pty until the shell reads it. The pty's Enter is a carriage
    // return in zsh, bash, Git Bash and `PowerShell` alike.
    if let Err(e) = write_to(&state, &sid, &format!("{line}\r")) {
        let gone = state.reg().remove(&sid);
        kill_all(gone.into_iter().collect());
        notify(&app);
        return Err(e);
    }
    state.reg().set_active(&sid)?;
    notify(&app);
    window::front(&app);
    Ok(sid)
}

/// `terminal_resize` — the page's grid changed.
#[tauri::command]
async fn terminal_resize(state: State<'_, Terminals>, id: String, cols: u16, rows: u16) -> Result<(), TerminalError> {
    let reg = state.reg();
    let io = reg.by_id.get(&id).and_then(|s| s.io.as_ref()).ok_or(TerminalError::Gone)?;
    io.master.resize(size(cols, rows)).map_err(|e| TerminalError::Pty(e.to_string()))
}

/// `terminal_close` — kills the process and frees the session. Closing a gone one is fine.
#[tauri::command]
async fn terminal_close<R: Runtime>(app: AppHandle<R>, state: State<'_, Terminals>, id: String) -> Result<(), TerminalError> {
    let gone = state.reg().remove(&id);
    kill_all(gone.into_iter().collect());
    notify(&app);
    Ok(())
}

/// `terminal_close_others` — keeps `id` (now the active one), closes the rest.
#[tauri::command]
async fn terminal_close_others<R: Runtime>(app: AppHandle<R>, state: State<'_, Terminals>, id: String) -> Result<(), TerminalError> {
    let gone = state.reg().remove_others(&id)?;
    kill_all(gone);
    notify(&app);
    Ok(())
}

/// `terminal_rename` — the tab name (max 40 characters); empty restores the default.
#[tauri::command]
async fn terminal_rename<R: Runtime>(app: AppHandle<R>, state: State<'_, Terminals>, id: String, name: String) -> Result<(), TerminalError> {
    state.reg().rename(&id, &name)?;
    notify(&app);
    Ok(())
}

/// `terminal_set_active` — the tab in front, in every window.
#[tauri::command]
async fn terminal_set_active<R: Runtime>(app: AppHandle<R>, state: State<'_, Terminals>, id: String) -> Result<(), TerminalError> {
    state.reg().set_active(&id)?;
    notify(&app);
    Ok(())
}

/// `terminal_fullscreen` — the window that asks goes native full screen, or leaves it.
#[tauri::command]
async fn terminal_fullscreen<R: Runtime>(window: Window<R>, on: bool) -> Result<(), TerminalError> {
    window.set_fullscreen(on).map_err(|e| TerminalError::Pty(e.to_string()))
}

/// `terminal_window_open` — the terminal in a window of its own, to move, resize, minimize or fill the
/// screen with. The sessions run on whatever happens to it.
#[tauri::command]
async fn terminal_window_open<R: Runtime>(app: AppHandle<R>, state: State<'_, Terminals>, lang: String) -> Result<(), TerminalError> {
    window::open(&app, &state, &lang).await
}

/// `terminal_window_close` — the terminal goes back into the app, which comes forward.
#[tauri::command]
async fn terminal_window_close<R: Runtime>(app: AppHandle<R>) -> Result<(), TerminalError> {
    window::dock(&app)
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
        terminal_lanes,
        terminal_save_context,
        terminal_list,
        terminal_open,
        terminal_run_fix,
        terminal_attach,
        terminal_write,
        terminal_resize,
        terminal_close,
        terminal_close_others,
        terminal_rename,
        terminal_set_active,
        terminal_fullscreen,
        terminal_window_open,
        terminal_window_close
    ]
}
