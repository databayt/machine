//! support/reader — the app reads the school `WhatsApp` groups itself, and says plainly when it cannot.
//!
//! Every 5 minutes (the first time 60 s after launch) the app runs the support loop's `tick` (ingest, the brain, the automatic answer, the follow-ups) through `job-run.sh` as `support:ingest`, so the run
//! ledger records it, exactly as "Run now" does. The timer lives here in Rust, not in the web view, whose interval sleeps while the
//! window is hidden. A tick runs only when this is macOS, the kun support scripts are here, `WhatsApp`'s `ChatStorage.sqlite`
//! exists and the person turned "read the school groups" on (off by default, kept in `~/.kun/machine/support.json`).
//! Two ingests never overlap: the timer and "Run now" share one [`Gate`]. A failed tick never crashes or toasts: it is a log
//! line, and the loop's own `~/.claude/state/support/health.json` says what went wrong, which [`status_of`] turns into the one
//! word the desk shows.

use std::{fs, future::Future, io, path::{Path, PathBuf}, sync::LazyLock, time::Duration};

use super::SupportError;

pub use super::reader_types::{
    Entered, Gate, Gates, Groups, Health, InboxHealth, Notice, Prefs, ReadStatus, Tick, WhatsappHealth,
};
pub use super::reader_status::{epoch_of, groups_of, now_secs, parse_health, read_health, status_of};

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

pub(super) const WA_REASONS: [&str; 3] = ["no-access", "missing", "error"];

pub(super) const INBOX_REASONS: [&str; 3] = ["off", "http", "error"];

/// The first look for an approved reply comes this long after launch, then one every minute.
pub const OUTGOING_FIRST: Duration = Duration::from_secs(45);

pub const OUTGOING_EVERY: Duration = Duration::from_mins(1);

/// The pane System Settings opens for Full Disk Access.
pub const FULL_DISK_ACCESS: &str = "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles";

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

/// Whether the file is there. macOS privacy can refuse even the look, and that file is still there: the tick then runs, the loop
/// writes `no-access` to `health.json` and the desk says Full Disk Access is needed, instead of skipping without a word.
fn there(file: &Path) -> bool {
    match fs::metadata(file) {
        Ok(m) => m.is_file(),
        Err(e) => e.kind() == io::ErrorKind::PermissionDenied,
    }
}

/// All four must hold: macOS, kun's `scripts/support/loop.mjs`, `~/.claude/bin/job-run.sh` and `WhatsApp`'s `ChatStorage.sqlite`.
#[must_use]
pub fn available_in(macos: bool, kun: &Path, home: &Path) -> bool {
    macos && kun.join("scripts/support/loop.mjs").is_file() && home.join(".claude/bin/job-run.sh").is_file() && there(&whatsapp_db(home))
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

/// The latch the timer and "Run now" of `ingest` share.
pub static INGEST: Gate = Gate::new();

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
        match tick_with(&INGEST, g.enabled && g.available, super::run::run_tick).await {
            Tick::Failed(e) => tracing::warn!("support: the support tick failed: {e}"),
            Tick::Ran => super::notify::after_tick().await,
            Tick::Skipped | Tick::Busy => {}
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
