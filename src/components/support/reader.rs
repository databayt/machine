//! support/reader — the app reads the school `WhatsApp` groups itself, and says plainly when it cannot.
//!
//! Every 5 minutes (the first time 60 s after launch) the app runs the support loop's `ingest` through `job-run.sh`, so the run
//! ledger records it, exactly as "Run now" does. The timer lives here in Rust, not in the web view, whose interval sleeps while the
//! window is hidden. A tick runs only when this is macOS, the kun support scripts are here, `WhatsApp`'s `ChatStorage.sqlite`
//! exists and the person turned "read the school groups" on (off by default, kept in `~/.kun/machine/support.json`).
//! Two ingests never overlap: the timer and "Run now" share one [`Gate`]. A failed tick never crashes or toasts: it is a log
//! line, and the loop's own `~/.claude/state/support/health.json` says what went wrong, which [`status_of`] turns into the one
//! word the desk shows.

use std::{
    fs,
    future::Future,
    io,
    path::{Path, PathBuf},
    sync::{
        LazyLock,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use ts_rs::TS;

use super::SupportError;

/// The first tick comes this long after launch, so the window is up and the Mac has settled.
pub const FIRST_TICK: Duration = Duration::from_mins(1);
/// Then one tick this often.
pub const EVERY: Duration = Duration::from_mins(5);
/// Turning the setting on ticks after this short pause.
const KICK_DELAY: Duration = Duration::from_secs(2);
/// A successful read older than this, with the setting on, is `stale`.
pub const STALE_AFTER_SECS: u64 = 20 * 60;
/// Right after the setting is turned on, an older read is "waiting for the first read", not stale, for this long.
pub const FIRST_READ_GRACE_SECS: u64 = 10 * 60;

const WA_REASONS: [&str; 3] = ["no-access", "missing", "error"];
const INBOX_REASONS: [&str; 3] = ["off", "http", "error"];

/// The first look for an approved reply comes this long after launch, then one every minute.
pub const OUTGOING_FIRST: Duration = Duration::from_secs(45);
pub const OUTGOING_EVERY: Duration = Duration::from_mins(1);

/// The pane System Settings opens for Full Disk Access.
pub const FULL_DISK_ACCESS: &str = "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles";

// ---------------------------------------------------------------------------------------------
// Health: what the loop wrote
// ---------------------------------------------------------------------------------------------

/// The last `WhatsApp` read, from `health.json`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct WhatsappHealth {
    pub ok: bool,
    /// `no-access`, `missing` or `error` when the read failed (a failure with no known reason reads as `error`); empty when it worked.
    pub reason: Option<String>,
    /// When the read ran (success or not). A tick can succeed with no new messages, so judge by this, not `lastMessageAt`.
    pub at: Option<String>,
    pub last_message_at: Option<String>,
}

/// The last inbox read, from `health.json`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct InboxHealth {
    pub ok: bool,
    /// `off`, `http` or `error` when it failed (an unknown reason reads as `error`); empty when it worked. `off` is not an error.
    pub reason: Option<String>,
    pub detail: String,
    pub at: Option<String>,
}

/// `health.json`; a part the file does not have is `None` (unknown).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Health {
    pub whatsapp: Option<WhatsappHealth>,
    pub inbox: Option<InboxHealth>,
}

fn text(v: &Value, key: &str) -> Option<String> {
    match v.get(key) {
        Some(Value::String(s)) if !s.is_empty() => Some(s.clone()),
        _ => None,
    }
}

/// The reason of a failed read: one of `known`, else `error`. A read that worked has none.
fn reason_of(v: &Value, ok: bool, known: &[&str]) -> Option<String> {
    if ok {
        return None;
    }
    Some(text(v, "reason").filter(|r| known.contains(&r.as_str())).unwrap_or_else(|| "error".to_owned()))
}

/// `health.json`, leniently: a missing, broken or wrong-typed file is unknown (`Health::default()`), a part whose `ok` is not a
/// boolean is unknown too.
#[must_use]
pub fn parse_health(text_in: &str) -> Health {
    let Some(root) = serde_json::from_str::<Value>(text_in).ok().filter(Value::is_object) else { return Health::default() };
    let whatsapp = root.get("whatsapp").filter(|w| w.is_object()).and_then(|w| {
        let ok = w.get("ok").and_then(Value::as_bool)?;
        Some(WhatsappHealth { ok, reason: reason_of(w, ok, &WA_REASONS), at: text(w, "at"), last_message_at: text(w, "lastMessageAt") })
    });
    let inbox = root.get("inbox").filter(|i| i.is_object()).and_then(|i| {
        let ok = i.get("ok").and_then(Value::as_bool)?;
        Some(InboxHealth { ok, reason: reason_of(i, ok, &INBOX_REASONS), detail: text(i, "detail").unwrap_or_default(), at: text(i, "at") })
    });
    Health { whatsapp, inbox }
}

