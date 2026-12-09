use std::time::Duration;

/// kun's script, relative to its checkout.
pub const SCRIPT: &str = ".claude/scripts/jobs.mjs";
/// The marker line the script carries while its output keeps this shape.
pub const MARKER: &str = "jobs.mjs contract v1";
/// Listing probes GitHub and launchd: give it time, but not forever.
pub const LIST_TIMEOUT: Duration = Duration::from_secs(20);
/// Run, pause and resume.
pub const ACT_TIMEOUT: Duration = Duration::from_mins(1);
/// The log tail the page asks for by default, and the most it may ask.
pub const LOG_DEFAULT: u32 = 80;
pub const LOG_MAX: u32 = 500;
/// The longest key kun makes is far shorter; this is the ceiling.
pub(super) const KEY_MAX: usize = 160;
/// The longest log text handed to the page, in bytes.
pub(super) const LOG_BYTES: usize = 200 * 1024;

/// What a job can be asked to do, as the script names it.
pub const ACTIONS: [&str; 4] = ["run", "pause", "resume", "log"];
/// The states the page draws; anything else reads as `unknown`.
pub const STATES: [&str; 7] = ["ok", "warn", "red", "stale", "paused", "running", "unknown"];

/// How often the watched list is recomputed, and how long a lease lasts (2.5 intervals, so one missed renewal is forgiven).
pub(super) const WATCH_EVERY: Duration = Duration::from_mins(1);
pub(super) const WATCH_LEASE: Duration = Duration::from_secs(150);
