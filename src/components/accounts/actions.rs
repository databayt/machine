use std::path::{Path, PathBuf};

use tauri::{Runtime, ipc::{Channel, Invoke}};

use super::{
    agent,
    entity::{entity_path, read_in, set_in},
    queries::{plan_with, recipes_in, status_with},
    types::{AccountsError, EntityInput, EntityView, PlanView, RecipeRow, StatusView},
    validation::{valid_id, valid_target},
};
use crate::{pack, server::SystemRunner};

fn kun() -> Result<PathBuf, AccountsError> {
    pack::kun_dir().map_err(|_| AccountsError::NoEngine)
}

fn runner_in(kun: &Path) -> SystemRunner {
    SystemRunner { cwd: kun.to_path_buf() }
}

/// The recipe `id` and the owner `target`, both checked against the catalog and the entity.
fn checked(kun: &Path, id: &str, target: &str) -> Result<(), AccountsError> {
    if !valid_id(id) {
        return Err(AccountsError::BadId);
    }
    if !recipes_in(kun).iter().any(|r| r.id == id) {
        return Err(AccountsError::NotFound);
    }
    let brands = read_in(&entity_path())?.brands;
    if !valid_target(target, &brands) {
        return Err(AccountsError::BadTarget);
    }
    Ok(())
}

/// `accounts_status` — the ledger's accounts with their state. `probe` false skips the CLI probes (instant, no
/// `unrecorded`); the page asks that way first, then again with probes.
#[tauri::command]
async fn accounts_status(probe: Option<bool>) -> Result<StatusView, AccountsError> {
    let k = kun()?;
    status_with(&runner_in(&k), &k, probe.unwrap_or(true)).await
}

/// `accounts_recipes` — the public catalog: id, title, category, cost and who may own it.
#[tauri::command]
async fn accounts_recipes() -> Result<Vec<RecipeRow>, AccountsError> {
    let k = kun()?;
    tokio::task::spawn_blocking(move || recipes_in(&k)).await.map_err(|e| AccountsError::Run(e.to_string()))
}

/// `accounts_plan` — the checklist for one recipe and owner (`person`, `org` or `brand:<id>`), gates marked.
#[tauri::command]
async fn accounts_plan(id: String, target: String) -> Result<PlanView, AccountsError> {
    let k = kun()?;
    checked(&k, &id, &target)?;
    plan_with(&runner_in(&k), &k, &id, &target).await
}

/// `entity_get` — who the accounts belong to, as far as the first-run form covers it.
#[tauri::command(async)]
fn entity_get() -> Result<EntityView, AccountsError> {
    read_in(&entity_path())
}

/// `entity_set` — checks the form and merges it into `entity.json`; nothing else in the file changes.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn entity_set(input: EntityInput) -> Result<EntityView, AccountsError> {
    set_in(&entity_path(), &input)
}

/// `accounts_setup_with_agent` — starts the first working agent of the ladder with the account skill for one
/// recipe and owner, streaming its events. It stops at every `[YOU]` or `[OWNER]` gate. Returns the agent that ran.
#[tauri::command]
async fn accounts_setup_with_agent(
    id: String,
    target: String,
    channel: Channel<crate::driver::Event>,
) -> Result<String, AccountsError> {
    let k = kun()?;
    let known: Vec<String> = recipes_in(&k).into_iter().map(|r| r.id).collect();
    let brands = read_in(&entity_path())?.brands;
    let prompt = agent::checked_prompt(&id, &target, &known, &brands)?;
    agent::run(&prompt, channel).await
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![accounts_status, accounts_recipes, accounts_plan, entity_get, entity_set, accounts_setup_with_agent]
}
