//! settings — who the teammate is, their machine login, department and agent CLI.
//! Stored in `~/.kun/machine/settings.json` (`KUN_HOME` overrides the base for tests).

mod actions;
mod error;
mod lane_models;
mod store;
mod types;
mod validation;

pub use error::SettingsError;
pub use lane_models::{LaneEffort, LaneModel, LaneModelName, LaneModels};
pub(crate) use store::machine_dir;
pub use store::{load, load_effective, load_in, save_in};
pub use types::{
    FallbackPolicy, FrontMode, ModelPolicy, POOL_KINDS, SERVER_MINUTES, ServerSettings, Settings,
    ShareSettings,
};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("settings")
        .invoke_handler(actions::handler())
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