/// `<claude>/state/support/health.json`; a missing file is unknown.
#[must_use]
pub fn read_health(claude: &Path) -> Health {
    fs::read_to_string(claude.join("state/support/health.json")).map(|t| parse_health(&t)).unwrap_or_default()
}

// ---------------------------------------------------------------------------------------------
// Status: the one word
// ---------------------------------------------------------------------------------------------

/// Whether reading works, as one word.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "kebab-case")]
pub enum ReadStatus {
    /// A successful read within the last 20 minutes.
    Ok,
    /// macOS refused the read: Kun needs Full Disk Access.
    NoAccess,
    /// The setting is on and no successful read for over 20 minutes.
    Stale,
    /// The read, or the inbox, failed for another reason.
    Error,
    /// The setting is off (or this computer cannot read).
    Off,
    /// Nothing written yet.
    #[default]
    Unknown,
}

/// What the person set and what this computer can do.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Gates {
    /// "Read the school groups" is on.
    pub enabled: bool,
    /// Seconds since the epoch when it was turned on (0 when unknown).
    pub since: u64,
    /// macOS, the support scripts, `job-run.sh` and `WhatsApp`'s database are all here.
    pub available: bool,
}

/// The word for `health` at `now` (seconds since the epoch).
///
/// Off when the setting is off; unknown when the loop wrote nothing usable. A read that failed is `no-access` or `error`. One
/// that worked is `stale` once its `at` is over 20 minutes old (judged by `at`: a tick can succeed with no new messages), except
/// in the first 10 minutes after the setting was turned on, when an older read only means the first one is still to come. An
/// inbox that failed (`http` or `error`) is an error once `WhatsApp` is fine; an inbox that is `off` never is.
#[must_use]
pub fn status_of(health: &Health, gates: &Gates, now: u64) -> ReadStatus {
    if !gates.enabled {
        return ReadStatus::Off;
    }
    let Some(w) = &health.whatsapp else { return ReadStatus::Unknown };
    let at = w.at.as_deref().and_then(epoch_of);
    let waiting_for_first = gates.since > 0 && now.saturating_sub(gates.since) <= FIRST_READ_GRACE_SECS && at.is_none_or(|a| a < gates.since);
    if !w.ok {
        if waiting_for_first {
            return ReadStatus::Unknown;
        }
        return if w.reason.as_deref() == Some("no-access") { ReadStatus::NoAccess } else { ReadStatus::Error };
    }
    let Some(at) = at else { return ReadStatus::Unknown };
    if now.saturating_sub(at) > STALE_AFTER_SECS {
        return if waiting_for_first { ReadStatus::Unknown } else { ReadStatus::Stale };
    }
    match &health.inbox {
        Some(i) if !i.ok && matches!(i.reason.as_deref(), Some("http" | "error")) => ReadStatus::Error,
        _ => ReadStatus::Ok,
    }
}

/// What the desk and the jobs view show about reading.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Groups {
    /// The setting: "read the school groups".
    pub enabled: bool,
    /// This computer can read at all (macOS, the support scripts, `WhatsApp` Desktop); the switch shows only then.
    pub available: bool,
    pub status: ReadStatus,
    /// When the last successful `WhatsApp` read ran (empty when the last one failed or there is none).
    pub last_read_at: Option<String>,
}

#[must_use]
pub fn groups_of(health: &Health, gates: &Gates, now: u64) -> Groups {
    Groups {
        enabled: gates.enabled,
        available: gates.available,
        status: status_of(health, gates, now),
        last_read_at: health.whatsapp.as_ref().filter(|w| w.ok).and_then(|w| w.at.clone()),
    }
}

