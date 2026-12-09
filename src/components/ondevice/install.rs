use std::{
    fs,
    path::Path,
    sync::atomic::AtomicBool,
    time::Instant,
};

use super::{
    catalog::{self, Asset, Dirs, MODEL_SHA256, MODEL_SIZE, MODEL_URL, pack_of, runner_url, server_name},
    fetch::{FetchError, Job, STALL, fetch, has_room},
    fit::{self, Fit},
    serve, unpack,
    store::{Manifest, file_len, read_manifest, runner_binary, write_file_atomic, write_manifest},
};
use crate::{model::supervise::SUPERVISOR, front::Reply, voice::model::sha256_file};

/// Room to work in beside what is downloaded.
const MARGIN: u64 = 200 * 1_048_576;

// ---- installing ----------------------------------------------------------------------------------------------------

/// What to fetch, and from where. Real runs use [`Plan::real`]; the tests point it at a local server.
#[derive(Debug, Clone)]
pub struct Plan {
    pub asset: Asset,
    pub runner_url: String,
    pub model_url: String,
    pub model_size: u64,
    pub model_sha256: String,
}

impl Plan {
    #[must_use]
    pub fn real(asset: &Asset) -> Self {
        Self { asset: *asset, runner_url: runner_url(asset), model_url: MODEL_URL.to_owned(), model_size: MODEL_SIZE, model_sha256: MODEL_SHA256.to_owned() }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum InstallError {
    #[error("paused")]
    Paused,
    #[error("not enough free disk space")]
    DiskFull,
    #[error("download: {0}")]
    Fetch(FetchError),
    #[error("unpack: {0}")]
    Unpack(String),
    #[error("a different file is already named {0}; it was left alone")]
    Occupied(String),
    #[error("the runner has no llama-server in it")]
    NoBinary,
    #[error("disk: {0}")]
    Disk(String),
}

impl InstallError {
    /// The short reason the page shows.
    #[must_use]
    pub fn reason(&self) -> &'static str {
        match self {
            Self::Paused => "paused",
            Self::DiskFull => "disk_full",
            Self::Fetch(FetchError::Network(_) | FetchError::Status(_)) => "network",
            Self::Fetch(FetchError::Checksum) => "checksum",
            Self::Fetch(_) | Self::Disk(_) => "disk",
            Self::Unpack(_) | Self::NoBinary => "unpack",
            Self::Occupied(_) => "occupied",
        }
    }
}

fn from_fetch(e: FetchError) -> InstallError {
    if e == FetchError::Paused { InstallError::Paused } else { InstallError::Fetch(e) }
}

fn disk(e: &std::io::Error) -> InstallError {
    InstallError::Disk(e.to_string())
}

/// The first existing folder up the path, for a free-space question about a folder not yet created.
fn existing_ancestor(p: &Path) -> &Path {
    p.ancestors().find(|a| a.exists()).unwrap_or(p)
}

/// Downloads and unpacks the runner, then adopts or downloads the model. Resumable at every step: a partial file is
/// kept, a finished one is not fetched again. `free` answers "how many bytes are free where this folder is".
///
/// # Errors
/// `Paused` (by the person), `DiskFull` (checked before any byte comes down), a network or checksum failure of either
/// file, an unpack refusal, or a file already named like the model that is not it.
pub async fn install_files(dirs: &Dirs, plan: &Plan, pause: &AtomicBool, free: &(dyn Fn(&Path) -> u64 + Sync), progress: &(dyn Fn(u64) + Send + Sync)) -> Result<(), InstallError> {
    let asset = &plan.asset;
    fs::create_dir_all(&dirs.root).map_err(|e| disk(&e))?;
    fs::create_dir_all(&dirs.models).map_err(|e| disk(&e))?;
    let had_runner = runner_binary(dirs).is_some();
    let had_model = file_len(&dirs.model()) == Some(plan.model_size);
    let have = |p: &Path| file_len(p).unwrap_or(0);

    // Room first: the rest of the downloads, the archive's unpacked copy, and a margin, on each disk they land on.
    let runner_need = if had_runner { 0 } else { asset.size.saturating_sub(have(&dirs.archive_part(asset))) + asset.size * 4 };
    let model_need = if had_model { 0 } else { plan.model_size.saturating_sub(have(&dirs.model_part())) };
    if !has_room(free(existing_ancestor(&dirs.root)), runner_need, MARGIN) || !has_room(free(existing_ancestor(&dirs.models)), model_need, MARGIN) {
        return Err(InstallError::DiskFull);
    }

    let mut manifest = read_manifest(dirs).unwrap_or_default();
    if !had_runner {
        let archive = dirs.archive(asset);
        // An archive that is already whole (a download that stopped before the unpack) is checked, not fetched again.
        let whole = file_len(&archive) == Some(asset.size) && sha256_file(&archive).is_ok_and(|s| s == asset.sha256);
        if !whole {
            let _ = fs::remove_file(&archive);
            let job = Job { url: &plan.runner_url, part: &dirs.archive_part(asset), dest: &archive, size: asset.size, sha256: asset.sha256 };
            fetch(&job, pause, &|n| progress(n.min(asset.size)), STALL).await.map_err(from_fetch)?;
        }
        let binary = unpack_runner(dirs, asset, &archive).await?;
        let _ = fs::remove_file(&archive);
        manifest = Manifest { tag: catalog::RUNNER_TAG.to_owned(), binary, model_downloaded: manifest.model_downloaded };
        write_manifest(dirs, &manifest).map_err(|e| disk(&e))?;
    }

    let model = dirs.model();
    if model.exists() {
        // A file there already: adopted if it is the model, never changed or deleted either way.
        let ok = file_len(&model) == Some(plan.model_size) && {
            let m = model.clone();
            tokio::task::spawn_blocking(move || sha256_file(&m).ok()).await.ok().flatten().is_some_and(|s| s == plan.model_sha256)
        };
        if !ok {
            return Err(InstallError::Occupied(catalog::MODEL_FILE.to_owned()));
        }
        progress(asset.size + plan.model_size);
    } else {
        let job = Job { url: &plan.model_url, part: &dirs.model_part(), dest: &model, size: plan.model_size, sha256: &plan.model_sha256 };
        fetch(&job, pause, &|n| progress(asset.size + n.min(plan.model_size)), STALL).await.map_err(from_fetch)?;
        manifest.model_downloaded = true;
        write_manifest(dirs, &manifest).map_err(|e| disk(&e))?;
    }
    Ok(())
}

/// Checks the archive's sum, unpacks it into a new folder, and puts the folder where the runner lives. Returns the
/// executable's path relative to `llama/`.
async fn unpack_runner(dirs: &Dirs, asset: &Asset, archive: &Path) -> Result<String, InstallError> {
    let pack = pack_of(asset.name).ok_or_else(|| InstallError::Unpack("unknown archive type".into()))?;
    let (src, tmp, dest, root) = (archive.to_owned(), dirs.root.join(format!("{}.unpack", catalog::RUNNER_TAG)), dirs.runner(), dirs.root.clone());
    let name = server_name(cfg!(windows));
    tokio::task::spawn_blocking(move || {
        // The archive's sum was checked by `fetch` (or just now, for one already whole): nothing is unpacked unchecked.
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).map_err(|e| disk(&e))?;
        let fail = |e: InstallError| {
            let _ = fs::remove_dir_all(&tmp);
            e
        };
        unpack::unpack(&src, pack, &tmp).map_err(|e| fail(InstallError::Unpack(e.to_string())))?;
        let bin = unpack::find_binary(&tmp, name).ok_or_else(|| fail(InstallError::NoBinary))?;
        let rel_in_tmp = bin.strip_prefix(&tmp).map_err(|_| fail(InstallError::NoBinary))?.to_owned();
        // A runner folder of ours from an earlier try is replaced; it holds nothing but what an archive made.
        let _ = fs::remove_dir_all(&dest);
        fs::rename(&tmp, &dest).map_err(|e| fail(disk(&e)))?;
        let rel = dest.join(rel_in_tmp).strip_prefix(&root).map(|p| p.to_string_lossy().replace('\\', "/")).map_err(|_| InstallError::NoBinary)?;
        Ok(rel)
    })
    .await
    .map_err(|e| InstallError::Disk(e.to_string()))?
}

