//! driver — runs a prompt through the agent CLI the teammate is already signed into.
//!
//! machine never proxies a model and never touches a login: it spawns the unmodified
//! `claude`, `codex`, `opencode`, `agy` or `hermes` binary on the owner's own machine and reads its JSON
//! event stream. The parsing is pure (`parse_line`) so it is tested against fixtures.

mod actions;
mod args;
mod blocked;
mod config;
mod edit;
mod keep;
mod locate;
mod models;
mod parse;
mod pipe;
mod permission;
mod parse_claude;
/// One small question to Claude beside a chat.
pub mod quick;
mod run;
mod shim;
mod types;
mod unavailable;
pub mod warm;

pub use args::{args_for, valid_effort, valid_model_id};
pub(crate) use args::validate_extras;
pub(crate) use keep::token as kept_token;
pub(crate) use pipe::{PIPE, PROMPT_FLAG};
pub(crate) use unavailable::may_be_unavailable;
pub(crate) use config::{MAX_PROMPT_BYTES, PROSE_MAX, ALLOW_BYPASS, SETTING_SOURCES, STRICT_MCP};
pub(crate) use locate::{current_path_dirs, find_binary, find_driver, find_node, own_session_markers, run_path, search_dirs, unix_tool_dirs, command_for, command_for_in};
pub use locate::detect;
pub use models::{parse_agy_models, parse_codex_models, parse_opencode_models};
pub(crate) use parse_claude::{blocks as claude_blocks, tool_result};
pub use parse::{hermes_events, parse_line, tool_line, tool_summary};
pub use run::{run, stderr_error};
pub use types::{DriverError, DriverKind, DriverModels, DriverStatus, Event, Job, ModelRow};
pub use edit::{Did, Edit, Hunk};
pub use blocked::{BlockedFix, BlockedWhy};
pub use permission::PermissionMode;
pub use unavailable::{Unavailable, classify_failure, classify_unavailable};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("driver")
        .invoke_handler(actions::handler())
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
