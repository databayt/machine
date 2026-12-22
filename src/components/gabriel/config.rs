use std::time::Duration;

/// The planner calls a model.
pub(super) const PLAN_TIMEOUT: Duration = Duration::from_mins(5);

/// Opening replays saved steps and creates issues: no model.
pub(super) const OPEN_TIMEOUT: Duration = Duration::from_mins(3);

pub(super) const STATUS_TIMEOUT: Duration = Duration::from_mins(1);

/// One step: an agent's run (half an hour at most in kun) and the wait for CI on its commit.
pub(super) const STEP_TIMEOUT: Duration = Duration::from_mins(75);

/// A plan has eight steps at most; a loop that goes past this is going round.
pub(super) const MAX_STEPS_RUN: usize = 12;

/// Steps that may run at once (kun's `MAX_RUNNING`).
pub(super) const SIDE_BY_SIDE: usize = 2;

pub(super) const MAX_ASK_CHARS: usize = 4000;

/// How much of a failing run's output is shown.
pub(super) const MAX_DETAIL: usize = 600;
