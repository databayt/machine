use std::sync::Arc;

use serde_json::{Value, json};

use super::{
    model::{CreateResponse, FileSpec, PoolJob, PoolNeeds, UploadEvent},
    params,
    types::PoolError,
};
use crate::{
    network::api::{self, Api, HttpApi},
    tasks::upload,
};

/// What a kind roughly needs, so kun can steer it to a machine with room.
pub(super) fn needs_for(kind: &str, input_bytes: u64) -> PoolNeeds {
    let gib = 1_073_741_824.0;
    #[allow(clippy::cast_precision_loss)]
    let disk = input_bytes as f64 * 3.0;
    PoolNeeds { ram_bytes: Some(match kind { "render" => 4.0 * gib, "transcribe" => 2.0 * gib, _ => gib }), gpu: None, disk_bytes: Some(disk) }
}

/// Creates the job, uploads each input (progress on `on_event`), then marks it ready. Any failure
/// cancels the job so nobody waits for it.
pub(super) async fn submit_with(api: &HttpApi, kind: &str, params: Value, target: Option<String>, paths: &[String], on_event: Arc<dyn Fn(UploadEvent) + Send + Sync>) -> Result<PoolJob, PoolError> {
    params::validate(kind, &params).map_err(PoolError::Invalid)?;
    if target.as_deref().is_some_and(|t| !crate::profile::valid_login(t)) {
        return Err(PoolError::Invalid("the target must be a kun login".into()));
    }
    let home = dirs::home_dir().ok_or_else(|| PoolError::Local("no home folder".into()))?;
    let picked = upload::pick_files(paths, &upload::allowed_roots(&home)).map_err(|e| PoolError::Invalid(e.to_string()))?;
    if picked.len() > 10 {
        return Err(PoolError::Invalid("at most 10 files per job".into()));
    }
    let total: u64 = picked.iter().map(|p| p.file.size).sum();
    let files: Vec<FileSpec> = picked.iter().map(|p| FileSpec { name: p.file.name.clone(), size: p.file.size, content_type: p.file.content_type.clone() }).collect();
    let body = json!({ "kind": kind, "params": params, "target": target, "files": files, "needs": needs_for(kind, total) });
    let created: CreateResponse = api::post_json(api, "/api/machine/pool", &body).await?;
    let id = created.job.id.clone();
    let client = upload::put_client().map_err(|e| PoolError::Local(e.to_string()))?;
    let count = u32::try_from(picked.len()).unwrap_or(u32::MAX);
    for (i, p) in picked.iter().enumerate() {
        let Some(up) = created.uploads.iter().find(|u| u.name == p.file.name) else {
            cancel_quietly(api, &id).await;
            return Err(PoolError::Local("kun gave no upload link for a file".into()));
        };
        let target = upload::UploadTarget { name: p.file.name.clone(), key: String::new(), put_url: up.put_url.clone(), public_url: String::new(), content_type: if up.content_type.is_empty() { p.file.content_type.clone() } else { up.content_type.clone() } };
        let (name, total_bytes, jid) = (p.file.name.clone(), p.file.size, id.clone());
        let index = u32::try_from(i).unwrap_or(u32::MAX);
        let sink = Arc::clone(&on_event);
        let emit: Arc<dyn Fn(u64) + Send + Sync> = Arc::new(move |sent| sink(UploadEvent { id: jid.clone(), name: name.clone(), index, count, sent, total: total_bytes }));
        if let Err(e) = upload::put_file(&client, &target, &p.path, p.file.size, emit).await {
            cancel_quietly(api, &id).await;
            return Err(PoolError::Local(e.to_string()));
        }
    }
    if let Err(e) = api::post_json::<Value>(api, "/api/machine/pool/ready", &json!({ "id": id })).await {
        cancel_quietly(api, &id).await;
        return Err(e.into());
    }
    let mut job = created.job;
    job.status = "queued".into();
    Ok(job)
}

async fn cancel_quietly(api: &impl Api, id: &str) {
    let _ = api::post_json::<Value>(api, "/api/machine/pool/cancel", &json!({ "id": id })).await;
}
