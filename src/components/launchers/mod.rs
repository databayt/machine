//! launchers — the agent launchers (`c` Claude, `a` Antigravity, `o` opencode, `h` Hermes) in the
//! shell, set from Machine.
//!
//! kun owns the list (`<kun>/.claude/machine/launchers.json`) and the block markers; this feature
//! reads the list, says which launchers are installed and which are in the managed block, and
//! rewrites the block in `~/.zshrc` and `~/.bashrc` (Mac, Linux) or the `PowerShell` `$PROFILE`
//! (Windows) with the same logic as kun's `lib/agents.sh`. Lines outside the markers are kept, the
//! first change to a file leaves a `.kun-backup` beside it, and a new terminal picks it up.
//!
//! Commands: `launchers_status`, `launchers_apply`.

mod actions;
mod apply;
mod block;
mod catalog;
mod status;
mod types;

pub(crate) use catalog::{LauncherSpec, lanes_ready, launcher_specs};
pub use types::{LauncherError, LauncherRow, LaunchersView};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("launchers")
        .invoke_handler(actions::handler())
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
