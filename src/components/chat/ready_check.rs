//! The cheap, read-only sign-in checks of each agent.

use std::{
    collections::HashMap,
    io::Read as _,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{Mutex, PoisonError},
    time::{Duration, Instant},
};

use crate::driver::{self, DriverKind};

use super::clock::now_secs;
use super::store::{NOTIFY, agent_target, effective, read_in, set_in, store_dir};
use super::types::State;

/// How long one check may take.
const CHECK_LIMIT: Duration = Duration::from_secs(5);

/// How long a check answer is reused.
const CHECK_EVERY: Duration = Duration::from_mins(10);

/// The most bytes read from a check.
const MAX_CHECK_BYTES: u64 = 64 * 1024;

/// Runs `bin args` for at most `limit`; its stdout and stderr together, and its exit code. `None` when it cannot
/// start or does not end in time (it is killed). Stdin is closed; at most 64 KB are read from each stream.
fn capture(bin: &Path, args: &[&str], cwd: &Path, limit: Duration) -> Option<(Option<i32>, String)> {
    let dirs = driver::search_dirs();
    let mut cmd = crate::quiet::hidden(Command::new(bin));
    for key in driver::own_session_markers() {
        cmd.env_remove(key);
    }
    cmd.env("PATH", driver::run_path(&dirs)).args(args).current_dir(cwd).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = cmd.spawn().ok()?;
    let (tx, rx) = std::sync::mpsc::channel();
    let readers: [Option<Box<dyn std::io::Read + Send>>; 2] = [
        child.stdout.take().map(|s| Box::new(s) as Box<dyn std::io::Read + Send>),
        child.stderr.take().map(|s| Box::new(s) as Box<dyn std::io::Read + Send>),
    ];
    for r in readers.into_iter().flatten() {
        let tx = tx.clone();
        std::thread::spawn(move || {
            let mut bytes = Vec::new();
            let _ = r.take(MAX_CHECK_BYTES).read_to_end(&mut bytes);
            let _ = tx.send(bytes);
        });
    }
    drop(tx);
    let deadline = Instant::now() + limit;
    let status = loop {
        match child.try_wait() {
            Ok(Some(s)) => break s,
            Ok(None) if Instant::now() >= deadline => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(15)),
            Err(_) => return None,
        }
    };
    let mut text = String::new();
    while let Ok(bytes) = rx.recv_timeout(Duration::from_secs(1)) {
        text.push_str(&String::from_utf8_lossy(&bytes));
        text.push('\n');
    }
    Some((status.code(), text))
}

/// `claude auth status`: its JSON says `loggedIn`.
#[must_use]
pub fn parse_claude(out: &str) -> Option<bool> {
    let start = out.find('{')?;
    let v: serde_json::Value = serde_json::Deserializer::from_str(&out[start..]).into_iter::<serde_json::Value>().next()?.ok()?;
    v.get("loggedIn")?.as_bool()
}

/// `codex login status`: `Logged in using …`, or a "not logged in" line.
#[must_use]
pub fn parse_codex(out: &str) -> Option<bool> {
    let low = out.to_ascii_lowercase();
    if low.contains("not logged in") || low.contains("logged out") {
        Some(false)
    } else if low.contains("logged in") {
        Some(true)
    } else {
        None
    }
}

/// `hermes auth status <provider>`: `<provider>: logged in` or `logged out`.
#[must_use]
pub fn parse_hermes(out: &str) -> Option<bool> {
    let low = out.to_ascii_lowercase();
    if low.contains("logged out") || low.contains("not logged in") {
        Some(false)
    } else if low.contains("logged in") {
        Some(true)
    } else {
        None
    }
}

/// `opencode models`: ready when it lists a model (`provider/model`); a clean, empty list is not.
#[must_use]
pub fn parse_opencode(out: &str, code: Option<i32>) -> Option<bool> {
    if out.lines().any(|l| l.trim().contains('/') && !l.trim().contains(' ')) {
        Some(true)
    } else if code == Some(0) {
        Some(false)
    } else {
        None
    }
}

/// The provider named under `model:` in a Hermes `config.yaml` (`provider: nous`), when it is a plain word.
#[must_use]
pub fn hermes_provider(config: &str) -> Option<String> {
    let mut in_model = false;
    for line in config.lines() {
        let code = line.split('#').next().unwrap_or_default();
        if code.trim().is_empty() {
            continue;
        }
        if !code.starts_with([' ', '\t']) {
            in_model = code.trim_end() == "model:";
            continue;
        }
        if in_model && let Some(v) = code.trim().strip_prefix("provider:") {
            let v = v.trim().trim_matches(['"', '\'']);
            return (!v.is_empty() && v.len() <= 60 && v.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))).then(|| v.to_owned());
        }
    }
    None
}

