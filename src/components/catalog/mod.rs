//! catalog — browse, install and uninstall kun's skills, agents, rules, hooks and department packs,
//! see what is really under `~/.claude` (`tree`), and turn skills, agents and rules off and on
//! without deleting them (`disable`, `enable`).
//!
//! The registry (`public/r/kun/index.json`, built by `pnpm kun:registry`) lists items and the
//! sha256 of every file. Install never takes content from the webview: it copies from the local
//! kun checkout, verifies each file against the registry hash, and writes atomically into
//! `~/.claude`. What was installed is recorded in `~/.kun/machine/installed.json` so uninstall
//! removes exactly those files and nothing the teammate made themselves.
//!
//! A unit switched off is moved to `<kun_home>/machine/disabled/` (same relative path) and noted in
//! `<kun_home>/machine/disabled.json`, which kun's `setup.sh` reads too: it must not reinstall what
//! a person disabled or removed on purpose.

mod actions;
mod install;
mod queries;
mod scan;
mod storage;
mod toggle;
mod types;
mod validation;

pub use install::{install_item, install_item_scoped, uninstall_item, uninstall_item_scoped};
pub use queries::{allowed_ids, list_items, list_items_scoped};
pub use scan::{tree_entries, tree_entries_scoped};
pub use toggle::{disable_item, disable_item_scoped, enable_item, enable_item_scoped};
pub use types::{CatalogError, CatalogFile, CatalogItem, Entry, EntryState, Env, ItemStatus, Owner};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("catalog").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
