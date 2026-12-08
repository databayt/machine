use super::{config::FIX_KINDS, shell::Shell, types::TerminalError};

/// The line for a terminal fix, looked up here from what the page names: a catalog step id for `fix` and
/// `uninstall`, nothing for `bootstrap`, a gist id for `config`. The page never sends command text.
///
/// # Errors
/// On an unknown kind, or an id the kind's own lookup refuses.
pub(crate) fn fix_line(kind: &str, id: Option<&str>) -> Result<String, TerminalError> {
    if !FIX_KINDS.contains(&kind) {
        return Err(TerminalError::Refused("fix kind"));
    }
    if id.is_some_and(|i| i.len() > 128) {
        return Err(TerminalError::Refused("fix id"));
    }
    let line = if kind == "config" {
        crate::config::terminal_secrets_line(id.ok_or(TerminalError::Refused("fix id"))?)
    } else {
        crate::readiness::terminal_fix_line(kind, id)
    };
    line.map_err(TerminalError::Fix)
}

/// The shell a fix line is typed into. Fix lines are built for `PowerShell` on Windows (`Set-Location`,
/// `& .\…ps1`, `cd '…'; …`), so a fix session is `PowerShell` there even when the Terminal tab's own
/// shell is Git Bash; elsewhere it is the host shell the POSIX lines are built for.
pub(crate) fn fix_shell() -> Shell {
    if cfg!(windows) { Shell::Ps } else { Shell::host() }
}
