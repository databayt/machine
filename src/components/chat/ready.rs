//! ready — which chat models are ready to answer, so the picker can hide the others.
//!
//! One row per known agent CLI and per web seat kun ships an adapter for. Three things feed it, all kept as a
//! target, a state and a time in `<machine dir>/ready.json` (owner-only, never a credential):
//! - a run (chat, a fallback rung, `/ask`, a bus child, a seat ask) that ends with a sign-in, usage-limit or
//!   account error sets that target's state; a successful answer sets it ready;
//! - a seat's page status (`web_status`) and its saved account file (`seats/<id>.json`);
//! - a cheap, read-only local check of the agent (`claude auth status`, `codex login status`,
//!   `hermes auth status <provider>`, `opencode models`), each limited to five seconds and made at most once
//!   in ten minutes. A check never spends a model call and its output is read, never stored.

use std::{
    collections::{BTreeMap, HashMap},
    io::Read as _,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{Mutex, OnceLock, PoisonError},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::{
    door::bus::{Hands, IMAGE_SEATS, Runner as _},
    driver::{self, DriverKind, Event, Unavailable},
};

/// The event the UI listens for: sent whenever a stored state changes. No payload.
pub const EVENT: &str = "chat://ready";
/// How long one check may take.
const CHECK_LIMIT: Duration = Duration::from_secs(5);
/// How long a check answer is reused.
const CHECK_EVERY: Duration = Duration::from_mins(10);
/// A limit with no known end lasts this long.
const LIMIT_SECS: u64 = 3600;
const DAY_SECS: u64 = 24 * 3600;
/// The most bytes read from a check.
const MAX_CHECK_BYTES: u64 = 64 * 1024;
/// The longest `until` text kept.
const MAX_UNTIL: usize = 120;

/// Why a target is not ready.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "chat/types.ts")]
pub enum Reason {
    Login,
    Limit,
    Restricted,
    Missing,
    Unknown,
}

/// One row of the list: `target` is `agent:codex` or `seat:chatgpt`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "chat/types.ts")]
pub struct Ready {
    pub target: String,
    pub ready: bool,
    pub reason: Option<Reason>,
    /// When a limit ends, in the words the site or CLI used (or an ISO time).
    pub until: Option<String>,
}

impl Ready {
    fn ok(target: &str) -> Self {
        Self { target: target.to_owned(), ready: true, reason: None, until: None }
    }

    fn not(target: &str, reason: Reason, until: Option<String>) -> Self {
        Self { target: target.to_owned(), ready: false, reason: Some(reason), until }
    }
}

/// What is stored for a target.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Ready,
    Login,
    Limit,
    Restricted,
}

/// One target's stored state.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Stored {
    pub state: State,
    /// Seconds since the epoch when it was set.
    pub at: u64,
    /// For a limit: when it ends, as the source worded it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub until: Option<String>,
    /// For a limit: when it ends, in epoch seconds, when that is known.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub until_at: Option<u64>,
}

// ----------------------------------------------------------------------------- targets

/// The target id of an agent.
#[must_use]
pub fn agent_target(kind: DriverKind) -> String {
    format!("agent:{}", kind.binary().trim_end_matches(".sh").trim_start_matches("kun-"))
}

/// The target id of a seat.
#[must_use]
pub fn seat_target(id: &str) -> String {
    format!("seat:{id}")
}

/// The target id of a picture seat. It draws in the vault Chrome, whose sign-ins are not the app's own seats'.
#[must_use]
pub fn image_target(id: &str) -> String {
    format!("image:{id}")
}

/// The agents that have a row: the programs on disk.
fn agents() -> impl Iterator<Item = DriverKind> {
    DriverKind::ALL.into_iter()
}

fn valid_target(target: &str) -> bool {
    match target.split_once(':') {
        Some(("agent", name)) => agents().any(|k| agent_target(k) == format!("agent:{name}")),
        Some(("seat", id)) => crate::web::valid_seat_id(id),
        Some(("image", id)) => IMAGE_SEATS.contains(&id),
        _ => false,
    }
}

// ----------------------------------------------------------------------------- the file

fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

fn file_in(dir: &Path) -> PathBuf {
    dir.join("ready.json")
}

