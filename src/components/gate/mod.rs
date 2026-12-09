//! gate — the main gate: every message goes through one silent pipeline before it reaches a lead agent.
//!
//! The pipeline itself is pure TypeScript (`pure.ts`). This side owns what must live on the Mac:
//! the vocabulary file (`~/.kun/gate-vocab.json`, cached by modification time), the department packs the
//! gate scores (the pack loader plus the `items` and `repos` the page needs), the append-only ledger
//! of prompts (`~/.kun/machine/prompts.jsonl`), the 1-3-gram pool behind ghost text, and a background
//! loop that uploads the ledger to kun, redacted. Nothing unredacted leaves the computer.

pub mod ledger;
pub mod pool;
pub mod redact;
pub mod sync;
pub mod vocab;

mod actions;
mod config;
mod entries;
mod queries;
mod state;
mod store;
mod types;

pub use queries::{categories_in, formulas_of, pack_in};
pub use types::{GateError, GateFormula, GatePack, GateSub, Triggers};

use state::background;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("gate")
        .invoke_handler(actions::handler())
        .setup(|_app, _api| {
            tauri::async_runtime::spawn(background());
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
