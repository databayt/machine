use std::time::Duration;

/// How often the machine checks itself while the app runs.
pub(super) const INTERVAL: Duration = Duration::from_mins(10);