/// The stored states; a missing or damaged file is empty.
#[must_use]
pub fn read_in(dir: &Path) -> BTreeMap<String, Stored> {
    std::fs::read_to_string(file_in(dir)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

static WRITE: Mutex<()> = Mutex::new(());

/// `until` as an epoch time when it is an ISO time (`2026-12-08T21:00:00Z` or with `±hh:mm`).
fn parse_until(text: &str) -> Option<u64> {
    let (date, rest) = text.trim().split_once('T')?;
    let mut parts = date.split('-');
    let year: i64 = parts.next()?.parse().ok()?;
    let month: i64 = parts.next()?.parse().ok()?;
    let day: i64 = parts.next()?.parse().ok()?;
    let (clock, offset) = if let Some(clock) = rest.strip_suffix('Z') {
        (clock, 0_i64)
    } else {
        let at = rest.rfind(['+', '-'])?;
        let (clock, zone) = rest.split_at(at);
        let sign = if zone.starts_with('-') { -1 } else { 1 };
        let (zone_hours, zone_minutes) = zone[1..].split_once(':')?;
        (clock, sign * (zone_hours.parse::<i64>().ok()? * 3600 + zone_minutes.parse::<i64>().ok()? * 60))
    };
    let mut hms = clock.split('.').next()?.split(':');
    let hour: i64 = hms.next()?.parse().ok()?;
    let minute: i64 = hms.next()?.parse().ok()?;
    let second: i64 = hms.next().unwrap_or("0").parse().ok()?;
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) || hour > 23 || minute > 59 || second > 60 {
        return None;
    }
    // Days from the civil date (Howard Hinnant's algorithm).
    let year = if month <= 2 { year - 1 } else { year };
    let era = year.div_euclid(400);
    let year_of_era = year - era * 400;
    let day_of_year = (153 * (if month > 2 { month - 3 } else { month + 9 }) + 2) / 5 + day - 1;
    let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
    let days = era * 146_097 + day_of_era - 719_468;
    u64::try_from(days * 86_400 + hour * 3600 + minute * 60 + second - offset).ok()
}

/// When a stored state stops counting, in epoch seconds; `None` when only a new answer ends it. A limit ends at its time,
/// or after an hour. A target with no sign-in check (Antigravity, the free lane, a picture seat) is hidden by its own last
/// run, so it must come back by itself to be tried again: a picture seat's sign-in after an hour, the others after a day.
/// A restricted account is tried again after a day, a restricted picture seat after a week.
fn ends_at(target: &str, s: &Stored) -> Option<u64> {
    let image = target.starts_with("image:");
    let checked = target.starts_with("seat:") || agents().any(|k| probe_kind(k) && agent_target(k) == target);
    let after = match s.state {
        State::Ready => return None,
        State::Limit => return Some(s.until_at.unwrap_or(s.at.saturating_add(LIMIT_SECS))),
        State::Login if checked => return None,
        State::Login if image => LIMIT_SECS,
        State::Restricted if image => 7 * DAY_SECS,
        State::Login | State::Restricted => DAY_SECS,
    };
    Some(s.at.saturating_add(after))
}

/// What a stored state means at `now` (see [`ends_at`]).
fn effective(target: &str, s: &Stored, now: u64) -> State {
    if ends_at(target, s).is_some_and(|end| end <= now) { State::Ready } else { s.state }
}

fn clip(text: &str) -> String {
    text.chars().take(MAX_UNTIL).collect::<String>().trim().to_owned()
}

/// Sets `target`'s state. True when something changed (the file is written only then). A target that is not an agent
/// or a seat is ignored.
pub fn set_in(dir: &Path, target: &str, state: State, until: Option<&str>, now: u64) -> bool {
    if !valid_target(target) {
        return false;
    }
    let until = until.map(clip).filter(|u| !u.is_empty());
    let _guard = WRITE.lock().unwrap_or_else(PoisonError::into_inner);
    let mut all = read_in(dir);
    if let Some(prev) = all.get(target)
        && effective(target, prev, now) == state
        && prev.state == state
        && prev.until == until
    {
        return false;
    }
    let until_at = until.as_deref().and_then(parse_until);
    all.insert(target.to_owned(), Stored { state, at: now, until, until_at });
    let body = serde_json::to_string_pretty(&all).unwrap_or_default();
    crate::web::seats::write_private(&file_in(dir), body.as_bytes()).is_ok()
}

// ----------------------------------------------------------------------------- the global store

static NOTIFY: OnceLock<Box<dyn Fn() + Send + Sync>> = OnceLock::new();

/// Registers what is called when a stored state changes (the app sends [`EVENT`]).
pub fn set_notifier(f: impl Fn() + Send + Sync + 'static) {
    let _ = NOTIFY.set(Box::new(f));
}

/// The app's own folder; nothing is stored during the unit tests (their `_in` forms take a folder).
fn store_dir() -> Option<PathBuf> {
    if cfg!(test) {
        return None;
    }
    crate::pack::machine_dir().ok()
}

/// Sets the state of `target` in the app's folder and tells the UI when it changed.
pub fn set(target: &str, state: State, until: Option<&str>) {
    let Some(dir) = store_dir() else { return };
    if set_in(&dir, target, state, until, now_secs())
        && let Some(f) = NOTIFY.get()
    {
        f();
    }
}

// ----------------------------------------------------------------------------- what a run says

/// The state a run's failure text means, with the limit's end when it names one.
#[must_use]
pub fn classify_text(text: &str) -> Option<(State, Option<String>)> {
    let t = text.trim();
    // A seat's own words (the adapter's `limit:` / `login:` lines).
    if let Some(rest) = t.strip_prefix("limit:") {
        return Some((State::Limit, Some(rest.trim().to_owned()).filter(|r| !r.is_empty())));
    }
    if t.starts_with("login:") {
        return Some((State::Login, None));
    }
    if t.contains("has restricted Gemini") {
        return Some((State::Restricted, None));
    }
    match driver::classify_unavailable(t)? {
        Unavailable::NotSignedIn | Unavailable::NoSubscription => Some((State::Login, None)),
        Unavailable::UsageLimit { resets_at } => Some((State::Limit, resets_at)),
        Unavailable::Restricted => Some((State::Restricted, None)),
    }
}

/// Watches a run's events and says what its end means for the target.
#[derive(Debug, Default)]
pub struct Watch {
    last: Option<Last>,
}

#[derive(Debug)]
enum Last {
    Done { ok: bool, result: Option<String> },
    Error(String),
}

impl Watch {
    /// Takes one event of the run.
    pub fn see(&mut self, event: &Event) {
        match event {
            // A bare failed `done` after an error adds nothing: the error's words stay.
            Event::Done { ok: false, result: None, .. } if matches!(self.last, Some(Last::Error(_))) => {}
            Event::Done { ok, result, .. } => self.last = Some(Last::Done { ok: *ok, result: result.clone() }),
            Event::Error { message } => self.last = Some(Last::Error(message.clone())),
            _ => {}
        }
    }

    /// The state the run ended in: an answer is ready; a sign-in, limit or account error is that state; any other
    /// ending says nothing.
    #[must_use]
    pub fn verdict(&self) -> Option<(State, Option<String>)> {
        match self.last.as_ref()? {
            Last::Done { ok: true, .. } => Some((State::Ready, None)),
            Last::Done { ok: false, result: Some(r) } => classify_text(r),
            Last::Done { .. } => None,
            Last::Error(m) => classify_text(m),
        }
    }

    /// Records the verdict for `target` in the app's folder.
    pub fn finish(&self, target: &str) {
        if let Some((state, until)) = self.verdict() {
            set(target, state, until.as_deref());
        }
    }
}

// ----------------------------------------------------------------------------- the checks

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
        DriverKind::Agy | DriverKind::Free | DriverKind::Web => None,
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

// ----------------------------------------------------------------------------- the rows

/// The state of a seat from its saved account file, when it has none stored.
fn seat_from_account(seats_dir: &Path, id: &str) -> Option<bool> {
    crate::web::seats::read_cache(seats_dir, id).map(|c| c.signed_in)
}

fn row_from(target: &str, s: &Stored, now: u64) -> Ready {
    match effective(target, s, now) {
        State::Ready => Ready::ok(target),
        State::Login => Ready::not(target, Reason::Login, None),
        State::Limit => Ready::not(target, Reason::Limit, s.until.clone()),
        State::Restricted => Ready::not(target, Reason::Restricted, None),
    }
}

/// The rows: every agent (`installed` says which are on this computer) and every seat id given.
#[must_use]
pub fn rows_in(dir: &Path, seats_dir: &Path, installed: &[DriverKind], seats: &[String], now: u64) -> Vec<Ready> {
    let stored = read_in(dir);
    let mut out = Vec::new();
    for kind in agents() {
        let target = agent_target(kind);
        if !installed.contains(&kind) {
            out.push(Ready::not(&target, Reason::Missing, None));
            continue;
        }
        // No answer about an installed agent counts as ready.
        out.push(stored.get(&target).map_or_else(|| Ready::ok(&target), |s| row_from(&target, s, now)));
    }
    for id in seats {
        let target = seat_target(id);
        out.push(match stored.get(&target) {
            Some(s) => row_from(&target, s, now),
            None => match seat_from_account(seats_dir, id) {
                Some(true) => Ready::ok(&target),
                Some(false) => Ready::not(&target, Reason::Login, None),
                None => Ready::not(&target, Reason::Unknown, None),
            },
        });
    }
    out
}

/// Why `kind` is not ready now, as a bus refusal (`login: …` / `limit: …`); `None` when it is ready or unknown.
#[must_use]
pub fn blocked_in(dir: &Path, kind: DriverKind, name: &str, now: u64) -> Option<String> {
    blocked_target_in(dir, &agent_target(kind), name, now)
}

/// [`blocked_in`] for any target; a picture seat names the Chrome it draws in.
#[must_use]
pub fn blocked_target_in(dir: &Path, target: &str, name: &str, now: u64) -> Option<String> {
    let stored = read_in(dir);
    let s = stored.get(target)?;
    match effective(target, s, now) {
        State::Login if target.starts_with("image:") => Some(format!("login: {name} needs a sign-in in the Chrome Kun draws in")),
        State::Restricted if target.starts_with("image:") => Some(format!("login: {name} is restricted on this account")),
        State::Ready => None,
        State::Login => Some(format!("login: {name} needs a sign-in")),
        State::Restricted => Some(format!("login: {name} needs its account verified: open it once in a terminal")),
        State::Limit => Some(format!("limit: {name} reached its usage limit{}", s.until.as_deref().map(|u| format!(" (resets {u})")).unwrap_or_default())),
    }
}

/// [`blocked_in`] on the app's folder.
#[must_use]
pub fn blocked(kind: DriverKind, name: &str) -> Option<String> {
    store_dir().and_then(|d| blocked_in(&d, kind, name, now_secs()))
}

/// Why a picture seat is not ready now; `None` when it is ready or nothing is known.
#[must_use]
pub fn image_blocked(seat: &str) -> Option<String> {
    let name = if seat == "gemini" { "Gemini" } else { "ChatGPT" };
    store_dir().and_then(|d| blocked_target_in(&d, &image_target(seat), name, now_secs()))
}

/// Records how a picture ended: made, or the seat's own refusal. Any other failure says nothing.
pub fn note_image(seat: &str, error: Option<&str>) {
    let verdict = error.map_or(Some((State::Ready, None)), classify_text);
    if let Some((state, until)) = verdict {
        set(&image_target(seat), state, until.as_deref());
    }
}

static CHECKED: std::sync::LazyLock<Mutex<HashMap<&'static str, Instant>>> = std::sync::LazyLock::new(Mutex::default);

/// Whether `kind`'s check is due (never made, or made over ten minutes ago, or `fresh`); marks it made.
fn check_due(kind: DriverKind, fresh: bool, now: Instant) -> bool {
    let mut at = CHECKED.lock().unwrap_or_else(PoisonError::into_inner);
    if !fresh && at.get(kind.binary()).is_some_and(|t| now.duration_since(*t) < CHECK_EVERY) {
        return false;
    }
    at.insert(kind.binary(), now);
    true
}

/// The picture seats' rows: ready until a picture says otherwise.
#[must_use]
pub fn image_rows_in(dir: &Path, now: u64) -> Vec<Ready> {
    let stored = read_in(dir);
    IMAGE_SEATS
        .iter()
        .map(|id| {
            let target = image_target(id);
            stored.get(&target).map_or_else(|| Ready::ok(&target), |s| row_from(&target, s, now))
        })
        .collect()
}

/// Runs the due checks (in parallel, each limited to five seconds) and stores their answers. Blocking.
fn run_checks(found: &[(DriverKind, PathBuf)], dir: &Path, home: &Path, fresh: bool) {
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

/// `rows` for the app. `fresh` waits for the checks; otherwise the store answers at once and the due checks run behind it,
/// with [`EVENT`] when one changes something, so the list never waits for a slow CLI. Blocking: call it off the async threads.
#[must_use]
pub fn rows_now(fresh: bool) -> Vec<Ready> {
    let dirs = driver::search_dirs();
    let found: Vec<(DriverKind, PathBuf)> = agents().filter_map(|k| driver::find_driver(k, &dirs).map(|b| (k, b))).collect();
    let installed: Vec<DriverKind> = found.iter().map(|(k, _)| *k).collect();
    let (Some(dir), Some(home)) = (store_dir(), dirs::home_dir()) else {
        return rows_in(Path::new(""), Path::new(""), &installed, &[], now_secs());
    };
    if fresh {
        run_checks(&found, &dir, &home, true);
    } else {
        let dir = dir.clone();
        std::thread::spawn(move || run_checks(&found, &dir, &home, false));
    }
    let seats: Vec<String> = crate::web::seat_infos().into_iter().filter(|s| s.adapter).map(|s| s.id).collect();
    let mut rows = rows_in(&dir, &dir.join("seats"), &installed, &seats, now_secs());
    if Hands.images_ready() {
        rows.extend(image_rows_in(&dir, now_secs()));
    }
    rows
}

/// Whether the agent has a cheap check.
fn probe_kind(kind: DriverKind) -> bool {
    matches!(kind, DriverKind::Claude | DriverKind::Codex | DriverKind::Hermes | DriverKind::Opencode)
}

#[cfg(test)]
#[path = "ready_test.rs"]
mod tests;
