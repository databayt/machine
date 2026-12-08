use std::{
    path::{Path, PathBuf},
    sync::{Arc, atomic::Ordering},
    time::Duration,
};

use serde_json::json;

use super::{Abort, Ctl, RunError, ToolPaths, run_template};
use crate::{
    pool::{
        model::{Claimed, DoneAnswer, FileSpec, PoolFile, ProgressAnswer},
        params,
    },
    network::api::{self, Api, ApiError},
    tasks::upload::{self, UploadTarget},
};

/// A person who touched the machine this recently is "back": the job stops.
pub const ACTIVE_BELOW_SECS: f64 = 60.0;
const WATCH_EVERY: Duration = Duration::from_secs(5);
/// Watcher ticks between progress posts: 3 x 5 s = every 15 s.
const PROGRESS_TICKS: u32 = 3;

// ---- the protocol --------------------------------------------------------------------------------

/// Why a claim did not give a job.
#[derive(Debug, PartialEq, Eq)]
pub enum Refused {
    /// kun's reason (`taken`, `kind`, `target`, `share`, `needs`, `own`, `not-found`, `doctor`).
    Reason(String),
    Api(String),
}

/// Takes a job. kun answers 409 `{ ok: false, error }` for a refusal.
///
/// # Errors
/// [`Refused`] with kun's reason, or the transport failure.
pub async fn claim(api: &impl Api, id: &str) -> Result<Claimed, Refused> {
    match api::post_json::<Claimed>(api, "/api/machine/pool/claim", &json!({ "id": id })).await {
        Ok(c) => Ok(c),
        Err(ApiError::Status { status: 409, body }) => {
            let reason = serde_json::from_str::<serde_json::Value>(&body).ok().and_then(|v| v.get("error")?.as_str().map(str::to_owned));
            Err(Refused::Reason(reason.unwrap_or_else(|| "refused".into())))
        }
        Err(e) => Err(Refused::Api(e.to_string())),
    }
}

/// Posts progress; `true` when kun says the job is no longer ours.
pub async fn report(api: &impl Api, id: &str, progress: f64, log: &str) -> bool {
    api::post_json::<ProgressAnswer>(api, "/api/machine/pool/progress", &json!({ "id": id, "progress": progress, "log": log })).await.is_ok_and(|a| a.cancelled)
}

/// Gives the job back to the queue (the person came back, or an input is missing).
pub async fn release(api: &impl Api, id: &str) {
    let _ = api::post_json::<serde_json::Value>(api, "/api/machine/pool/cancel", &json!({ "id": id })).await;
}

/// The content type an output is stored with.
#[must_use]
pub fn output_type(name: &str) -> &'static str {
    if name.ends_with(".tar.gz") { "application/gzip" } else { upload::content_type_of(name) }
}

fn link_ok(u: &str) -> bool {
    u.starts_with("https://") || u.starts_with("http://127.0.0.1") || u.starts_with("http://localhost")
}

/// Streams a presigned link to a file.
///
/// # Errors
/// [`RunError::InputMissing`] on 403/404, else [`RunError::Failed`].
pub async fn download(client: &reqwest::Client, url: &str, dest: &Path) -> Result<(), RunError> {
    if !link_ok(url) {
        return Err(RunError::Failed("an input link is not https".into()));
    }
    let mut res = client.get(url).send().await.map_err(|e| RunError::Failed(format!("download failed: {}", e.without_url())))?;
    let status = res.status();
    if matches!(status.as_u16(), 403 | 404) {
        return Err(RunError::InputMissing);
    }
    if !status.is_success() {
        return Err(RunError::Failed(format!("download refused ({})", status.as_u16())));
    }
    let mut file = tokio::fs::File::create(dest).await.map_err(|e| RunError::Failed(e.to_string()))?;
    while let Some(chunk) = res.chunk().await.map_err(|e| RunError::Failed(format!("download failed: {}", e.without_url())))? {
        tokio::io::AsyncWriteExt::write_all(&mut file, &chunk).await.map_err(|e| RunError::Failed(e.to_string()))?;
    }
    Ok(())
}

/// Local file names for the inputs: safe, and distinct.
#[must_use]
pub fn local_names(inputs: &[PoolFile]) -> Vec<String> {
    let mut seen: Vec<String> = Vec::new();
    inputs
        .iter()
        .enumerate()
        .map(|(i, f)| {
            let mut n = params::safe_name(&f.name);
            if seen.contains(&n) {
                n = format!("{i}-{n}");
            }
            seen.push(n.clone());
            n
        })
        .collect()
}

/// Deletes the job's folder when dropped, so every exit path cleans up.
pub struct Cleanup(pub PathBuf);

