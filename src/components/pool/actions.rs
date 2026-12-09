use std::sync::{Arc, PoisonError};

use serde_json::{Value, json};
use tauri::{AppHandle, Runtime, ipc::{Channel, Invoke}};

use super::{
    donor,
    model::{DonorStatus, PoolJob, PoolList, UploadEvent},
    params,
    queries::{STATE, evaluate, set_state},
    submit::submit_with,
    types::PoolError,
    watch,
};
use crate::{
    network::api::{self, HttpApi},
    tasks::upload,
};

// ---- requester commands --------------------------------------------------------------------------

/// `pool_jobs` — my jobs and, when sharing, the queue.
#[tauri::command]
pub(super) async fn pool_jobs() -> Result<PoolList, PoolError> {
    Ok(api::get_json(&HttpApi::from_process()?, "/api/machine/pool").await?)
}

/// `pool_watch` — `on` leases `{ jobs, status }` (what `pool_jobs` and `pool_status` answer): `pool://live` carries it when it
/// changed, read every 30 s, or every 5 s with `fast` (a job of mine is moving or the donor runs). The fast lease is separate.
#[tauri::command]
async fn pool_watch<R: Runtime>(app: AppHandle<R>, on: bool, fast: bool) {
    watch::set(&app, on, fast);
}

/// `pool_submit` — send a job: create, upload the files (progress events), mark ready.
#[tauri::command]
async fn pool_submit(kind: String, params: Value, target: Option<String>, paths: Vec<String>, on_event: Channel<UploadEvent>) -> Result<PoolJob, PoolError> {
    submit_with(&HttpApi::from_process()?, &kind, params, target, &paths, Arc::new(move |e| {
        let _ = on_event.send(e);
    }))
    .await
}

/// `pool_cancel` — cancel one of my jobs (queued or running).
#[tauri::command]
async fn pool_cancel(id: String) -> Result<(), PoolError> {
    if !donor::valid_id(&id) {
        return Err(PoolError::Invalid("job id is invalid".into()));
    }
    api::post_json::<Value>(&HttpApi::from_process()?, "/api/machine/pool/cancel", &json!({ "id": id })).await?;
    Ok(())
}

/// Opens the folder that holds `file` with the file selected where the system can.
fn reveal(file: &std::path::Path) {
    let _ = if cfg!(target_os = "macos") {
        crate::quiet::hidden(std::process::Command::new("open")).arg("-R").arg(file).spawn()
    } else if cfg!(windows) {
        crate::quiet::hidden(std::process::Command::new("explorer")).arg(format!("/select,{}", file.display())).spawn()
    } else {
        crate::quiet::hidden(std::process::Command::new("xdg-open")).arg(file.parent().unwrap_or(file)).spawn()
    };
}

/// `pool_download` — saves a done job's outputs to `~/Downloads/kun-pool/<id>/` and reveals them.
#[tauri::command]
async fn pool_download(id: String) -> Result<String, PoolError> {
    if !donor::valid_id(&id) {
        return Err(PoolError::Invalid("job id is invalid".into()));
    }
    let api = HttpApi::from_process()?;
    let list: PoolList = api::get_json(&api, "/api/machine/pool").await?;
    let job = list.mine.into_iter().find(|j| j.id == id && j.status == "done").ok_or_else(|| PoolError::Invalid("that job is not done".into()))?;
    let dir = dirs::download_dir().or_else(|| dirs::home_dir().map(|h| h.join("Downloads"))).ok_or_else(|| PoolError::Local("no Downloads folder".into()))?.join("kun-pool").join(&id);
    std::fs::create_dir_all(&dir).map_err(|e| PoolError::Local(e.to_string()))?;
    let client = upload::put_client().map_err(|e| PoolError::Local(e.to_string()))?;
    let mut first = None;
    for f in job.outputs.unwrap_or_default() {
        let url = f.get_url.ok_or_else(|| PoolError::Local("an output has no link".into()))?;
        let dest = dir.join(params::safe_name(&f.name));
        donor::download(&client, &url, &dest).await.map_err(|e| PoolError::Local(format!("{e:?}")))?;
        first.get_or_insert(dest);
    }
    if let Some(f) = first {
        reveal(&f);
    }
    Ok(dir.display().to_string())
}

/// `pool_status` — what the donor side is doing, and why it is not eligible when it is not.
#[tauri::command]
pub(super) async fn pool_status() -> DonorStatus {
    let running = STATE.lock().unwrap_or_else(PoisonError::into_inner).state == "running";
    if !running && let Some((_, mut status)) = evaluate().await {
        let keep = STATE.lock().unwrap_or_else(PoisonError::into_inner).reason.clone().filter(|r| r == "doctor" || r == "no-token");
        if status.state == "eligible" && keep.is_some() {
            status.state = "waiting".into();
            status.reason = keep;
        }
        set_state(|s| *s = status);
    }
    STATE.lock().unwrap_or_else(PoisonError::into_inner).clone()
}


pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![pool_jobs, pool_watch, pool_submit, pool_cancel, pool_download, pool_status]
}
