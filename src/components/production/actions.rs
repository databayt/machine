use std::{collections::BTreeMap, path::Path, sync::PoisonError};

use serde_json::Value;
use tauri::{Runtime, ipc::Invoke};

use super::{
    assets::{BRANDS, brand_in, exist_in, thumb_of},
    brand::{Brand, parse_brand},
    config::{GATES_SCRIPT, GATES_TIMEOUT, LIST_TIMEOUT, READY_TIMEOUT, LOCK_TIMEOUT, NETWORK_TIMEOUT, STATUS_TIMEOUT},
    films::{projects_root, status_in},
    list::{FilmSummary, parse_list},
    network::{NETWORK_SCRIPT, TOOLS_SCRIPT, ToolReady, check_graph, parse_tools},
    plan::{check_plan, check_spec, lock_args, now_ms, plan_path, spec_path, write_video_file},
    produce::{json_of, list_args, run_kun_script, run_produce, run_produce_with, status_args},
    queue::{QueueRow, queue_rows},
    ready::{ReadyRow, parse_readiness},
    types::ProductionError,
};
use crate::pack;

/// `production_lock` — records a stage spec (or every stage) in the film's ledger; no model.
#[tauri::command]
async fn production_lock(
    id: String,
    stage: Option<String>,
    all: bool,
    set: Option<BTreeMap<String, String>>,
    spec: Option<String>,
) -> Result<Value, ProductionError> {
    let login = crate::settings::load().map(|s| s.login).unwrap_or_default();
    let set = set.unwrap_or_default();
    // Validate everything before anything is written.
    lock_args(&id, stage.as_deref(), all, &set, None, &login)?;
    let spec_file = match (&spec, stage.as_deref()) {
        (Some(text), Some(st)) => {
            let v = check_spec(text, st)?;
            let pretty = serde_json::to_string_pretty(&v).map_err(|e| ProductionError::Bad(e.to_string()))?;
            Some(write_video_file("specs", |d| spec_path(d, &id, st, now_ms()), &pretty)?)
        }
        (Some(_), None) => return Err(ProductionError::Bad("a spec goes with one stage, not with all".to_owned())),
        _ => None,
    };
    let args = lock_args(&id, stage.as_deref(), all, &set, spec_file.as_deref(), &login)?;
    let out = run_produce_with(args, LOCK_TIMEOUT, true).await?;
    json_of(&out).filter(Value::is_object).ok_or_else(|| ProductionError::Run("produce printed something that is not JSON".to_owned()))
}

/// `production_save_plan` — an accepted plan (JSON text) to `<machine dir>/video/plans/<ms>.json`; returns the path.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn production_save_plan(plan: String) -> Result<String, ProductionError> {
    let v = check_plan(&plan)?;
    let pretty = serde_json::to_string_pretty(&v).map_err(|e| ProductionError::Bad(e.to_string()))?;
    let path = write_video_file("plans", |d| plan_path(d, now_ms()), &pretty)?;
    Ok(path.display().to_string())
}

/// `production_list` — the films of a repo, newest first.
#[tauri::command]
async fn production_list(repo: Option<String>) -> Result<Vec<FilmSummary>, ProductionError> {
    let args = list_args(repo.as_deref().unwrap_or_default())?;
    let out = run_produce(args, LIST_TIMEOUT).await?;
    json_of(&out).filter(Value::is_array).map(|raw| parse_list(&raw)).ok_or_else(|| ProductionError::Run("produce printed something that is not a list".to_owned()))
}

/// `production_status` — `{ status, shotList, assetManifest }`, each null when missing.
#[tauri::command]
async fn production_status(id: String) -> Result<Value, ProductionError> {
    let args = status_args(&id)?;
    let out = run_produce(args, STATUS_TIMEOUT).await?;
    let home = dirs::home_dir().ok_or_else(|| ProductionError::Run("could not find the home folder".to_owned()))?;
    let value = status_in(&out, &id, &home, &projects_root(&home));
    if value["status"].is_null() {
        return Err(ProductionError::Run("produce printed something that is not a status".to_owned()));
    }
    Ok(value)
}

