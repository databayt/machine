//! brainstorm — what Machine knows about each seat's account, kept in one small file per seat.
//!
//! `~/.kun/machine/seats/<id>.json` is the contract with kun's readiness steps (`seat.<id>.signin`,
//! `.plan`, `.config`): Machine writes it, kun's checks read it. Two writers feed it and each keeps the
//! other's fields: the adapter's `account()` (signed in, plan) and a finished `<id>-config` task (plan,
//! features, what was applied). Everything here is pure or a small file operation; the page and the
//! readiness re-check are driven from `mod.rs`.

use std::{
    io::Write as _,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use ts_rs::TS;

/// Who wrote the cache file.
pub const VIA: &str = "machine";
/// An adapter's `account()` is asked at most this often per seat.
pub const ACCOUNT_EVERY: Duration = Duration::from_mins(1);
/// The longest plan name kept.
const MAX_PLAN: usize = 80;
/// The longest marker kept.
const MAX_MARKER: usize = 128;
/// The longest compiled instructions a config task is given.
pub const MAX_INSTRUCTIONS_BYTES: u64 = 16 * 1024;

/// What the account offers (`true` when the plan has it).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Features {
    pub instructions: bool,
    pub memory: bool,
    pub projects: bool,
}

/// What a config task wrote into the seat's account.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Applied {
    pub instructions: bool,
    pub memory: bool,
    pub project: bool,
    pub marker: Option<String>,
}

/// `~/.kun/machine/seats/<id>.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct SeatCache {
    pub via: String,
    pub checked_at: String,
    #[serde(rename = "signedIn")]
    pub signed_in: bool,
    pub plan: Option<String>,
    pub features: Features,
    pub applied: Applied,
}

impl Default for SeatCache {
    fn default() -> Self {
        Self {
            via: VIA.to_owned(),
            checked_at: String::new(),
            signed_in: false,
            plan: None,
            features: Features::default(),
            applied: Applied::default(),
        }
    }
}

/// What `window.__kunWeb.account()` answers.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Account {
    pub signed_in: bool,
    pub plan: Option<String>,
}

/// What a finished config task reports as its `done` detail.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct ConfigDetail {
    #[serde(default)]
    pub plan: Option<String>,
    #[serde(default)]
    pub features: Features,
    #[serde(default)]
    pub applied: Applied,
}

fn clip(text: &str, max: usize) -> Option<String> {
    let t: String = text.trim().chars().take(max).collect();
    (!t.is_empty()).then_some(t)
}

/// The account from the page's answer: an object with a boolean `signedIn`; anything else (the adapter
/// has no `account()`, the page answered null or an error) is `None` and writes nothing.
#[must_use]
pub fn parse_account(v: &Value) -> Option<Account> {
    let signed_in = v.get("signedIn")?.as_bool()?;
    let plan = v.get("plan").and_then(Value::as_str).and_then(|p| clip(p, MAX_PLAN));
    Some(Account { signed_in, plan })
}

/// The config task's done detail, a JSON object; `None` when it is not one.
#[must_use]
pub fn parse_config_detail(text: &str) -> Option<ConfigDetail> {
    let mut d: ConfigDetail = serde_json::from_str(text.trim()).ok()?;
    d.plan = d.plan.as_deref().and_then(|p| clip(p, MAX_PLAN));
    d.applied.marker = d.applied.marker.as_deref().and_then(|m| clip(m, MAX_MARKER));
    Some(d)
}

/// An `account()` answer merged into the cache: signed-in state, plan and time change, `features` and
/// `applied` stay as they were.
#[must_use]
pub fn merge_account(prev: Option<SeatCache>, account: &Account, now: &str) -> SeatCache {
    let prev = prev.unwrap_or_default();
    SeatCache { via: VIA.to_owned(), checked_at: now.to_owned(), signed_in: account.signed_in, plan: account.plan.clone(), ..prev }
}

/// A finished config task merged into the cache: plan, features, applied and time change. The task ran
/// in the seat's own store, so it saw the account signed in. A plan the task could not read keeps the old one.
#[must_use]
pub fn merge_config(prev: Option<SeatCache>, detail: &ConfigDetail, now: &str) -> SeatCache {
    let prev = prev.unwrap_or_default();
    SeatCache {
        via: VIA.to_owned(),
        checked_at: now.to_owned(),
        signed_in: true,
        plan: detail.plan.clone().or(prev.plan),
        features: detail.features,
        applied: detail.applied.clone(),
    }
}

