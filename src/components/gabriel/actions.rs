use std::fs;

use tauri::{AppHandle, Emitter, Runtime, ipc::Invoke};

use super::{
    config::{OPEN_TIMEOUT, PLAN_TIMEOUT, STATUS_TIMEOUT},
    parse::{Parsed, parse_change, parse_opened, parse_results, parse_status},
    plans::{load_plan, plans_dir, save_plan, write_atomic},
    revise::revise,
    run::{dry_plan, explain, run_script},
    runner,
    types::{GabrielError, PlanOpened, PlanPreview, PlanRun, PlanResults, PlanStatus, StepChange, StepEdit},
    validation::{change_args, clean_ask, plan_args, results_args, status_args, valid_parent, valid_plan_id, valid_repo},
};

/// `gabriel_plan` — a dry run of kun's planner: nothing is opened. The preview is saved so Accept opens
/// exactly what was shown.
#[tauri::command]
async fn gabriel_plan(ask: String, repo: Option<String>) -> Result<PlanPreview, GabrielError> {
    let ask = clean_ask(&ask)?;
    let repo = repo.map(|r| r.trim().to_owned()).filter(|r| !r.is_empty());
    if repo.as_deref().is_some_and(|r| !valid_repo(r)) {
        return Err(GabrielError::BadRepo);
    }
    let dir = plans_dir()?;
    let live = crate::front::live();
    let front = live.as_ref().map(|(api, mode)| (api, *mode));
    let Parsed { mut preview, raw } = dry_plan(front, &ask, repo.as_deref(), &dir, |args| run_script(args, PLAN_TIMEOUT)).await?;
    // The answer is for this ask and repo, whatever the script echoed back.
    preview.ask.clone_from(&ask);
    preview.repo.clone_from(&repo);
    if let Some(raw) = raw.filter(|_| preview.errors.is_empty()) {
        preview.id = tauri::async_runtime::spawn_blocking({
            let (ask, repo) = (ask.clone(), repo.clone());
            move || save_plan(&dir, &ask, repo.as_deref(), raw)
        })
        .await
        .map_err(|e| GabrielError::Spawn(e.to_string()))??;
    } else if preview.errors.is_empty() {
        preview.errors.push("the planner returned no steps to open".into());
    }
    Ok(preview)
}

/// `gabriel_revise` — changes to a previewed plan before Accept, checked by kun. Nothing is opened, and no model runs.
#[tauri::command]
async fn gabriel_revise(id: String, edits: Vec<StepEdit>) -> Result<PlanPreview, GabrielError> {
    revise(&plans_dir()?, &id, &edits, |args| run_script(args, STATUS_TIMEOUT)).await
}

/// `gabriel_open` — Accept: opens the issues for the saved preview, once.
#[tauri::command]
async fn gabriel_open(id: String) -> Result<PlanOpened, GabrielError> {
    if !valid_plan_id(&id) {
        return Err(GabrielError::BadId);
    }
    let dir = plans_dir()?;
    let saved = {
        let (dir, id) = (dir.clone(), id.clone());
        tauri::async_runtime::spawn_blocking(move || load_plan(&dir, &id)).await.map_err(|e| GabrielError::Spawn(e.to_string()))??
    };
    let steps_file = dir.join(format!("{id}.steps.json"));
    let bytes = serde_json::to_vec(&saved.raw).map_err(|e| GabrielError::Parse(e.to_string()))?;
    write_atomic(&steps_file, &bytes)?;
    let run = run_script(plan_args(&saved.ask, saved.repo.as_deref(), false, Some(&steps_file)), OPEN_TIMEOUT).await;
    let _ = fs::remove_file(&steps_file);
    let (stdout, stderr, ok) = run?;
    let opened = explain(parse_opened(&stdout), &stdout, &stderr, ok)?;
    // Opened: the preview cannot be accepted a second time.
    let _ = fs::remove_file(dir.join(format!("{id}.json")));
    Ok(opened)
}

fn parent_of(raw: &str) -> Result<String, GabrielError> {
    let parent = raw.trim();
    if valid_parent(parent) { Ok(parent.to_owned()) } else { Err(GabrielError::BadParent) }
}

/// `gabriel_status` — how far a plan's child issues have got.
#[tauri::command]
async fn gabriel_status(parent: String) -> Result<PlanStatus, GabrielError> {
    let parent = parent_of(&parent)?;
    let (stdout, stderr, ok) = run_script(status_args(&parent), STATUS_TIMEOUT).await?;
    explain(parse_status(&stdout), &stdout, &stderr, ok)
}

/// `gabriel_results` — each step's answer, for one joined answer in the chat. Reads only.
#[tauri::command]
async fn gabriel_results(parent: String) -> Result<PlanResults, GabrielError> {
    let parent = parent_of(&parent)?;
    let (stdout, stderr, ok) = run_script(results_args(&parent), STATUS_TIMEOUT).await?;
    explain(parse_results(&stdout), &stdout, &stderr, ok)
}

/// `gabriel_run` — runs an opened plan's steps, or one step for each press (`once`), and tells the page every change. A plan that is already
/// running goes on as it is.
#[tauri::command]
async fn gabriel_run<R: Runtime>(app: AppHandle<R>, parent: String, once: bool) -> Result<PlanRun, GabrielError> {
    let parent = parent_of(&parent)?;
    // A step commits: a profile that only reads code never starts one.
    let now = crate::profile::current().map_err(|e| GabrielError::Failed(e.to_string()))?;
    if now.profile.access.code == crate::profile::CodeAccess::Read {
        return Err(GabrielError::ReadOnly);
    }
    Ok(runner::start(&parent, once, move |run| drop(app.emit("gabriel://run", run))))
}

/// `gabriel_stop` — ends the step that is running; the ones already done stay done.
#[tauri::command]
async fn gabriel_stop(parent: String) -> Result<Option<PlanRun>, GabrielError> {
    Ok(runner::stop(&parent_of(&parent)?).await)
}

/// `gabriel_run_state` — where a plan's run stands; nothing when this app has not run it.
#[tauri::command]
async fn gabriel_run_state(parent: String) -> Result<Option<PlanRun>, GabrielError> {
    Ok(runner::state_of(&parent_of(&parent)?))
}

/// `gabriel_change` — a change to a step that has not started, written into its issue, which its run reads.
#[tauri::command]
async fn gabriel_change(parent: String, n: u32, text: String) -> Result<StepChange, GabrielError> {
    let (parent, text) = (parent_of(&parent)?, clean_ask(&text)?);
    let (stdout, stderr, ok) = run_script(change_args(&parent, n, &text), STATUS_TIMEOUT).await?;
    explain(parse_change(&stdout), &stdout, &stderr, ok)
}

/// `gabriel_runs` — every plan this app has run since it opened.
#[tauri::command]
fn gabriel_runs() -> Vec<PlanRun> {
    runner::all()
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![gabriel_plan, gabriel_revise, gabriel_open, gabriel_status, gabriel_run, gabriel_stop, gabriel_run_state, gabriel_runs, gabriel_change, gabriel_results]
}
