//! gate — the main gate: every message goes through one silent pipeline before it reaches a lead agent.
//!
//! The pipeline itself is pure TypeScript (`pure.ts`). This side owns what must live on the Mac:
//! the vocabulary file (`~/.kun/gate-vocab.json`, cached by modification time), the department packs the
//! gate scores (the pack loader plus the `items` and `repos` the page needs), the append-only ledger
//! of prompts (`~/.kun/machine/prompts.jsonl`), the 1-3-gram pool behind ghost text, and a background
//! loop that uploads the ledger to kun, redacted. Nothing unredacted leaves the computer.

pub mod enhance;
pub mod facts;
pub mod formula;
pub mod lanes;
pub mod ledger;
pub mod line;
pub(crate) mod moves;
pub mod notes;
pub mod pool;
pub mod prepare;
pub mod prepare_live;
pub mod prepare_types;
pub mod reader;
pub mod redact;
pub mod refs;
pub mod settle;
pub mod signals;
pub mod standard;
pub mod sync;
pub mod vocab;

mod actions;
mod config;
mod entries;
mod queries;
mod recent;
mod state;
mod store;
mod types;

pub(crate) use notes::words_in;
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

#[cfg(test)]
pub(crate) mod testkit;
#[cfg(test)]
#[path = "enhance_test.rs"]
mod enhance_tests;
#[cfg(test)]
#[path = "line_test.rs"]
mod line_tests;
#[cfg(test)]
#[path = "prepare_test.rs"]
mod prepare_tests;
#[cfg(test)]
#[path = "one_request_eval_test.rs"]
mod one_request_eval_tests;
#[cfg(test)]
#[path = "one_request_test.rs"]
mod one_request_tests;
#[cfg(test)]
#[path = "refs_test.rs"]
mod refs_tests;
#[cfg(test)]
#[path = "settle_test.rs"]
mod settle_tests;