/// `YYYY-MM-DDTHH:MM:SS[.fff](Z|±HH:MM)` as seconds since the epoch; `None` for anything else (a missing zone reads as UTC).
#[must_use]
pub fn epoch_of(iso: &str) -> Option<u64> {
    let (date, rest) = iso.trim().split_once(['T', ' '])?;
    let mut ymd = date.split('-');
    let year: i64 = ymd.next()?.parse().ok()?;
    let month: i64 = ymd.next()?.parse().ok()?;
    let day: i64 = ymd.next()?.parse().ok()?;
    if ymd.next().is_some() || !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    let (clock, zone) = rest.find(['Z', 'z', '+', '-']).map_or((rest, ""), |i| rest.split_at(i));
    let mut hms = clock.split(':');
    let hour: i64 = hms.next()?.parse().ok()?;
    let minute: i64 = hms.next()?.parse().ok()?;
    let second: i64 = hms.next().map_or(Some(0), |s| s.split('.').next()?.parse().ok())?;
    if hms.next().is_some() || !(0..24).contains(&hour) || !(0..60).contains(&minute) || !(0..61).contains(&second) {
        return None;
    }
    let offset: i64 = match zone {
        "" | "Z" | "z" => 0,
        zone => {
            let sign = if zone.starts_with('-') { -1 } else { 1 };
            let digits: String = zone[1..].chars().filter(char::is_ascii_digit).collect();
            if digits.len() != 4 {
                return None;
            }
            let (zone_h, zone_m): (i64, i64) = (digits[..2].parse().ok()?, digits[2..].parse().ok()?);
            sign * (zone_h * 3600 + zone_m * 60)
        }
    };
    // Days since 1970-01-01 (Howard Hinnant's days-from-civil).
    let year = if month <= 2 { year - 1 } else { year };
    let era = year.div_euclid(400);
    let year_of_era = year - era * 400;
    let day_of_year = (153 * (if month > 2 { month - 3 } else { month + 9 }) + 2) / 5 + day - 1;
    let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
    let days = era * 146_097 + day_of_era - 719_468;
    u64::try_from(days * 86_400 + hour * 3600 + minute * 60 + second - offset).ok()
}

/// Seconds since the epoch, now.
#[must_use]
pub fn now_secs() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

// ---------------------------------------------------------------------------------------------
// The setting: off by default, kept beside the app's other small files
// ---------------------------------------------------------------------------------------------

/// `~/.kun/machine/support.json`: `{"readGroups": false, "readGroupsSince": 0}`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Prefs {
    /// Read the school groups every 5 minutes. Off until a person turns it on.
    pub read_groups: bool,
    /// When it was turned on, seconds since the epoch.
    pub read_groups_since: u64,
}

/// The saved preferences; a missing or damaged file is the default (off), so nothing starts reading by accident.
#[must_use]
pub fn load_prefs_in(dir: &Path) -> Prefs {
    fs::read_to_string(dir.join("support.json")).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

/// Writes the preferences atomically.
///
/// # Errors
/// When the folder or the file cannot be written.
pub fn save_prefs_in(dir: &Path, prefs: &Prefs) -> io::Result<()> {
    fs::create_dir_all(dir)?;
    let json = serde_json::to_string_pretty(prefs).map_err(io::Error::other)?;
    let tmp = dir.join("support.json.tmp");
    fs::write(&tmp, json)?;
    fs::rename(&tmp, dir.join("support.json"))
}

/// Turns reading on or off at `now`; turning it on again when it already is keeps the first time.
///
/// # Errors
/// When the file cannot be written.
pub fn set_reading_in(dir: &Path, on: bool, now: u64) -> io::Result<Prefs> {
    let old = load_prefs_in(dir);
    let prefs = Prefs { read_groups: on, read_groups_since: if on { if old.read_groups { old.read_groups_since } else { now } } else { 0 } };
    save_prefs_in(dir, &prefs)?;
    Ok(prefs)
}

// ---------------------------------------------------------------------------------------------
// Can this computer read?
// ---------------------------------------------------------------------------------------------

/// `WhatsApp` Desktop's database, under the home folder.
#[must_use]
pub fn whatsapp_db(home: &Path) -> PathBuf {
    home.join("Library/Group Containers/group.net.whatsapp.WhatsApp.shared/ChatStorage.sqlite")
}

/// All four must hold: macOS, kun's `scripts/support/loop.mjs`, `~/.claude/bin/job-run.sh` and `WhatsApp`'s `ChatStorage.sqlite`.
#[must_use]
pub fn available_in(macos: bool, kun: &Path, home: &Path) -> bool {
    macos && kun.join("scripts/support/loop.mjs").is_file() && home.join(".claude/bin/job-run.sh").is_file() && whatsapp_db(home).is_file()
}

/// The setting and the computer, right now (read again on every tick, so a change needs no restart).
#[must_use]
pub fn gates_now() -> Gates {
    let prefs = crate::pack::machine_dir().map(|d| load_prefs_in(&d)).unwrap_or_default();
    let available = match (crate::pack::kun_dir(), dirs::home_dir()) {
        (Ok(kun), Some(home)) => available_in(cfg!(target_os = "macos"), &kun, &home),
        _ => false,
    };
    Gates { enabled: prefs.read_groups, since: prefs.read_groups_since, available }
}

/// Sending needs macOS, kun's `scripts/support/loop.mjs` and `WhatsApp` Desktop's database. Unlike reading it does not need the
/// "read the school groups" setting or `job-run.sh`: a person's approved reply goes out whatever that switch says.
#[must_use]
pub fn outgoing_available_in(macos: bool, kun: &Path, home: &Path) -> bool {
    macos && kun.join("scripts/support/loop.mjs").is_file() && whatsapp_db(home).is_file()
}

/// Whether the minute timer runs `outgoing` now: only when sending can work here and `cases-meta.json` holds an approved reply
/// (`meta` is its text, `None` when there is no file).
#[must_use]
pub fn outgoing_due(available: bool, meta: Option<&str>) -> bool {
    available && meta.is_some_and(super::send::has_approved)
}

/// The timer's decision, read again every minute from this Mac.
#[must_use]
pub fn outgoing_due_now() -> bool {
    let (Ok(kun), Some(home)) = (crate::pack::kun_dir(), dirs::home_dir()) else { return false };
    let available = outgoing_available_in(cfg!(target_os = "macos"), &kun, &home);
    outgoing_due(available, fs::read_to_string(home.join(".claude/state/support/cases-meta.json")).ok().as_deref())
}

// ---------------------------------------------------------------------------------------------
// One ingest at a time
// ---------------------------------------------------------------------------------------------

/// A one-at-a-time latch: whoever [`enter`](Gate::enter)s holds it until the guard drops.
#[derive(Debug, Default)]
pub struct Gate(AtomicBool);

/// Held while an ingest runs; dropping it lets the next one in.
#[derive(Debug)]
pub struct Entered<'a>(&'a Gate);

