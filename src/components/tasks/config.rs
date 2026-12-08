/// The seed's file name, in the working folder.
pub const SEED_FILE: &str = "TASK.md";

/// Written beside the seed of a task whose issue carries `data:private`, holding its id. The seed's own
/// header only names the repos, so this is what a later run reads to know the task is private.
pub const PRIVATE_FILE: &str = "TASK.private";

/// The driver this machine runs (the profile's when it fixes one) and the milliseconds since the
/// task was started here (the seed's age); both best effort.
/// The longest duration the kun API accepts on a run receipt (`receiptSchema.durationMs`).
pub(super) const MAX_RECEIPT_MS: u64 = 7 * 24 * 3600 * 1000;

pub(super) const FETCH_EVERY: std::time::Duration = std::time::Duration::from_mins(2);

/// How long after a cold, snapshot-less answer the first background fetch runs.
pub(super) const FIRST_FETCH: std::time::Duration = std::time::Duration::from_secs(5);
