use std::collections::BTreeMap;

use serde_json::Value;
use tauri::{AppHandle, Runtime, ipc::{Channel, Invoke}};

use crate::repos::SyncEvent;

use super::{
    folder::workdir,
    formulas::formulas_in,
    health,
    meta::{departments_in, info_in, meta_in},
    paths::kun_dir,
    station,
    types::{FormulaMeta, PackError, PackInfo},
    watch,
    workspace::workspace,
};

/// `departments` — which department packs exist.
#[tauri::command(async)]
fn departments() -> Result<Vec<String>, PackError> {
    Ok(departments_in(&kun_dir()?))
}

/// `info` — one department's title, fallback quick actions, formula and routes.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn info(department: String) -> Result<PackInfo, PackError> {
    info_in(&kun_dir()?, &department)
}

/// `board` — the station's departure board: at most three options, never an error.
#[tauri::command]
async fn board(
    department: String,
    repo: Option<String>,
    health_level: Option<String>,
    focus: Option<station::StationFocus>,
    all: Option<bool>,
) -> station::Board {
    station::board(
        &department,
        repo.as_deref(),
        health_level.as_deref(),
        &focus.unwrap_or_default(),
        all.unwrap_or(false),
    )
    .await
}

/// `run_quick` — runs the `exec` of one quick action of the department's pack (only the id comes
/// from the webview; the script and its arguments are the pack's, checked like the station's).
#[tauri::command]
async fn run_quick(department: String, repo: Option<String>, id: String) -> Result<station::QuickRun, PackError> {
    station::run_quick(&department, repo.as_deref(), &id).await
}

/// `fill` — one formula filled by the station's script, nothing sent anywhere.
#[tauri::command]
async fn fill(
    department: String,
    id: String,
    repo: Option<String>,
    set: Option<BTreeMap<String, String>>,
    focus: Option<station::StationFocus>,
) -> Result<station::Filled, PackError> {
    station::fill(&department, &id, repo.as_deref(), &set.unwrap_or_default(), &focus.unwrap_or_default()).await
}

/// `questions` — the slots a formula still asks, read by the script (no model, nothing sent).
#[tauri::command]
async fn questions(
    department: String,
    id: String,
    repo: Option<String>,
    set: Option<BTreeMap<String, String>>,
) -> Result<station::Questions, PackError> {
    station::questions(&department, &id, repo.as_deref(), &set.unwrap_or_default()).await
}

/// `match_text` — the station's switch: typed text to a formula id, or none.
#[tauri::command]
async fn match_text(
    department: String,
    text: String,
    repo: Option<String>,
    focus: Option<station::StationFocus>,
) -> station::Match {
    station::match_text(&department, &text, repo.as_deref(), &focus.unwrap_or_default()).await
}

/// `station_settings` — the Video settings menu as data, read by the script (no model).
#[tauri::command]
async fn station_settings(department: String, repo: Option<String>, project: Option<String>) -> Result<Value, PackError> {
    station::settings(&department, repo.as_deref(), project.as_deref()).await
}

/// `station_compose` — a request composed from tab choices, read by the script (no model).
#[tauri::command]
async fn station_compose(
    department: String,
    repo: Option<String>,
    project: Option<String>,
    sub: Option<String>,
    set: Option<BTreeMap<String, String>>,
) -> Result<Value, PackError> {
    station::compose(&department, repo.as_deref(), project.as_deref(), sub.as_deref(), &set.unwrap_or_default()).await
}

/// `station_stage` — one production stage of a film, read by the script (no model).
#[tauri::command]
async fn station_stage(department: String, project: String, stage: String) -> Result<Value, PackError> {
    station::stage(&department, &project, &stage).await
}

/// `station_plan` — the plan of one formula, read by the script (no model).
#[tauri::command]
async fn station_plan(department: String, id: String, repo: Option<String>) -> Result<Value, PackError> {
    station::plan(&department, &id, repo.as_deref()).await
}

