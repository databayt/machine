use std::time::Duration;

/// kun's script, relative to its checkout.
pub const SCRIPT: &str = ".claude/scripts/dispatch/long.mjs";
/// Listing asks GitHub for every repo of this machine: give it time, but not forever.
pub const STATUS_TIMEOUT: Duration = Duration::from_secs(30);
/// Filing the issue and starting the loop.
pub const START_TIMEOUT: Duration = Duration::from_mins(1);
/// Stop writes a file; resume re-labels and starts the loop detached.
pub const VERB_TIMEOUT: Duration = Duration::from_secs(30);
/// The goal is cut here; a title is one line, this is generous.
pub const GOAL_MAX: usize = 200;
/// The longest goal typed in the chat, in characters. A longer one is refused, never cut (chat/chat-long.ts `GOAL_MAX`).
pub const TYPED_MAX: usize = 2000;
/// How many journal lines the log asks for.
pub(super) const LOG_TAIL: &str = "40";
