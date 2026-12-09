use std::time::Duration;

/// The planner calls a model.
pub(super) const PLAN_TIMEOUT: Duration = Duration::from_mins(5);

/// Opening replays saved steps and creates issues: no model.
pub(super) const OPEN_TIMEOUT: Duration = Duration::from_mins(3);

pub(super) const STATUS_TIMEOUT: Duration = Duration::from_mins(1);

pub(super) const MAX_ASK_CHARS: usize = 4000;

/// How much of a failing run's output is shown.
pub(super) const MAX_DETAIL: usize = 600;