impl Gate {
    #[must_use]
    pub const fn new() -> Self {
        Self(AtomicBool::new(false))
    }

    /// `None` while another holder is in.
    pub fn enter(&self) -> Option<Entered<'_>> {
        self.0.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire).ok().map(|_| Entered(self))
    }
}

impl Drop for Entered<'_> {
    fn drop(&mut self) {
        self.0.0.store(false, Ordering::Release);
    }
}

/// The latch the timer and "Run now" of `ingest` share.
pub static INGEST: Gate = Gate::new();

/// What one tick did.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Tick {
    /// A condition did not hold (not macOS, no scripts, no `WhatsApp`, or the setting is off): nothing ran.
    Skipped,
    /// Another ingest was running: nothing ran.
    Busy,
    /// The ingest ran and finished.
    Ran,
    /// The ingest ran and failed; the message is for the log only.
    Failed(String),
}

/// One tick: runs `run` when `runnable` and nobody else is ingesting.
pub async fn tick_with<F, Fut>(gate: &Gate, runnable: bool, run: F) -> Tick
where
    F: FnOnce() -> Fut,
    Fut: Future<Output = Result<String, SupportError>>,
{
    if !runnable {
        return Tick::Skipped;
    }
    let Some(_held) = gate.enter() else { return Tick::Busy };
    match run().await {
        Ok(_) => Tick::Ran,
        Err(e) => Tick::Failed(e.to_string()),
    }
}

/// Turning the setting on asks the timer to tick now instead of waiting.
static KICK: LazyLock<tokio::sync::Notify> = LazyLock::new(tokio::sync::Notify::new);

pub fn kick() {
    KICK.notify_one();
}

/// The timer: started once from the plugin's setup and alive as long as the app (the runtime's end drops it; a running ingest
/// is killed with it, `kill_on_drop`). Each round reads the setting and the computer again.
pub async fn background() {
    tokio::select! {
        () = tokio::time::sleep(FIRST_TICK) => {}
        () = KICK.notified() => tokio::time::sleep(KICK_DELAY).await,
    }
    loop {
        let g = gates_now();
        match tick_with(&INGEST, g.enabled && g.available, || super::run_ledger("ingest")).await {
            Tick::Failed(e) => tracing::warn!("support: reading the school groups failed: {e}"),
            Tick::Skipped | Tick::Busy | Tick::Ran => {}
        }
        tokio::select! {
            () = tokio::time::sleep(EVERY) => {}
            () = KICK.notified() => tokio::time::sleep(KICK_DELAY).await,
        }
    }
}

/// The send timer: started once beside [`background`]. Every minute, when a reply is approved, it runs `outgoing` (which sends at
/// most one). It shares [`INGEST`] with the ingest timer, so the two never write `cases.json` together; a busy latch skips the
/// minute. Only fixed words are logged.
pub async fn outgoing_background() {
    tokio::time::sleep(OUTGOING_FIRST).await;
    loop {
        match tick_with(&INGEST, outgoing_due_now(), super::send::run_outgoing).await {
            Tick::Failed(e) => tracing::warn!("support: sending an approved reply failed: {e}"),
            Tick::Ran | Tick::Skipped | Tick::Busy => {}
        }
        tokio::time::sleep(OUTGOING_EVERY).await;
    }
}

#[cfg(test)]
#[path = "reader_test.rs"]
mod tests;
