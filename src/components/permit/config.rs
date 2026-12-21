use std::time::Duration;

pub(super) const TOOL: &str = "ask";
pub(super) const EVENT_ASK: &str = "permit://ask";
pub(super) const EVENT_DONE: &str = "permit://done";
/// How long a person has; after this the step is refused.
pub(super) const TIMEOUT: Duration = Duration::from_mins(10);
/// How long a person has for Claude's own question or a plan to read: below the driver's limit for a silent run.
pub(super) const READ_TIMEOUT: Duration = Duration::from_mins(25);
/// Claude Code's own tools that are a question to the person, in every mode.
pub(super) const QUESTION_TOOL: &str = "AskUserQuestion";
pub(super) const PLAN_TOOL: &str = "ExitPlanMode";
/// The variable of a run that plans: the mode the chat is in, which an accepted plan goes on in.
pub(crate) const AFTER_ENV: &str = "KUN_AFTER_PLAN";
/// The longest string of a question or a plan that goes to the app: it is read whole.
pub(super) const READ_MAX: usize = 60_000;
/// The longest string of a call that goes to the app: a file being written can be large, and the card shows only its head.
pub(super) const SHOWN_MAX: usize = 4000;
