use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
};

use super::{
    config::{FCC_PLACEHOLDER_TOKEN, OMNIROUTE_FAST_MODEL, OMNIROUTE_MODEL},
    types::{Brain, BrainError, Proxy},
};

/// `KEY=value` with the value quoted so a key with spaces or quotes stays one value.
fn env_line(key: &str, value: &str) -> String {
    let plain = !value.is_empty()
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "_-./:+@".contains(c));
    if plain {
        format!("{key}={value}")
    } else {
        let escaped = value.replace('\\', "\\\\").replace('"', "\\\"");
        format!("{key}=\"{escaped}\"")
    }
}

/// The key a line sets (`FOO=…` or `export FOO=…`), or `None` for a comment, a blank or text.
fn line_key(line: &str) -> Option<&str> {
    let t = line.trim_start();
    if t.starts_with('#') {
        return None;
    }
    let t = t.strip_prefix("export ").map_or(t, str::trim_start);
    let (k, _) = t.split_once('=')?;
    let k = k.trim_end();
    (!k.is_empty() && k.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')).then_some(k)
}

/// Sets `updates` in a dotenv text: a line that already sets a key is replaced in place (later
/// duplicates of it are dropped), a missing key is appended, everything else — other keys, comments,
/// blank lines — is kept as it was. Pure.
#[must_use]
pub fn edit_env(existing: &str, updates: &[(&str, &str)]) -> String {
    let mut seen: Vec<&str> = Vec::new();
    let mut out: Vec<String> = Vec::new();
    for line in existing.lines() {
        match line_key(line).and_then(|k| updates.iter().find(|(n, _)| *n == k)) {
            Some((k, v)) => {
                if !seen.contains(k) {
                    seen.push(k);
                    out.push(env_line(k, v));
                }
            }
            None => out.push(line.to_owned()),
        }
    }
    for (k, v) in updates {
        if !seen.contains(k) {
            out.push(env_line(k, v));
        }
    }
    let mut text = out.join("\n");
    text.push('\n');
    text
}

pub(super) fn fcc_env_path() -> Result<PathBuf, BrainError> {
    Ok(dirs::home_dir().ok_or(BrainError::NoHome)?.join(".fcc/.env"))
}

/// Writes `text` to `path` atomically; the file is private (0600) on unix because it holds keys.
fn write_private(path: &Path, text: &str) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("tmp");
    {
        let mut opts = fs::OpenOptions::new();
        opts.write(true).create(true).truncate(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        let mut f = opts.open(&tmp)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            f.set_permissions(fs::Permissions::from_mode(0o600))?;
        }
        f.write_all(text.as_bytes())?;
        f.sync_all()?;
    }
    fs::rename(&tmp, path)
}

/// Points Free Claude Code at this route: the route's key and `MODEL` in `path`, nothing else touched.
/// Returns whether the file changed (a running server must then be restarted to read it).
///
/// # Errors
/// On a filesystem failure.
pub fn apply_fcc_env(path: &Path, brain: Brain, key: &str) -> io::Result<bool> {
    let Some(name) = brain.secret_name().filter(|_| brain.proxy() == Some(Proxy::Fcc)) else {
        return Ok(false);
    };
    let existing = match fs::read_to_string(path) {
        Ok(s) => s,
        Err(e) if e.kind() == io::ErrorKind::NotFound => String::new(),
        Err(e) => return Err(e),
    };
    let next = edit_env(&existing, &[(name, key), ("MODEL", brain.model())]);
    if next == existing {
        return Ok(false);
    }
    write_private(path, &next)?;
    Ok(true)
}

/// The environment a run gets from a route: where Claude Code talks and as whom. Pure.
/// `OmniRoute` needs its own key as the token, `ANTHROPIC_MODEL=code` for the main model and
/// `fast` for the small and subagent models; Free Claude Code takes a placeholder token.
/// Claude adds nothing.
#[must_use]
pub fn route_env(brain: Brain, omniroute_key: Option<&str>) -> Vec<(String, String)> {
    let Some(proxy) = brain.proxy() else {
        return Vec::new();
    };
    let mut env = vec![("ANTHROPIC_BASE_URL".to_owned(), proxy.base_url())];
    match proxy {
        Proxy::Fcc => env.push(("ANTHROPIC_AUTH_TOKEN".into(), FCC_PLACEHOLDER_TOKEN.into())),
        Proxy::OmniRoute => {
            env.push(("ANTHROPIC_AUTH_TOKEN".into(), omniroute_key.unwrap_or_default().to_owned()));
            env.push(("ANTHROPIC_MODEL".into(), OMNIROUTE_MODEL.into()));
            // A route's agent names its model as an alias (`model: opus` in its frontmatter), which
            // would reach the gateway as claude-opus-* and be refused there: map the aliases too.
            env.push(("ANTHROPIC_DEFAULT_OPUS_MODEL".into(), OMNIROUTE_MODEL.into()));
            env.push(("ANTHROPIC_DEFAULT_SONNET_MODEL".into(), OMNIROUTE_MODEL.into()));
            env.push(("ANTHROPIC_DEFAULT_HAIKU_MODEL".into(), OMNIROUTE_FAST_MODEL.into()));
            env.push(("CLAUDE_CODE_SUBAGENT_MODEL".into(), OMNIROUTE_FAST_MODEL.into()));
        }
    }
    env
}

/// `env` with the route's variables in. Every other `ANTHROPIC_*` variable (an `ANTHROPIC_API_KEY`
/// among the profile's secrets would otherwise reach the proxy) and the telemetry switch are removed
/// first, as Free Claude Code's own launcher does. Pure.
#[must_use]
pub fn merge_env(env: Vec<(String, String)>, route: Vec<(String, String)>) -> Vec<(String, String)> {
    if route.is_empty() {
        return env;
    }
    let mut out: Vec<_> = env
        .into_iter()
        .filter(|(k, _)| {
            !k.starts_with("ANTHROPIC_") && k != "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC" && k != "CLAUDE_CODE_SUBAGENT_MODEL"
        })
        .collect();
    out.extend(route);
    out
}
