use std::time::Duration;

use serde_json::Value;
use tauri::{Runtime, ipc::Invoke};

use super::{queries::board, types::Board, validation::act_args};
use crate::production::{ProductionError, json_of, run_kun_script};

/// kun's script, relative to `<kun>/.claude/scripts`.
const SCRIPT: &str = "mkan.mjs";
/// Each part has 18 s inside the script, and they run together.
const LIST_TIMEOUT: Duration = Duration::from_secs(45);
/// Photos start detached; a job's run waits for `jobs.mjs`.
const ACT_TIMEOUT: Duration = Duration::from_secs(120);

/// `homes_list` — photos, today's posts and the Mkan jobs (`mkan.mjs list --json`).
#[tauri::command]
async fn homes_list() -> Result<Board, ProductionError> {
    let out = run_kun_script(
        SCRIPT,
        vec!["list".to_owned(), "--json".to_owned()],
        LIST_TIMEOUT,
    )
    .await?;
    json_of(&out).and_then(|v| board(&v)).ok_or_else(|| {
        ProductionError::Run("the Mkan script printed something that is not a list".to_owned())
    })
}

/// `homes_act` — make, batch, undo, post, run, pause or resume; kun's refusal is the error.
#[tauri::command]
async fn homes_act(verb: String, target: Option<String>) -> Result<(), ProductionError> {
    let args = act_args(&verb, target.as_deref())?;
    let out = run_kun_script(SCRIPT, args, ACT_TIMEOUT).await?;
    let answer = json_of(&out).unwrap_or(Value::Null);
    if answer.get("ok").and_then(Value::as_bool) == Some(true) {
        return Ok(());
    }
    let why = answer
        .get("error")
        .and_then(Value::as_str)
        .unwrap_or("the action did not answer");
    Err(ProductionError::Run(why.to_owned()))
}

pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![homes_list, homes_act]
}