impl Drop for Cleanup {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// The folder the pool works in.
#[must_use]
pub fn pool_root() -> Option<PathBuf> {
    dirs::home_dir().map(|h| h.join("Kun/pool"))
}

/// A job id is safe to use as a folder name.
#[must_use]
pub fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 40 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

/// What happened to a claimed job.
#[derive(Debug, PartialEq, Eq)]
pub enum Finish {
    Done,
    Failed(String),
    Released,
    Stopped,
}

/// The whole life of a claimed job: download, run under watch, upload, finish. Always cleans up.
pub async fn run_claimed(api: &impl Api, client: &reqwest::Client, claimed: Claimed, tools: &ToolPaths, ctl: Arc<Ctl>, check_idle: impl Fn() -> Option<f64> + Send + Sync) -> Finish {
    let job = claimed.job;
    let Some(root) = pool_root().filter(|_| valid_id(&job.id)) else {
        release(api, &job.id).await;
        return Finish::Released;
    };
    let dir = root.join(&job.id);
    let _clean = Cleanup(dir.clone());
    let _ = std::fs::remove_dir_all(&dir);
    let (inbox, work, out) = (dir.join("in"), dir.join("work"), dir.join("out"));
    if [&inbox, &work, &out].iter().any(|d| std::fs::create_dir_all(d).is_err()) {
        release(api, &job.id).await;
        return Finish::Released;
    }
    let params = match params::validate(&job.kind, &job.params) {
        Ok(p) => p,
        Err(e) => return fail(api, &job.id, &e).await,
    };
    let names = local_names(&claimed.inputs);
    let mut files = Vec::new();
    for (f, name) in claimed.inputs.iter().zip(&names) {
        let (Some(url), dest) = (f.get_url.as_deref(), inbox.join(name)) else {
            return fail(api, &job.id, "an input has no link").await;
        };
        match download(client, url, &dest).await {
            Ok(()) => files.push(dest),
            Err(RunError::InputMissing) => {
                release(api, &job.id).await;
                return Finish::Released;
            }
            Err(e) => return fail(api, &job.id, &format!("{e:?}")).await,
        }
    }
    let run = async {
        let r = run_template(&params, &files, &work, &out, tools, &ctl).await;
        ctl.finished.store(true, Ordering::SeqCst);
        r
    };
    let watch = async {
        let mut tick = 0u32;
        while !ctl.finished.load(Ordering::SeqCst) {
            tokio::time::sleep(WATCH_EVERY).await;
            if ctl.finished.load(Ordering::SeqCst) {
                break;
            }
            if check_idle().is_some_and(|i| i < ACTIVE_BELOW_SECS) {
                ctl.abort(Abort::Active);
            }
            tick += 1;
            if tick.is_multiple_of(PROGRESS_TICKS) && report(api, &job.id, ctl.progress(), &ctl.log_tail()).await {
                ctl.abort(Abort::Server);
            }
        }
    };
    let (result, ()) = tokio::join!(run, watch);
    match result {
        Err(RunError::Aborted(Abort::Server)) => Finish::Stopped,
        Err(RunError::Aborted(Abort::Active) | RunError::InputMissing) => {
            release(api, &job.id).await;
            Finish::Released
        }
        Err(RunError::Failed(e)) => fail(api, &job.id, &e).await,
        Ok(outputs) => deliver(api, client, &job.id, &outputs).await,
    }
}

async fn fail(api: &impl Api, id: &str, error: &str) -> Finish {
    let msg: String = error.chars().take(900).collect();
    let _ = api::post_json::<serde_json::Value>(api, "/api/machine/pool/done", &json!({ "id": id, "ok": false, "error": msg })).await;
    Finish::Failed(msg)
}

/// done → PUT each output → finish. A failed upload releases the job (kun re-queues it).
async fn deliver(api: &impl Api, client: &reqwest::Client, id: &str, outputs: &[PathBuf]) -> Finish {
    let mut specs = Vec::new();
    for o in outputs {
        let name = o.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        let size = std::fs::metadata(o).map_or(0, |m| m.len());
        specs.push(FileSpec { content_type: output_type(&name).to_owned(), name, size });
    }
    let answer = match api::post_json::<DoneAnswer>(api, "/api/machine/pool/done", &json!({ "id": id, "ok": true, "outputs": specs })).await {
        Ok(a) => a,
        Err(ApiError::Status { status: 409, .. }) => return Finish::Stopped,
        Err(e) => return Finish::Failed(e.to_string()),
    };
    for (path, spec) in outputs.iter().zip(&specs) {
        let Some(up) = answer.uploads.iter().find(|u| u.name == spec.name) else {
            release(api, id).await;
            return Finish::Released;
        };
        let target = UploadTarget { name: spec.name.clone(), key: String::new(), put_url: up.put_url.clone(), public_url: String::new(), content_type: if up.content_type.is_empty() { spec.content_type.clone() } else { up.content_type.clone() } };
        if upload::put_file(client, &target, path, spec.size, Arc::new(|_| {})).await.is_err() {
            release(api, id).await;
            return Finish::Released;
        }
    }
    match api::post_json::<serde_json::Value>(api, "/api/machine/pool/finish", &json!({ "id": id })).await {
        Ok(_) => Finish::Done,
        Err(e) => Finish::Failed(e.to_string()),
    }
}
