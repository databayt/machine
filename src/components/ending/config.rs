use std::time::Duration;

/// Runs remembered at once; the oldest is forgotten.
pub(super) const MAX_RUNS: usize = 48;
/// Commands and file changes kept of one run.
pub(super) const MAX_STEPS: usize = 4000;
/// Rows of each kind a card shows.
pub(super) const MAX_COMMITS: usize = 12;
pub(super) const MAX_CHECKS: usize = 6;
pub(super) const MAX_LINKS: usize = 6;
pub(super) const MAX_OPEN: usize = 5;
/// The longest open item, next step or commit subject, in characters.
pub(super) const MAX_LINE: usize = 200;
/// A commit may land this long before or after the moments the events were read.
pub(super) const SLACK_MS: u64 = 2_000;
/// How long filing one issue may take.
pub(super) const FILE_TIMEOUT: Duration = Duration::from_mins(1);
/// Clones looked at in parallel.
pub(super) const THREADS: usize = 8;
/// What is kept of a run's edits, to show and undo them.
pub(super) const KEEP_BYTES: usize = 8 * 1024 * 1024;
/// The longest diff a card shows, in characters.
pub(super) const DIFF_MAX: usize = 20_000;
/// The block an agent may close with.
pub(super) const BLOCK: &str = "kun-ending";