// ---- the fit check -------------------------------------------------------------------------------------------------

pub(super) fn ctx_of(dirs: &Dirs) -> Option<serve::Ctx> {
    Some(serve::Ctx { port: serve::PORT, binary: runner_binary(dirs)?, model: dirs.model(), log: dirs.log() })
}

/// Times one fixed decision on this computer and keeps the verdict. Free memory is read before the model loads. A model
/// that does not answer at all is an error, not a verdict.
///
/// # Errors
/// `does_not_run` when the server cannot start or its answer is unusable.
pub async fn check_fit(dirs: &Dirs) -> Result<Fit, &'static str> {
    let ctx = ctx_of(dirs).ok_or("does_not_run")?;
    let free = fit::free_mb().await;
    let boot = Instant::now();
    serve::ensure(serve::supervisor(), &ctx).await.map_err(|_| "does_not_run")?;
    let boot_ms = u64::try_from(boot.elapsed().as_millis()).unwrap_or(u64::MAX);
    // Twice: the first call includes the start and the load (`cold_ms`); the second is what a message costs (`ms`).
    let mut times = [0u64; 2];
    for slot in &mut times {
        let started = Instant::now();
        let reply = serve::ask(serve::supervisor(), &ctx, "decide", fit::FIXED_TEXT, None, serve::LIMIT).await;
        // The time of the call itself; a call that ran out of time is as slow as the limit.
        *slot = match &reply {
            Reply::Decide { ms, .. } => *ms,
            Reply::Fail { reason, .. } if reason == "timeout" => u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX),
            _ => {
                SUPERVISOR.stop(serve::CHILD);
                return Err("does_not_run");
            }
        };
    }
    // Not left loaded: it starts again, lazily, on the first message that needs it.
    SUPERVISOR.stop(serve::CHILD);
    let [first, ms] = times;
    let cold_ms = boot_ms.saturating_add(first);
    let verdict = Fit { cold_ms: Some(cold_ms), ..fit::judge(ms, free) };
    write_file_atomic(&dirs.fit(), &serde_json::to_vec_pretty(&verdict).unwrap_or_default()).map_err(|_| "disk")?;
    Ok(verdict)
}
