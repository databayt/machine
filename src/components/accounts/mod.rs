//! accounts — the accounts of this entity (an organisation, its people and brands): what is set up, what is not,
//! and the plan to set one up. kun owns the recipes, the ledger and the plan (`<kun>/.claude/skills/account/scripts/account.mjs`,
//! `<kun>/.claude/accounts/services/*.json`); this side asks the script, reads the catalog, and hands a setup to the
//! ladder's agent with the account skill.
//!
//! Safety, in one place:
//! - No shell: argv only, `node` found on the GUI-safe search dirs (`crate::server::SystemRunner`).
//! - The page names a recipe id and an owner and nothing else; Rust checks the id against the catalog and the owner
//!   against `person`, `org` or a brand of the entity before a script or an agent sees either.
//! - No secret crosses to the page: key pointers are counted, values stay in the keychain (`profile::OsStore`), and the
//!   agent is told never to print one. `entity.json` holds names, a domain, a handle and an address, never a key.
//! - The agent shares the readiness run lock: it works in the kun folder, so it never overlaps a provision run.
//!
//! Commands: `accounts_status`, `accounts_recipes`, `accounts_plan`, `entity_get`, `entity_set`,
//! `accounts_setup_with_agent`.

mod actions;
mod agent;
mod config;
mod entity;
mod queries;
mod types;
mod validation;

pub use agent::{checked_prompt, setup_prompt};
pub use entity::{entity_path, read_in, set_in, view_of};
pub use queries::{parse_plan, parse_recipe_text, parse_status, plan_with, recipes_in, status_with};
pub use types::{AccountRow, AccountsError, BrandRef, EntityInput, EntityView, PlanItem, PlanSection, PlanView, RecipeRow, StatusView};
pub use validation::{check_input, looks_secret, valid_id, valid_target};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("accounts").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