/// Whether an account read is due: never done, or [`ACCOUNT_EVERY`] ago.
#[must_use]
pub fn account_due(last: Option<Instant>, now: Instant) -> bool {
    last.is_none_or(|t| now.saturating_duration_since(t) >= ACCOUNT_EVERY)
}

// ----------------------------------------------------------------------------- task ids

/// The seat a `<seat>-config` task belongs to; `None` for any other task id.
#[must_use]
pub fn config_seat(task: &str) -> Option<&str> {
    let seat = task.strip_suffix("-config")?;
    super::valid_seat_id(seat).then_some(seat)
}

/// The data store a task page opens in: the seat's own for `<known seat>-config`, else a store of its own.
#[must_use]
pub fn task_store_key(task: &str, known: &[String]) -> String {
    match config_seat(task) {
        Some(seat) if known.iter().any(|k| k == seat) => seat.to_owned(),
        _ => format!("task-{task}"),
    }
}

// ----------------------------------------------------------------------------- files

/// `~/.kun/machine/seats`.
#[must_use]
pub fn cache_dir() -> Option<PathBuf> {
    crate::pack::machine_dir().ok().map(|d| d.join("seats"))
}

/// `~/.kun` (where kun's compiled seat text lives, in `seats/<id>/`).
#[must_use]
pub fn kun_home() -> Option<PathBuf> {
    crate::pack::machine_dir().ok().and_then(|d| d.parent().map(Path::to_path_buf))
}

fn cache_path(dir: &Path, seat: &str) -> Option<PathBuf> {
    super::valid_seat_id(seat).then(|| dir.join(format!("{seat}.json")))
}

/// The seat's cache, if there is a readable one.
#[must_use]
pub fn read_cache(dir: &Path, seat: &str) -> Option<SeatCache> {
    serde_json::from_str(&std::fs::read_to_string(cache_path(dir, seat)?).ok()?).ok()
}

/// Writes `bytes` to `path` through a temporary file and a rename, owner-only on unix.
///
/// # Errors
/// When the folder or the file cannot be written.
pub fn write_private(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("tmp");
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt as _;
        options.mode(0o600);
    }
    let mut file = options.open(&tmp)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    std::fs::rename(&tmp, path)
}

/// Serialises the read-merge-write of every seat file: the account read and a config task may land together.
static CACHE_LOCK: Mutex<()> = Mutex::new(());

/// Reads the seat's cache, lets `merge` build the new one and writes it.
///
/// # Errors
/// When the seat id is not one or the file cannot be written.
pub fn update(dir: &Path, seat: &str, merge: impl FnOnce(Option<SeatCache>) -> SeatCache) -> std::io::Result<SeatCache> {
    let path = cache_path(dir, seat).ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidInput, "not a seat id"))?;
    let _guard = CACHE_LOCK.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let next = merge(read_cache(dir, seat));
    write_private(&path, serde_json::to_string_pretty(&next)?.as_bytes())?;
    Ok(next)
}

// ----------------------------------------------------------------------------- compiled seat text

/// What a config task is given to apply: the compiled instructions and their marker.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "brainstorm/types.ts")]
pub struct ConfigInput {
    pub text: String,
    pub marker: String,
}

/// Reads `<home>/seats/<seat>/instructions.txt` and `marker`, and nothing else. The seat must be a plain
/// seat id that kun lists (`known`); a link in place of a file, a missing file or an instructions file
/// over 16 KB is refused.
///
/// # Errors
/// A message for the person: an unknown seat, or text that is missing, too large or not a plain file.
pub fn read_config_input(home: &Path, seat: &str, known: &[String]) -> Result<ConfigInput, String> {
    if !super::valid_seat_id(seat) || !known.iter().any(|k| k == seat) {
        return Err(format!("unknown seat `{seat}`"));
    }
    let dir = home.join("seats").join(seat);
    let missing = || format!("no compiled text for {seat}: run kun compile --only seats");
    let plain = |path: &Path, max: u64| -> Result<String, String> {
        let meta = std::fs::symlink_metadata(path).map_err(|_| missing())?;
        if !meta.is_file() {
            return Err(missing());
        }
        if meta.len() > max {
            return Err(format!("{} is larger than {max} bytes", path.file_name().map_or_else(String::new, |n| n.to_string_lossy().into_owned())));
        }
        std::fs::read_to_string(path).map_err(|_| missing())
    };
    let text = plain(&dir.join("instructions.txt"), MAX_INSTRUCTIONS_BYTES)?;
    let marker = plain(&dir.join("marker"), 1024)?.trim().to_owned();
    if text.trim().is_empty() || marker.is_empty() {
        return Err(missing());
    }
    Ok(ConfigInput { text, marker })
}