/// `formulas` — the department's formulas for the slash menu; read-only.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn formulas(department: String) -> Result<Vec<FormulaMeta>, PackError> {
    formulas_in(&kun_dir()?, &department)
}

/// `station_log` — appends a tap, a dismissal or an impression to `~/.kun/machine/station-log.jsonl`.
/// `ids` (the options on screen, in slot order) belongs to `shown`; `pos` (the picked slot) to `pick`.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn station_log(
    department: String,
    repo: Option<String>,
    id: String,
    event: station::LogEvent,
    ids: Option<Vec<String>>,
    pos: Option<u32>,
) -> Result<(), PackError> {
    let ids = ids.unwrap_or_default();
    station::log_event_at(&department, repo.as_deref(), &id, event, &station::Slots { ids: &ids, pos })
}

/// `health` — runs the department's declared check and returns the light.
#[tauri::command]
async fn health(department: String) -> Result<health::Health, PackError> {
    run_health(&department, false).await
}

/// `health_watch` — `on` leases one department's `health` check: it runs every ten minutes and
/// `pack-health/<department>://live` (the name escaped, see `ttl::live::key`) carries the light when it changed. The fix never runs here.
#[tauri::command]
async fn health_watch<R: Runtime>(app: AppHandle<R>, on: bool, department: String) {
    let asked = department.clone();
    watch::set(&app, on, &asked, move || {
        let department = department.clone();
        async move { health(department).await.ok().and_then(|h| serde_json::to_value(h).ok()) }
    });
}

/// `health_fix` — runs the department's declared fix, then the check again.
#[tauri::command]
async fn health_fix(department: String) -> Result<health::Health, PackError> {
    run_health(&department, true).await
}

async fn run_health(department: &str, fix: bool) -> Result<health::Health, PackError> {
    let kun = kun_dir()?;
    let home = dirs::home_dir().ok_or(PackError::NoHome)?;
    let meta = meta_in(&kun, department)?;
    Ok(health::evaluate(meta.health.as_ref(), &home, &kun, fix).await)
}

/// `prepare` — builds the working folder and returns its path. A signed-in profile gets its
/// workspace, anyone else the department folder.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn prepare(department: String) -> Result<String, PackError> {
    let resolved = crate::profile::current().map_err(|e| PackError::Profile(e.to_string()))?;
    if resolved.explicit {
        return workspace(&resolved.profile).map(|w| w.dir.display().to_string());
    }
    workdir(&department).map(|p| p.display().to_string())
}

/// `sync_repos` — clones the profile's repos into `~/Kun/repos/` or fast-forwards them,
/// streaming one event per step. Never pushes.
#[tauri::command]
async fn sync_repos(channel: Channel<SyncEvent>) -> Result<(), PackError> {
    let resolved = crate::profile::current().map_err(|e| PackError::Profile(e.to_string()))?;
    let root = crate::repos::repos_root().map_err(|e| PackError::Profile(e.to_string()))?;
    crate::repos::sync_all(
        &root,
        &resolved.profile.repos,
        crate::repos::GITHUB_BASE,
        |e| {
            let _ = channel.send(e);
        },
    )
    .await
    .map_err(|e| match e {
        crate::repos::RepoError::BadName(n) => PackError::BadRepo(n),
        other => PackError::Profile(other.to_string()),
    })
}

/// `data_open` — whether kun's data policy opens the private departments to every agent (`policy.rs`).
#[tauri::command(async)]
fn data_open() -> bool {
    super::policy::data_open_now()
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
        departments,
        info,
        prepare,
        sync_repos,
        health,
        health_watch,
        health_fix,
        board,
        run_quick,
        fill,
        questions,
        match_text,
        data_open,
        station_settings,
        station_compose,
        station_stage,
        station_plan,
        formulas,
        station_log
    ]
}
