//! The server list: Claude-style `{"mcpServers": {name: {command, args, env} | {type, url, headers}}}` files.

use std::path::{Path, PathBuf};

use serde_json::Value;

use super::McpStatus;

/// Environment lookup, passed in so nothing here reads the process environment (and tests stay off it).
pub type Lookup<'a> = &'a (dyn Fn(&str) -> Option<String> + Sync);

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Transport {
    Stdio { command: String, args: Vec<String>, env: Vec<(String, String)> },
    /// `type: "http"` and `"sse"` both land here: rmcp 3.11 has only the streamable-HTTP client.
    Http { url: String, headers: Vec<(String, String)> },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ServerSpec {
    pub name: String,
    pub transport: Transport,
}

/// `${VAR}` and `${VAR:-default}` filled from `look`; an unset variable becomes empty.
#[must_use]
pub fn expand(s: &str, look: Lookup) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(at) = rest.find("${") {
        out.push_str(&rest[..at]);
        let after = &rest[at + 2..];
        let Some(end) = after.find('}') else {
            out.push_str(&rest[at..]);
            return out;
        };
        let body = &after[..end];
        let (name, default) = body.split_once(":-").map_or((body, ""), |(n, d)| (n, d));
        out.push_str(&look(name).filter(|v| !v.is_empty()).unwrap_or_else(|| default.to_owned()));
        rest = &after[end + 1..];
    }
    out.push_str(rest);
    out
}

fn strings(v: Option<&Value>, look: Lookup) -> Vec<String> {
    v.and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str).map(|s| expand(s, look)).collect()
}

fn pairs(v: Option<&Value>, look: Lookup) -> Vec<(String, String)> {
    v.and_then(Value::as_object).into_iter().flatten().filter_map(|(k, v)| v.as_str().map(|s| (k.clone(), expand(s, look)))).collect()
}

/// One config text → its servers, plus a failed status for every entry that is neither a command nor a url.
///
/// # Errors
/// The text is not JSON.
pub fn parse(text: &str, look: Lookup) -> Result<(Vec<ServerSpec>, Vec<McpStatus>), String> {
    let v: Value = serde_json::from_str(text).map_err(|e| format!("not valid JSON: {e}"))?;
    let (mut specs, mut bad) = (Vec::new(), Vec::new());
    for (name, e) in v.get("mcpServers").and_then(Value::as_object).into_iter().flatten() {
        let kind = e.get("type").and_then(Value::as_str).unwrap_or_default();
        let command = e.get("command").and_then(Value::as_str).filter(|c| !c.is_empty());
        let url = e.get("url").and_then(Value::as_str).filter(|u| !u.is_empty());
        let transport = match (command, url) {
            (Some(c), _) if kind.is_empty() || kind == "stdio" => {
                Transport::Stdio { command: expand(c, look), args: strings(e.get("args"), look), env: pairs(e.get("env"), look) }
            }
            (_, Some(u)) => Transport::Http { url: expand(u, look), headers: pairs(e.get("headers"), look) },
            _ => {
                bad.push(McpStatus::failed(name, "the entry has neither a command nor a url"));
                continue;
            }
        };
        specs.push(ServerSpec { name: name.clone(), transport });
    }
    Ok((specs, bad))
}

/// Every server of `<cwd>/.mcp.json`, then of each file in `files` in order; a later entry of the same name wins.
/// An unreadable or broken file is a failed status named after it, never an error.
#[must_use]
pub fn load(files: &[PathBuf], cwd: &Path, look: Lookup) -> (Vec<ServerSpec>, Vec<McpStatus>) {
    let (mut specs, mut bad): (Vec<ServerSpec>, Vec<McpStatus>) = (Vec::new(), Vec::new());
    let project = cwd.join(".mcp.json");
    let all = std::iter::once((&project, false)).chain(files.iter().map(|f| (f, true)));
    for (path, required) in all {
        let text = match std::fs::read_to_string(path) {
            Ok(t) => t,
            Err(e) if !required && e.kind() == std::io::ErrorKind::NotFound => continue,
            Err(e) => {
                bad.push(McpStatus::failed(path.display().to_string(), format!("cannot read the config: {e}")));
                continue;
            }
        };
        match parse(&text, look) {
            Ok((found, b)) => {
                bad.extend(b);
                for s in found {
                    match specs.iter_mut().find(|x| x.name == s.name) {
                        Some(slot) => *slot = s,
                        None => specs.push(s),
                    }
                }
            }
            Err(e) => bad.push(McpStatus::failed(path.display().to_string(), e)),
        }
    }
    (specs, bad)
}