/// `production_brand` — read once per identity, then served from memory; nothing when the kit has no identity.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn production_brand(identity: String) -> Result<Option<Brand>, ProductionError> {
    if let Some(v) = BRANDS.lock().unwrap_or_else(PoisonError::into_inner).get(&identity) {
        return Ok(parse_brand(v));
    }
    let kun = pack::kun_dir().map_err(|e| ProductionError::Run(e.to_string()))?;
    let home = dirs::home_dir().ok_or_else(|| ProductionError::Run("could not find the home folder".to_owned()))?;
    let v = brand_in(&kun, &home, &identity)?;
    BRANDS.lock().unwrap_or_else(PoisonError::into_inner).insert(identity, v.clone());
    Ok(parse_brand(&v))
}

/// `production_thumb` — a scene's image as a data URL, or null (not an image, too big, outside home).
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn production_thumb(path: String) -> Option<String> {
    let home = dirs::home_dir()?;
    thumb_of(Path::new(&path), &home)
}

/// `production_exist` — whether each asset path is on disk.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn production_exist(paths: Vec<String>) -> Vec<bool> {
    dirs::home_dir().map_or_else(|| vec![false; paths.len()], |h| exist_in(&paths, &h))
}

/// `production_network` — the whole video line as one graph (`video-network.mjs --json`), checked for its shape.
#[tauri::command]
async fn production_network() -> Result<Value, ProductionError> {
    let out = run_kun_script(NETWORK_SCRIPT, vec!["--json".to_owned()], NETWORK_TIMEOUT).await?;
    json_of(&out)
        .filter(|v| check_graph(v).is_some())
        .ok_or_else(|| ProductionError::Run("the video network printed something that is not a graph".to_owned()))
}

/// `production_tools` — which paid tools are set up here (`video-tools.mjs list --json`); free tools are not listed.
#[tauri::command]
async fn production_tools() -> Result<Vec<ToolReady>, ProductionError> {
    let out = run_kun_script(TOOLS_SCRIPT, vec!["list".to_owned(), "--json".to_owned()], NETWORK_TIMEOUT).await?;
    json_of(&out)
        .filter(Value::is_array)
        .map(|raw| parse_tools(&raw))
        .ok_or_else(|| ProductionError::Run("the video tools printed something that is not a list".to_owned()))
}

/// `production_queue` — what waits on a person (the gates, oldest first), then the films whose next stage is open, for a repo.
/// An older kun has no `video-jobs.mjs`: the gates are then left out and the films alone make the queue.
#[tauri::command]
async fn production_queue(repo: Option<String>) -> Result<Vec<QueueRow>, ProductionError> {
    let repo = repo.unwrap_or_default();
    let args = list_args(&repo)?;
    let films = run_produce(args, LIST_TIMEOUT).await.and_then(|out| {
        json_of(&out).filter(Value::is_array).map(|raw| parse_list(&raw)).ok_or_else(|| ProductionError::Run("produce printed something that is not a list".to_owned()))
    });
    let gates = run_kun_script(GATES_SCRIPT, vec!["gates".to_owned(), "--json".to_owned()], GATES_TIMEOUT).await.ok().and_then(|out| json_of(&out));
    let films = match films {
        Ok(f) => f,
        Err(e) if gates.is_none() => return Err(e),
        Err(_) => Vec::new(),
    };
    let login = crate::settings::load().map(|s| s.login).unwrap_or_default();
    let kun = pack::kun_dir().ok().map(|d| d.display().to_string());
    Ok(queue_rows(gates.as_ref(), &films, &repo, &login, kun.as_deref()))
}

/// `production_ready` — the machine's readiness for the line (`produce readiness --json`), failures first. A kun without it answers an error.
#[tauri::command]
async fn production_ready() -> Result<Vec<ReadyRow>, ProductionError> {
    let out = run_produce_with(vec!["readiness".to_owned(), "--json".to_owned()], READY_TIMEOUT, true).await?;
    let rows = json_of(&out).map(|raw| parse_readiness(&raw)).unwrap_or_default();
    if rows.is_empty() {
        return Err(ProductionError::Run("produce has no readiness".to_owned()));
    }
    Ok(rows)
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
        production_list,
        production_status,
        production_brand,
        production_thumb,
        production_exist,
        production_lock,
        production_save_plan,
        production_network,
        production_tools,
        production_queue,
        production_ready,
    ]
}
