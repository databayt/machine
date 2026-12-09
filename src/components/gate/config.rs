use std::time::Duration;

/// How often the ledger is uploaded while the app runs.
pub(super) const INTERVAL: Duration = Duration::from_mins(1);

/// After a record or a finish, wait this long (more may follow) before uploading.
pub(super) const DEBOUNCE: Duration = Duration::from_secs(5);

pub(super) const POOL_LIMIT: usize = 200;

pub(super) const POOL_MAX: usize = 500;

/// The most `categories.json` may weigh: a bigger file is refused.
pub(super) const CATEGORIES_MAX: u64 = 256 * 1024;
