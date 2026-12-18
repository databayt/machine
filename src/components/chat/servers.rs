//! The MCP servers a chat run gets, in one generated file behind one `--mcp-config` (a run's extra flags are capped):
//! Kun's own servers, started as `Kun --mcp <name>` with the run's bus token, and on a free route kun's catalog server and
//! nothing else (`--strict-mcp-config`: a free provider can read what it is sent, so the person's mail, support and CRM
//! servers must not reach it).

use std::path::{Path, PathBuf};

use serde_json::{Map, Value, json};

use crate::{door::bus::BUS_ENV, driver::DriverKind};

use super::types::ChatError;

/// Which of Kun's own servers a run gets. `permit` answers the questions of a mode that asks; `peers` and `secret` go with
/// every run on the person's own Claude, never a free route. Pure.
pub(super) fn own_for(kind: DriverKind, free: bool, asks: bool) -> Vec<&'static str> {
    if kind != DriverKind::Claude {
        return Vec::new();
    }
    let mut own = Vec::new();
    if asks {
        own.push("permit");
    }
    if !free {
        own.extend(["peers", "secret"]);
    }
    own
}

/// The file's content: the catalog's entries, then Kun's own. The file names the token's variable, never its value. Pure.
pub(super) fn config_body(app: &Path, own: &[&str], catalog: Option<Value>) -> Value {
    let mut servers = match catalog {
        Some(Value::Object(m)) => m,
        _ => Map::new(),
    };
    for name in own {
        servers.insert((*name).to_owned(), json!({ "command": app.display().to_string(), "args": ["--mcp", name], "env": { BUS_ENV: format!("${{{BUS_ENV}}}") } }));
    }
    json!({ "mcpServers": servers })
}

/// This app's own program, as a run starts it. An `AppImage` runs from a mount that is gone after it exits: its file counts.
pub(super) fn app_path() -> Option<PathBuf> {
    std::env::var_os("APPIMAGE").map(PathBuf::from).or_else(|| std::env::current_exe().ok())
}

/// The flags for a run's servers, writing their file in `dir`. Empty when the run gets none. Blocking.
///
/// # Errors
/// A mode that asks without the app's own path (nobody could answer, so every step would be refused), or a file that cannot
/// be written.
pub(super) fn mcp_extras(kind: DriverKind, free: bool, asks: bool, kun: Option<&Path>, dir: &Path, app: Option<&Path>) -> Result<Vec<String>, ChatError> {
    let io = |e: String| ChatError::Pack(crate::pack::PackError::Profile(e));
    let mut own = own_for(kind, free, asks);
    if app.is_none() {
        if asks {
            return Err(io("Kun cannot find its own program, so it cannot ask about a step".into()));
        }
        own.clear();
    }
    if kind != DriverKind::Claude || (own.is_empty() && !free) {
        return Ok(Vec::new());
    }
    let catalog = if free { kun.and_then(|k| crate::pack::mcp_servers(k, &["kun".to_owned()])) } else { None };
    let body = config_body(app.unwrap_or(Path::new("")), &own, catalog).to_string();
    let stem = if free { std::iter::once("free").chain(own.iter().copied()).collect::<Vec<_>>().join("-") } else { own.join("-") };
    std::fs::create_dir_all(dir).map_err(|e| io(e.to_string()))?;
    let file = dir.join(format!("mcp-{stem}.json"));
    if std::fs::read_to_string(&file).ok().as_deref() != Some(body.as_str()) {
        let tmp = dir.join(format!("mcp-{stem}.{}.tmp", std::process::id()));
        std::fs::write(&tmp, &body).map_err(|e| io(e.to_string()))?;
        std::fs::rename(&tmp, &file).map_err(|e| io(e.to_string()))?;
    }
    let mut flags = vec!["--mcp-config".to_owned(), file.display().to_string()];
    if free {
        flags.extend([crate::driver::STRICT_MCP.to_owned(), "on".to_owned()]);
    }
    if asks {
        flags.extend(["--permission-prompt-tool".to_owned(), crate::permit::PROMPT_TOOL.to_owned()]);
    }
    Ok(flags)
}

#[cfg(test)]
#[path = "servers_test.rs"]
mod tests;
