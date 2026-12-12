use std::sync::{Arc, PoisonError};

use tauri::{AppHandle, Emitter, Runtime, ipc::Invoke};

use super::{
    api::{self, HttpApi},
    model::{HealthReport, MessageKind, MessagesResponse, TeamResponse},
    pass::{LAST, emit, run_real},
    queries::{ROSTER, send_with, team_with},
    loops,
    register,
    report,
    requests,
    token,
    types::NetError,
    watch,
};

/// `health` — the last report, or nothing before the first pass finishes.
#[tauri::command]
fn health() -> Option<HealthReport> {
    LAST.lock().unwrap_or_else(PoisonError::into_inner).clone()
}

/// `check_now` — runs a pass now and returns its report.
#[tauri::command]
async fn check_now() -> Result<HealthReport, NetError> {
    run_real().await
}

/// `loop_config` — one loop's config from kun (`method` GET), or saved on the version it was read at (PUT, `body` = `{baseVersion, config}`).
/// A refusal rejects with `{status, message, body}`: a 409 carries kun's `current` document in `body`.
#[tauri::command]
async fn loop_config(r#loop: String, method: String, body: Option<serde_json::Value>) -> Result<serde_json::Value, loops::LoopError> {
    let api = HttpApi::from_process().map_err(|e| loops::LoopError::from(e))?;
    loops::loop_config_with(&api, &r#loop, &method, body).await
}

/// `team` — every machine's status: one department, or (no `department`) the whole roster in one
/// call, answered from the snapshot at once and refreshed behind it (`team://fresh`).
#[tauri::command]
async fn team<R: Runtime>(app: tauri::AppHandle<R>, department: Option<String>) -> Result<TeamResponse, NetError> {
    let api = HttpApi::from_process()?;
    let Some(d) = department else {
        let key = api.base().to_owned();
        let api = Arc::new(api);
        let (got, _) = ROSTER
            .get(
                &key,
                false,
                move |_| {
                    let api = Arc::clone(&api);
                    async move { team_with(&*api, None).await }
                },
                move |fresh| {
                    let _ = app.emit("team://fresh", fresh);
                },
            )
            .await?;
        return Ok(got);
    };
    team_with(&api, Some(&d)).await
}

/// `team_watch` — `on` leases the whole roster (what `team` answers without a department): read every 30 s, `team://live`
/// carries it when it changed.
#[tauri::command]
async fn team_watch<R: Runtime>(app: AppHandle<R>, on: bool) {
    let handle = app.clone();
    watch::roster(&app, on, move || {
        let handle = handle.clone();
        async move { team(handle, None).await.ok().and_then(|v| serde_json::to_value(v).ok()) }
    });
}

/// `messages_watch` — `on` leases the inbox (what `messages` answers, reading marks it read as before): read every minute,
/// `messages://live` carries it when it changed.
#[tauri::command]
async fn messages_watch<R: Runtime>(app: AppHandle<R>, on: bool) {
    watch::inbox(&app, on, || async { messages().await.ok().and_then(|v| serde_json::to_value(v).ok()) });
}

/// `messages` — the inbox (unread first). Reading marks them read on the server.
#[tauri::command]
async fn messages() -> Result<MessagesResponse, NetError> {
    let api = HttpApi::from_process()?;
    let got: MessagesResponse = api::get_json(&api, "/api/machine/messages").await?;
    emit("network:unread", serde_json::json!({ "count": 0 }));
    Ok(got)
}

/// `send_message` — a note, job or nudge to another login.
#[tauri::command]
async fn send_message(
    to: String,
    kind: MessageKind,
    text: String,
    task_id: Option<String>,
) -> Result<(), NetError> {
    send_with(&HttpApi::from_process()?, &to, kind, &text, task_id).await
}

/// `request_create` — asks Abdout for an errand (kun answers the open one when it was asked already).
#[tauri::command]
async fn request_create(kind: String, workspace: Option<String>) -> Result<requests::MachineRequest, NetError> {
    requests::create(&HttpApi::from_process()?, &kind, workspace.as_deref()).await
}

/// `requests_mine` — this login's requests, newest first.
#[tauri::command]
async fn requests_mine() -> Result<Vec<requests::MachineRequest>, NetError> {
    requests::mine(&HttpApi::from_process()?).await
}

/// `report_submit` — files a report from the report block (`POST /api/machine/report`).
#[tauri::command]
async fn report_submit(payload: serde_json::Value) -> Result<serde_json::Value, NetError> {
    report::submit(&HttpApi::from_process()?, payload).await
}

/// `report_mine` — this login's own reports, newest first.
#[tauri::command]
async fn report_mine() -> Result<serde_json::Value, NetError> {
    report::mine(&HttpApi::from_process()?).await
}

/// `report_upload` — one voice note for a report; returns the key to put in the payload.
#[tauri::command]
async fn report_upload(bytes: Vec<u8>, filename: String, mime: String) -> Result<String, NetError> {
    report::upload(&HttpApi::from_process()?, bytes, &filename, &mime).await
}

/// `request_decide` — a lead approves or declines a pending request; a login that may not gets "forbidden".
#[tauri::command]
async fn request_decide(id: String, decision: String, note: Option<String>) -> Result<requests::MachineRequest, NetError> {
    requests::decide(&HttpApi::from_process()?, &id, &decision, note.as_deref()).await
}

/// `set_token` — stores the machine token in the OS credential store. Nothing returns it.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn set_token(token: String) -> Result<(), NetError> {
    let saved = token::save(&token).map_err(NetError::Store);
    ROSTER.invalidate();
    saved
}

/// `register` — gets this machine's token from kun with the signed-in `gh` account. Returns the login.
#[tauri::command]
async fn register() -> Result<String, NetError> {
    let api = HttpApi::from_process()?;
    let login = register::register_real(&api).await?;
    ROSTER.invalidate();
    Ok(login)
}

/// `has_token` — whether a machine token is stored.
#[tauri::command(async)]
fn has_token() -> Result<bool, NetError> {
    Ok(token::load().map_err(NetError::Store)?.is_some())
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![health, check_now, team, team_watch, messages, messages_watch, send_message, request_create, requests_mine, request_decide, report_submit, report_mine, report_upload, set_token, register, has_token, loop_config]
}
