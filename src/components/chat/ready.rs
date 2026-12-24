//! ready — which chat models are ready to answer, so the picker can hide the others.
//!
//! One row per known agent CLI and per web seat kun ships an adapter for. Three things feed it, all kept as a
//! target, a state and a time in `<machine dir>/ready.json` (owner-only, never a credential):
//! - a run (chat, a fallback rung, `/ask`, a bus child, a seat ask) that ends with a sign-in, usage-limit or
//!   account error sets that target's state; a successful answer sets it ready;
//! - a seat's page status (`web_status`) and its saved account file (`seats/<id>.json`);
//! - a cheap, read-only local check of the agent (`claude auth status`, `codex login status`,
//!   `hermes auth status <provider>`, `opencode models`), each limited to five seconds and made at most once
//!   in ten minutes. A check never spends a model call and its output is read, never stored.


#[path = "ready_types.rs"]
mod types;
#[path = "ready_clock.rs"]
mod clock;
#[path = "ready_store.rs"]
mod store;
#[path = "ready_watch.rs"]
mod watch;
#[path = "ready_check.rs"]
mod check;
#[path = "ready_rows.rs"]
mod rows;

pub use types::{EVENT, Ready, Reason, State, Stored};
pub use store::{agent_target, image_target, read_in, seat_target, set, set_in, set_notifier};
pub use watch::{classify_text, Watch};
pub use check::{apply_signin_in, hermes_provider, note_signed_in, parse_claude, parse_codex, parse_hermes, parse_opencode, probe};
pub use rows::{blocked, blocked_in, blocked_target_in, image_blocked, image_rows_in, note_image, rows_in, rows_now, rows_with_runner};

#[cfg(test)]
#[path = "ready_test.rs"]
mod tests;
