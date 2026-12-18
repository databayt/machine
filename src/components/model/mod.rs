//! model — which model runs the Claude Code CLI.
//!
//! Claude on the person's own sign-in is the default. Three opt-in free routes point the same CLI
//! at a local Anthropic-compatible proxy: NVIDIA and `OpenRouter` through Free Claude Code (`fcc-server`,
//! :8082, configured by `~/.fcc/.env`), and `OmniRoute` (:20128), the token pool: kun's launchd
//! service with its own model classes (`code`, `fast`, ...), each an ordered chain of free
//! models. The app starts a proxy when nothing answers, adopts one that does, and stops only one it
//! started when it quits (see [`supervise`]); kun's `OmniRoute` service is never ours to stop.
//! Providers (which keys feed the pool) are in [`providers`], the ledger they read in [`pool`].
//!
//! Keys live in the OS credential store; the UI only learns "set / not set". A chosen route that is
//! not ready fails the run with one line naming the missing step; it never falls back to Claude.

pub mod ladder;
pub mod pool;
pub mod providers;
pub mod supervise;
mod actions;
mod config;
mod env;
mod fallback;
mod ladder_probe;
mod prepare;
mod providers_run;
mod proxy;
mod queries;
pub mod reset;
mod types;

pub use actions::save_provider_key;
pub use config::{FALLBACK_ORDER, FCC_PORT, OMNIROUTE_PORT};
pub use env::{apply_fcc_env, edit_env, merge_env, route_env};
pub use fallback::{fallback_clear, fallback_get, fallback_set, fallback_until, pool_usable, ready_fallbacks};
pub use prepare::prepare;
pub use queries::{apply, view};
pub use types::{Brain, BrainError, BrainView, Proxy, RouteStatus};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use supervise::SUPERVISOR;

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("model")
        .invoke_handler(actions::handler())
        .on_event(|_app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                SUPERVISOR.stop_all();
            }
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
