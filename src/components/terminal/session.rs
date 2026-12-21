use std::{io::Read, path::PathBuf};

use base64::{Engine as _, engine::general_purpose::STANDARD};
use portable_pty::{CommandBuilder, PtySize, native_pty_system};
use tauri::{AppHandle, Emitter, Manager, Runtime};

use super::{
    brief,
    config::{MAX_DIM, MAX_TERMINALS},
    context::handoff_dir,
    plan::{Context, plan},
    registry::{Io, Terminals, notify},
    shell::Shell,
    types::{TerminalChunk, TerminalError},
    validation::{clean_link, valid_id},
};
use crate::agents::launcher_specs;

fn clamp(n: u16) -> u16 {
    n.clamp(1, MAX_DIM)
}

pub(super) fn size(cols: u16, rows: u16) -> PtySize {
    PtySize { rows: clamp(rows), cols: clamp(cols), pixel_width: 0, pixel_height: 0 }
}

/// Starts a session and makes it the active one; what `terminal_open` and `terminal_run_fix` share.
#[allow(clippy::too_many_arguments)] // the same named arguments as `terminal_open`
pub(super) fn open_session<R: Runtime>(
    app: &AppHandle<R>,
    state: &Terminals,
    lane: Option<&str>,
    cwd: Option<&str>,
    cols: u16,
    rows: u16,
    id: Option<String>,
    context: Option<&str>,
    origin: Option<&str>,
    task: Option<&str>,
    shell: &Shell,
) -> Result<String, TerminalError> {
    if id.as_deref().is_some_and(|i| !valid_id(i)) {
        return Err(TerminalError::Refused("terminal id"));
    }
    let origin = clean_link(origin, "origin")?;
    let task = clean_link(task, "task")?;
    let specs = if lane.map(str::trim).is_none_or(|l| l.is_empty() || l == "local") {
        Vec::new()
    } else {
        launcher_specs().map_err(TerminalError::NoCatalog)?
    };
    let home = dirs::home_dir().unwrap_or_default();
    let handoff = if context.is_some() { handoff_dir()? } else { PathBuf::new() };
    let ctx = context.map(|path| Context { path, dir: &handoff });
    let plan = plan(shell, lane, &specs, cwd, &home, ctx)?;
    {
        let reg = state.reg();
        if reg.len() >= MAX_TERMINALS {
            return Err(TerminalError::TooMany);
        }
        if id.as_deref().is_some_and(|i| reg.contains(i)) {
            return Err(TerminalError::Refused("terminal id in use"));
        }
    }
    let pty = native_pty_system().openpty(size(cols, rows)).map_err(|e| TerminalError::Pty(e.to_string()))?;
    let mut command = CommandBuilder::new(&plan.argv[0]);
    command.args(&plan.argv[1..]);
    command.cwd(&plan.cwd);
    command.env("TERM", "xterm-256color");
    command.env("COLORTERM", "truecolor");
    command.env_remove(brief::VAR);
    if let Some(path) = brief::prepare(&plan.lane) {
        command.env(brief::VAR, crate::files::plain(&path));
    }
    for key in crate::driver::own_session_markers() {
        command.env_remove(key);
    }
    // A Finder launch has a bare PATH; start from the dirs the CLIs are found in (zsh -l adds its own).
    command.env("PATH", crate::driver::run_path(&crate::driver::search_dirs()));
    let mut child = pty.slave.spawn_command(command).map_err(|e| TerminalError::Pty(e.to_string()))?;
    drop(pty.slave);
    let killer = child.clone_killer();
    let mut reader = pty.master.try_clone_reader().map_err(|e| TerminalError::Pty(e.to_string()))?;
    let writer = pty.master.take_writer().map_err(|e| TerminalError::Pty(e.to_string()))?;

    let id = {
        let mut reg = state.reg();
        // Re-checked under the same lock that inserts: two quick opens cannot both pass.
        let clash = reg.len() >= MAX_TERMINALS || id.as_deref().is_some_and(|i| reg.contains(i));
        if clash {
            let mut io = Io { master: pty.master, writer, killer, _busy: crate::health::busy() };
            io.kill();
            return Err(TerminalError::TooMany);
        }
        let id = id.unwrap_or_else(|| reg.fresh_id());
        reg.add(id.clone(), &plan, Some(Io { master: pty.master, writer, killer, _busy: crate::health::busy() }));
        reg.link(&id, origin, task);
        id
    };

    let pump_id = id.clone();
    let handle = app.clone();
    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        while let Ok(n) = reader.read(&mut buf) {
            if n == 0 {
                break;
            }
            let end = handle.try_state::<Terminals>().and_then(|t| t.reg().push(&pump_id, &buf[..n]));
            let Some(end) = end else { break };
            let chunk = TerminalChunk { end, data: STANDARD.encode(&buf[..n]) };
            let _ = handle.emit(&format!("terminal://data/{pump_id}"), chunk);
        }
        let code = child.wait().ok().map(|s| i64::from(s.exit_code()));
        if let Some(t) = handle.try_state::<Terminals>() {
            t.reg().mark_dead(&pump_id);
        }
        let _ = handle.emit(&format!("terminal://exit/{pump_id}"), code);
        notify(&handle);
    });
    notify(app);
    Ok(id)
}
