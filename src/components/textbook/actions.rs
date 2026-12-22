use std::time::Duration;

use serde_json::Value;
use tauri::{Runtime, ipc::Invoke};

use super::validation::{act_args, material_args};
use crate::production::{ProductionError, json_of, run_kun_script};

/// kun's script, relative to `<kun>/.claude/scripts`.
const SCRIPT: &str = "textbook.mjs";
/// It reads every book's files (about 3 s); the first run after a restart is slower.
const TIMEOUT: Duration = Duration::from_secs(45);

/// `textbook_list` — every book's stages, what waits for a person and the loop's state (`textbook.mjs list --json`).
#[tauri::command]
async fn textbook_list() -> Result<Value, ProductionError> {
    let out = run_kun_script(SCRIPT, vec!["list".to_owned(), "--json".to_owned()], TIMEOUT).await?;
    json_of(&out)
        .filter(|v| v.get("books").is_some_and(Value::is_array))
        .ok_or_else(|| ProductionError::Run("the textbook script printed something that is not a list".to_owned()))
}

/// `textbook_act` — run, first, later, decide (on a book), pause or resume (the nightly loop).
#[tauri::command]
async fn textbook_act(action: String, id: Option<String>, verdict: Option<String>) -> Result<(), ProductionError> {
    let args = act_args(&action, id.as_deref(), verdict.as_deref())?;
    run_kun_script(SCRIPT, args, TIMEOUT).await.map(|_| ())
}

/// `textbook_materials` — the free links found for a book's lessons that wait for a person, by chapter.
#[tauri::command]
async fn textbook_materials(id: String) -> Result<Value, ProductionError> {
    let out = run_kun_script(SCRIPT, material_args(&id, None)?, TIMEOUT).await?;
    json_of(&out).ok_or_else(|| ProductionError::Run("the textbook script printed something that is not a list".to_owned()))
}

/// `textbook_approve` — one chapter's links go live, without the ones in `drop`.
#[tauri::command]
async fn textbook_approve(id: String, chapter: String, drop: Vec<String>) -> Result<(), ProductionError> {
    let args = material_args(&id, Some((&chapter, &drop)))?;
    run_kun_script(SCRIPT, args, TIMEOUT).await.map(|_| ())
}

pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![textbook_list, textbook_act, textbook_materials, textbook_approve]
}
