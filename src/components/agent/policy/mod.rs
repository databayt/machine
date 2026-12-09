//! policy — what the agent may do and what it is told: permission modes and rules, command hooks, the gate that
//! joins them, and the system prompt with its memory files and skills.
//!
//! ```text
//! settings.json ×3 ─▶ settings.rs ─┬▶ permissions.rs (modes, rules; command.rs splits shell lines)
//!                                  └▶ hooks.rs (PreToolUse, PostToolUse, UserPromptSubmit, SessionStart, Stop)
//! gate.rs: hooks + permissions + approver.rs ─▶ run.rs `Gate`        context.rs + skills.rs: the prompt
//! ```

pub mod approver;
pub mod command;
pub mod context;
pub mod gate;
pub mod hooks;
pub mod permissions;
pub mod settings;
pub mod skills;

pub use approver::{Approver, Headless};
pub use gate::PolicyGate;
pub use hooks::{HookCtx, Hooks};
pub use permissions::{Decision, Mode, Permissions, Rule, Rules};
pub use settings::Settings;

#[cfg(test)]
#[path = "permissions_test.rs"]
mod permissions_tests;
#[cfg(test)]
#[path = "hooks_test.rs"]
mod hooks_tests;
#[cfg(test)]
#[path = "context_test.rs"]
mod context_tests;
