//! The built-in tool set: what the agent can do on this computer. One file per tool, `mod.rs` builds the registry.
//!
//! Paths in a tool's input are relative to the run's folder (or start with `~`). Every tool answers with an
//! `is_error` result instead of panicking, and the ones that only look (`read`, `list`, `glob`, `grep`,
//! `web_fetch`, `bash_output`) say so through `read_only`, so the loop may run them side by side.

pub mod args;
pub mod ask;
pub mod bash;
pub mod edit;
pub mod fsutil;
pub mod glob;
pub mod grep;
pub mod list;
pub mod proc;
pub mod read;
pub mod shell;
pub mod ssrf;
pub mod state;
pub mod task;
pub mod todo;
pub mod web;
pub mod write;

use std::sync::Arc;

use super::{run::Gate, tool::Registry, wire::Wire};

pub use task::TaskEnv;

/// Every tool except `task`: what a sub-agent may use, and the base of [`registry`].
#[must_use]
pub fn base_registry() -> Registry {
    let mut r = Registry::new();
    r.add(Arc::new(read::Read));
    r.add(Arc::new(list::List));
    r.add(Arc::new(write::Write));
    r.add(Arc::new(edit::Edit));
    r.add(Arc::new(glob::Glob));
    r.add(Arc::new(grep::Grep));
    r.add(Arc::new(bash::Bash));
    r.add(Arc::new(shell::BashOutput));
    r.add(Arc::new(shell::KillShell));
    r.add(Arc::new(web::WebFetch));
    r.add(Arc::new(todo::TodoWrite));
    r.add(Arc::new(ask::Ask));
    r
}

/// The full set. With a [`TaskEnv`] it also holds `task`, whose sub-agents get everything else.
#[must_use]
pub fn registry(task_env: Option<TaskEnv>) -> Registry {
    let mut r = base_registry();
    if let Some(env) = task_env {
        r.add(Arc::new(task::Task::new(env, base_registry())));
    }
    r
}

/// Builds a [`TaskEnv`] from the pieces a run already has.
#[must_use]
pub fn task_env(wire: Arc<dyn Wire>, gate: Arc<dyn Gate>, model: String, window: u64, max_tokens: u32) -> TaskEnv {
    TaskEnv { wire, gate, model, window, max_tokens }
}

#[cfg(test)]
#[path = "fs_test.rs"]
mod fs_tests;
#[cfg(test)]
#[path = "search_test.rs"]
mod search_tests;
#[cfg(test)]
#[path = "bash_test.rs"]
mod bash_tests;
#[cfg(test)]
#[path = "web_test.rs"]
mod web_tests;
#[cfg(test)]
#[path = "misc_test.rs"]
mod misc_tests;
