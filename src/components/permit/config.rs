use std::{io, path::PathBuf, time::Duration};

pub(super) use crate::door::bus::BUS_ENV;

pub(super) const SERVER_NAME: &str = "permit";
pub(super) const TOOL: &str = "ask";
pub(super) const EVENT_ASK: &str = "permit://ask";
pub(super) const EVENT_DONE: &str = "permit://done";
/// How long a person has; after this the step is refused.
pub(super) const TIMEOUT: Duration = Duration::from_mins(10);
/// The longest string of a call that goes to the app: a file being written can be large, and the card shows only its head.
pub(super) const SHOWN_MAX: usize = 4000;

/// Where the app listens and the proxy connects (macOS caps a socket's path at 104 bytes).
pub(super) fn socket_path() -> Option<PathBuf> {
    #[cfg(unix)]
    {
        Some(crate::pack::machine_dir().ok()?.join("permit/s.sock"))
    }
    #[cfg(windows)]
    {
        let user = std::env::var("USERNAME").unwrap_or_default();
        let user: String = user.chars().filter(char::is_ascii_alphanumeric).collect();
        Some(PathBuf::from(format!(r"\\.\pipe\kun-permit-{user}")))
    }
}

/// The flags that send a run's permission questions to the chat: this very app as the MCP server, from a file in the
/// app's own folder. The file names the token's variable, never its value. Blocking.
///
/// # Errors
/// When the app's folder or its own path cannot be read, or the file not written: the run then does not start, because a
/// mode that asks with nobody to ask would refuse every step.
pub(crate) fn flags() -> io::Result<Vec<String>> {
    let dir = crate::pack::machine_dir().map_err(|e| io::Error::other(e.to_string()))?;
    // An AppImage runs from a mount that is gone after it exits; its own file is the one to start.
    let app = std::env::var_os("APPIMAGE").map_or_else(std::env::current_exe, |p| Ok(PathBuf::from(p)))?;
    let body = serde_json::json!({ "mcpServers": { SERVER_NAME: {
        "command": app.display().to_string(),
        "args": ["--mcp", SERVER_NAME],
        "env": { BUS_ENV: format!("${{{BUS_ENV}}}") },
    } } })
    .to_string();
    std::fs::create_dir_all(&dir)?;
    let file = dir.join("mcp-permit.json");
    if std::fs::read_to_string(&file).ok().as_deref() != Some(body.as_str()) {
        let tmp = dir.join(format!("mcp-permit.{}.tmp", std::process::id()));
        std::fs::write(&tmp, &body)?;
        std::fs::rename(&tmp, &file)?;
    }
    Ok(vec!["--mcp-config".into(), file.display().to_string(), "--permission-prompt-tool".into(), format!("mcp__{SERVER_NAME}__{TOOL}")])
}