/// The cheap local check of `kind`: `Some(true)` signed in, `Some(false)` signed out, `None` when it timed out, could
/// not be understood, or the agent has no check (Antigravity, the free lane).
#[must_use]
pub fn probe(kind: DriverKind, bin: &Path, home: &Path, limit: Duration) -> Option<bool> {
    let run = |args: &[&str]| capture(bin, args, home, limit);
    match kind {
        DriverKind::Claude => {
            let (_, out) = run(&["auth", "status"])?;
            parse_claude(&out)
        }
        DriverKind::Codex => {
            let (_, out) = run(&["login", "status"])?;
            parse_codex(&out)
        }
        DriverKind::Hermes => {
            let provider = hermes_provider(&std::fs::read_to_string(home.join(".hermes").join("config.yaml")).ok()?)?;
            let (_, out) = run(&["auth", "status", &provider])?;
            parse_hermes(&out)
        }
        DriverKind::Opencode => {
            let (code, out) = run(&["models"])?;
            parse_opencode(&out, code)
        }
        DriverKind::Agy | DriverKind::Free | DriverKind::Web | DriverKind::Native => None,
    }
}

/// Folds a sign-in answer for `target` into the store: signed out is `login`; signed in clears a `login` but never a
/// limit or a restriction (a sign-in check cannot see those); no answer changes nothing. True when the stored state
/// changed.
#[must_use]
pub fn apply_signin_in(dir: &Path, target: &str, answer: Option<bool>, now: u64) -> bool {
    match answer {
        Some(false) => set_in(dir, target, State::Login, None, now),
        Some(true) => match read_in(dir).get(target).map(|s| effective(target, s, now)) {
            Some(State::Limit | State::Restricted) => false,
            _ => set_in(dir, target, State::Ready, None, now),
        },
        None => false,
    }
}

/// [`apply_signin_in`] on the app's folder, telling the UI when it changed.
pub fn note_signed_in(target: &str, signed_in: bool) {
    let Some(dir) = store_dir() else { return };
    if apply_signin_in(&dir, target, Some(signed_in), now_secs())
        && let Some(f) = NOTIFY.get()
    {
        f();
    }
}

static CHECKED: std::sync::LazyLock<Mutex<HashMap<&'static str, Instant>>> = std::sync::LazyLock::new(Mutex::default);

/// Whether `kind`'s check is due (never made, or made over ten minutes ago, or `fresh`); marks it made.
pub(super) fn check_due(kind: DriverKind, fresh: bool, now: Instant) -> bool {
    let mut at = CHECKED.lock().unwrap_or_else(PoisonError::into_inner);
    if !fresh && at.get(kind.binary()).is_some_and(|t| now.duration_since(*t) < CHECK_EVERY) {
        return false;
    }
    at.insert(kind.binary(), now);
    true
}

/// Runs the due checks (in parallel, each limited to five seconds) and stores their answers. Blocking.
pub(super) fn run_checks(found: &[(DriverKind, PathBuf)], dir: &Path, home: &Path, fresh: bool) {
    let due: Vec<&(DriverKind, PathBuf)> = found.iter().filter(|(k, _)| probe_kind(*k) && check_due(*k, fresh, Instant::now())).collect();
    let answers: Vec<(DriverKind, Option<bool>)> = std::thread::scope(|scope| {
        let handles: Vec<_> = due.iter().map(|(k, bin)| (*k, scope.spawn(|| probe(*k, bin, home, CHECK_LIMIT)))).collect();
        handles.into_iter().map(|(k, h)| (k, h.join().ok().flatten())).collect()
    });
    let mut changed = false;
    for (kind, answer) in answers {
        changed |= apply_signin_in(dir, &agent_target(kind), answer, now_secs());
    }
    if changed && let Some(f) = NOTIFY.get() {
        f();
    }
}

/// Whether the agent has a cheap check.
pub(super) fn probe_kind(kind: DriverKind) -> bool {
    matches!(kind, DriverKind::Claude | DriverKind::Codex | DriverKind::Hermes | DriverKind::Opencode)
}
