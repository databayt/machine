use std::{fs, io::Write as _, path::{Path, PathBuf}, time::{SystemTime, UNIX_EPOCH}};

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::{
    paths::{machine_dir, valid_name},
    station_args::{valid_formula_id, valid_repo},
    station_run::saved_login,
    types::PackError,
};

/// What the person did with an option.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(rename_all = "lowercase")]
pub enum LogEvent {
    Pick,
    Dismiss,
    /// The options on screen, in slot order: the line carries `ids`, no `id`.
    Shown,
}

/// One line of the log: `{ts, login, dept, repo, id, event}`, plus `ids` on a `shown` line and `pos` on a `pick`
/// when the slot is known. Old lines have neither and stay valid.
#[derive(Serialize)]
struct LogLine<'a> {
    ts: &'a str,
    login: &'a str,
    dept: &'a str,
    repo: Option<&'a str>,
    id: &'a str,
    event: LogEvent,
    #[serde(skip_serializing_if = "Option::is_none")]
    ids: Option<&'a [String]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pos: Option<u32>,
}

/// The log line for one event, without the newline.
#[must_use]
pub fn log_line(ts: &str, login: &str, dept: &str, repo: Option<&str>, id: &str, event: LogEvent) -> String {
    log_line_at(ts, login, dept, repo, id, event, &Slots::default())
}

/// Where an event happened on the home: the ordered ids on screen (`shown`) or the picked slot (`pick`).
#[derive(Debug, Clone, Copy, Default)]
pub struct Slots<'a> {
    pub ids: &'a [String],
    pub pos: Option<u32>,
}

/// The most options one `shown` line may list; the home shows three.
const MAX_SHOWN: usize = 8;

/// [`log_line`] with the impression's ids and the picked slot.
#[must_use]
pub fn log_line_at(ts: &str, login: &str, dept: &str, repo: Option<&str>, id: &str, event: LogEvent, at: &Slots) -> String {
    let repo = repo.filter(|r| !r.is_empty());
    let ids = (event == LogEvent::Shown).then_some(at.ids);
    let pos = if event == LogEvent::Pick { at.pos } else { None };
    serde_json::to_string(&LogLine { ts, login, dept, repo, id, event, ids, pos }).unwrap_or_default()
}

/// A UTC time as `2026-11-22T09:30:00Z`, from seconds since the epoch.
#[must_use]
pub fn iso_utc(secs: u64) -> String {
    let (days, rem) = (secs / 86_400, secs % 86_400);
    // Civil date from days since 1970-01-01 (Howard Hinnant's algorithm).
    let z = i64::try_from(days).unwrap_or(0) + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let day_of_year = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * day_of_year + 2) / 153;
    let d = day_of_year - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z",
        rem / 3600,
        rem % 3600 / 60,
        rem % 60
    )
}

/// The clock of one run, in milliseconds since the epoch, for the `run` line of the log. Every point is optional:
/// a run typed by hand has no `t_tap`, a run that never started has no `t_spawn`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct RunClock {
    /// The person tapped a formula (or the station filled one).
    pub tap: Option<u64>,
    /// The person pressed Send.
    pub send: Option<u64>,
    /// `ask` began in Rust (the IPC arrived).
    pub ask: Option<u64>,
    /// The folder, profile and route were ready.
    pub setup: Option<u64>,
    /// The CLI was about to be spawned.
    pub spawn: Option<u64>,
    /// The first event came back from the CLI.
    pub first_event: Option<u64>,
    /// The first words of the answer came back: what the person waits for.
    pub first_word: Option<u64>,
    /// The run ended.
    pub done: Option<u64>,
}

/// A time as `2026-11-22T09:30:00.123Z`, from milliseconds since the epoch.
#[must_use]
pub fn iso_utc_ms(ms: u64) -> String {
    let base = iso_utc(ms / 1000);
    format!("{}.{:03}Z", base.trim_end_matches('Z'), ms % 1000)
}

