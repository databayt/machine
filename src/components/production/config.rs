use std::time::Duration;

/// The script, relative to a skills folder.
pub(super) const SCRIPT: &str = "produce/scripts/produce.mjs";
pub(super) const LIST_TIMEOUT: Duration = Duration::from_secs(10);
pub(super) const STATUS_TIMEOUT: Duration = Duration::from_secs(10);
pub(super) const NETWORK_TIMEOUT: Duration = Duration::from_secs(10);
pub(super) const LOCK_TIMEOUT: Duration = Duration::from_secs(20);
/// The biggest spec (one `kun-spec` block) and plan (all 14 stages) the app writes to disk.
pub(super) const MAX_SPEC_BYTES: usize = 64 * 1024;
pub(super) const MAX_PLAN_BYTES: usize = 256 * 1024;
/// The biggest thumbnail sent over IPC.
pub(super) const MAX_THUMB_BYTES: u64 = 1_500_000;
/// `produce readiness` checks the machine and the tools: slower than a list.
pub(super) const READY_TIMEOUT: Duration = Duration::from_secs(30);
/// `video-jobs.mjs gates`.
pub(super) const GATES_TIMEOUT: Duration = Duration::from_secs(10);
pub(super) const GATES_SCRIPT: &str = "video-jobs.mjs";
