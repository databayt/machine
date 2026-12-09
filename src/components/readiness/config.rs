use std::time::Duration;

/// The kun login readiness requests go to.
pub(super) const OWNER: &str = "abdout";

/// What the agent may and may not do, after the step ids (and, for a repair, after the untrusted log).
pub(super) const GUARDRAILS: &str = "Rules: work on one step at a time; run only the catalog's own fix commands for \
    that step, plus read-only diagnosis; no sudo; never delete anything outside ~/kun and ~/.kun; if a step \
    needs a person (a login, a code, a payment), stop and say so.";

/// How long a person's action waits for a pre-empted doctor to stop.
pub(super) const PREEMPT_WAIT: Duration = Duration::from_secs(20);

/// The longest a provision run may take.
pub(super) const RUN_LIMIT: Duration = Duration::from_mins(30);