/// One `run` line: the five points the strip's timing needs, plus the ones inside Rust (`t_ask`, `t_setup`, `t_first_word`).
#[must_use]
pub fn run_line(login: &str, dept: &str, repo: Option<&str>, id: Option<&str>, ok: bool, c: &RunClock) -> String {
    let iso = |t: Option<u64>| t.map(iso_utc_ms);
    let repo = repo.filter(|r| !r.is_empty());
    serde_json::to_string(&serde_json::json!({
        "ts": iso(c.done).unwrap_or_else(|| iso_utc(now_secs())),
        "login": login,
        "dept": dept,
        "repo": repo,
        "id": id,
        "event": "run",
        "ok": ok,
        "t_tap": iso(c.tap),
        "t_send": iso(c.send),
        "t_ask": iso(c.ask),
        "t_setup": iso(c.setup),
        "t_spawn": iso(c.spawn),
        "t_first_event": iso(c.first_event),
        "t_first_word": iso(c.first_word),
        "t_done": iso(c.done),
    }))
    .unwrap_or_default()
}

/// Appends a `run` line to the same log as the taps. Best effort: a run never fails because its timing could not be written.
pub fn log_run(dept: &str, repo: Option<&str>, id: Option<&str>, ok: bool, clock: &RunClock) {
    let Ok(machine) = machine_dir() else { return };
    let id = id.filter(|i| valid_formula_id(i));
    let login = saved_login();
    let login = if crate::profile::valid_login(&login) { login.as_str() } else { "" };
    if let Err(e) = append_line(&log_path(&machine), &run_line(login, dept, repo, id, ok, clock)) {
        tracing::debug!("run timing not logged: {e}");
    }
}

/// Milliseconds since the epoch.
#[must_use]
pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(0))
}

/// `<machine>/station-log.jsonl`, the file the script reads.
#[must_use]
pub fn log_path(machine: &Path) -> PathBuf {
    machine.join("station-log.jsonl")
}

/// Appends one line (and a newline) in a single write.
fn append_line(path: &Path, line: &str) -> Result<(), PackError> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| PackError::Io(dir.display().to_string(), e))?;
    }
    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|e| PackError::Io(path.display().to_string(), e))?;
    file.write_all(format!("{line}\n").as_bytes())
        .map_err(|e| PackError::Io(path.display().to_string(), e))
}

/// Records a tap or a dismissal in the machine folder's log.
///
/// # Errors
/// On a bad department, repo or id, or a filesystem failure.
pub fn log_event(dept: &str, repo: Option<&str>, id: &str, event: LogEvent) -> Result<(), PackError> {
    log_event_in(&machine_dir()?, &saved_login(), dept, repo, id, event, now_secs())
}

/// [`log_event`] for the home's impressions (`ids`, slot order) and a pick's slot (`pos`).
///
/// # Errors
/// As [`log_event`], and on an empty or invalid id in `ids`.
pub fn log_event_at(dept: &str, repo: Option<&str>, id: &str, event: LogEvent, at: &Slots) -> Result<(), PackError> {
    log_event_slots_in(&machine_dir()?, &saved_login(), dept, repo, id, event, at, now_secs())
}

fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

pub(super) fn log_event_in(
    machine: &Path,
    login: &str,
    dept: &str,
    repo: Option<&str>,
    id: &str,
    event: LogEvent,
    now: u64,
) -> Result<(), PackError> {
    log_event_slots_in(machine, login, dept, repo, id, event, &Slots::default(), now)
}

#[allow(clippy::too_many_arguments)]
pub(super) fn log_event_slots_in(
    machine: &Path,
    login: &str,
    dept: &str,
    repo: Option<&str>,
    id: &str,
    event: LogEvent,
    at: &Slots,
    now: u64,
) -> Result<(), PackError> {
    if !valid_name(dept) {
        return Err(PackError::BadName);
    }
    if let Some(r) = repo.filter(|r| !r.is_empty())
        && !valid_repo(r)
    {
        return Err(PackError::BadRepo(r.to_owned()));
    }
    if event == LogEvent::Shown {
        // An impression names no single option: the ids on screen are the payload, ids only. A slot held by a row
        // with no formula id (a turn row) is an empty string, so the other ids keep their slots.
        let held = |i: &String| i.is_empty() || valid_formula_id(i);
        if !id.is_empty() || at.ids.len() > MAX_SHOWN || !at.ids.iter().all(held) || at.ids.iter().all(String::is_empty) {
            return Err(PackError::Station("shown ids are invalid".to_owned()));
        }
    } else if !valid_formula_id(id) {
        return Err(PackError::Station("formula id is invalid".to_owned()));
    }
    let login = if crate::profile::valid_login(login) { login } else { "" };
    append_line(&log_path(machine), &log_line_at(&iso_utc(now), login, dept, repo, id, event, at))
}
