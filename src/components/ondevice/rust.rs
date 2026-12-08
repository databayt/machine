//! ondevice — the second reader of a new chat's first message: a small model (MiniCPM5-2B) on this computer, an optional
//! download. The first reader is Haiku on kun's server (`front/`). Settings → "Quick read" chooses between them: `local` and
//! `both` use this model first; `haiku` (the default) uses it only when Haiku is not connected, and only if it is installed and fit.
//!
//! Nothing is downloaded until the person asks. The runner (`llama-server`, llama.cpp b13056) and the model come down in
//! the background, resumably; a model file already in `~/.kun/machine/models` is adopted, never changed. Everything this
//! feature puts on disk is in `~/.kun/machine/llama` (and the model, when it downloaded it); Remove deletes only that.
//! The server starts on the first call and stops with the app; a failure of any kind is a reason, never an error to the
//! chat: a send is never lost or blocked.
//!
//! Layout: `catalog` what and where · `fetch` the resumable download · `unpack` the safe archive reader · `serve` the
//! supervised server and its calls · `prompt` kun's prompts and checks, ported · `fit` can this computer carry it.

use std::{
    fs,
    path::Path,
    sync::{
        Arc, LazyLock, Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    time::Instant,
};

use serde::{Deserialize, Serialize};
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

pub mod catalog;
pub mod fetch;
pub mod fit;
pub mod prompt;
pub mod serve;
pub mod unpack;

use catalog::{Asset, Dirs, MODEL_SHA256, MODEL_SIZE, MODEL_URL, pack_of, runner_url, server_name};
use fetch::{FetchError, Job, STALL, fetch, has_room};
use fit::Fit;

use crate::{
    brain::supervise::SUPERVISOR,
    front::Reply,
    settings::{self, FrontMode},
    voice::model::{models_dir, sha256_file},
};

/// Room to work in beside what is downloaded.
const MARGIN: u64 = 200 * 1_048_576;

// ---- what is installed ---------------------------------------------------------------------------------------------

/// What this feature has put on disk, kept in `llama/manifest.json`. Remove reads it: a file the person already had
/// (an adopted model) is never listed as ours.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Manifest {
    /// The runner's release.
    pub tag: String,
    /// The runner's executable, relative to `llama/`.
    pub binary: String,
    /// The model file was downloaded by this feature (and may be deleted by it).
    pub model_downloaded: bool,
}

fn read_manifest(dirs: &Dirs) -> Option<Manifest> {
    serde_json::from_slice(&fs::read(dirs.manifest()).ok()?).ok()
}

fn write_file_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, path)
}

fn write_manifest(dirs: &Dirs, m: &Manifest) -> std::io::Result<()> {
    fs::create_dir_all(&dirs.root)?;
    write_file_atomic(&dirs.manifest(), &serde_json::to_vec_pretty(m).unwrap_or_default())
}

fn read_fit(dirs: &Dirs) -> Option<Fit> {
    serde_json::from_slice(&fs::read(dirs.fit()).ok()?).ok()
}

fn file_len(p: &Path) -> Option<u64> {
    fs::metadata(p).ok().filter(fs::Metadata::is_file).map(|m| m.len())
}

/// The runner is unpacked and its executable is there.
fn runner_binary(dirs: &Dirs) -> Option<std::path::PathBuf> {
    let m = read_manifest(dirs)?;
    let bin = dirs.root.join(&m.binary);
    (!m.binary.is_empty() && bin.starts_with(&dirs.root) && bin.is_file()).then_some(bin)
}

// ---- the state the page polls --------------------------------------------------------------------------------------

/// What the install is doing right now (memory only; the disk tells the rest).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct RunView {
    pub active: bool,
    pub checking: bool,
    pub error: Option<String>,
}

/// One answer to "where is the download": for the Settings row.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Status {
    /// `none` (not installed) · `downloading` · `paused` · `preparing` (checking, unpacking, timing) · `ready` · `slow`
    /// (installed, but this computer cannot carry it: `reason` is `slow` or `memory`) · `failed` (`reason` says why) ·
    /// `unsupported` (no build for this computer).
    pub state: &'static str,
    pub percent: u32,
    pub done_mb: u32,
    pub total_mb: u32,
    pub reason: Option<String>,
    pub fit_ms: Option<u64>,
}

fn mb(b: u64) -> u32 {
    u32::try_from(b / 1_048_576).unwrap_or(u32::MAX)
}

fn status(state: &'static str, done: u64, total: u64, reason: Option<String>, fit_ms: Option<u64>) -> Status {
    let percent = done.saturating_mul(100).checked_div(total).map_or(0, |p| u32::try_from(p.min(100)).unwrap_or(100));
    Status { state, percent, done_mb: mb(done), total_mb: mb(total), reason, fit_ms }
}

/// The status from the disk and the running install. Pure over `dirs`.
#[must_use]
pub fn status_of(dirs: &Dirs, asset: Option<&Asset>, run: &RunView) -> Status {
    let Some(asset) = asset else { return status("unsupported", 0, 0, None, None) };
    let total = asset.size + MODEL_SIZE;
    let runner = runner_binary(dirs).is_some();
    let model = file_len(&dirs.model()) == Some(MODEL_SIZE);
    let runner_done = if runner { asset.size } else { file_len(&dirs.archive(asset)).map_or_else(|| file_len(&dirs.archive_part(asset)).unwrap_or(0).min(asset.size), |_| asset.size) };
    let model_done = if model { MODEL_SIZE } else { file_len(&dirs.model_part()).unwrap_or(0).min(MODEL_SIZE) };
    let done = runner_done + model_done;
    if run.active {
        return status(if run.checking || (runner && model) { "preparing" } else { "downloading" }, done, total, None, None);
    }
    if let Some(e) = &run.error {
        return status("failed", done, total, Some(e.clone()), None);
    }
    if runner && model {
        return match read_fit(dirs) {
            Some(f) if f.ok => status("ready", total, total, None, Some(f.ms)),
            Some(f) => status("slow", total, total, f.why, Some(f.ms)),
            // Everything is here and the timing was not taken (the app stopped first): Resume takes it.
            None => status("paused", total, total, None, None),
        };
    }
    // A model that was already on this computer is adopted, not ours: with nothing of ours beside it (no runner, no archive,
    // no partial model) nothing was started here, so it is "not installed" and the person presses Download.
    if runner_done > 0 || (!model && model_done > 0) { status("paused", done, total, None, None) } else { status("none", 0, total, None, None) }
}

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

fn ctx_of(dirs: &Dirs) -> Option<serve::Ctx> {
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
    serve::ensure(serve::supervisor(), &ctx).await.map_err(|_| "does_not_run")?;
    let started = Instant::now();
    let reply = serve::ask(serve::supervisor(), &ctx, "decide", fit::FIXED_TEXT, None, serve::LIMIT).await;
    // The time of the call itself; a call that ran out of time is as slow as the limit.
    let ms = match &reply {
        Reply::Decide { ms, .. } => *ms,
        Reply::Fail { reason, .. } if reason == "timeout" => u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX),
        _ => {
            SUPERVISOR.stop(serve::CHILD);
            return Err("does_not_run");
        }
    };
    // Not left loaded: it starts again, lazily, on the first message that needs it.
    SUPERVISOR.stop(serve::CHILD);
    let verdict = fit::judge(ms, free);
    write_file_atomic(&dirs.fit(), &serde_json::to_vec_pretty(&verdict).unwrap_or_default()).map_err(|_| "disk")?;
    Ok(verdict)
}

// ---- removing ------------------------------------------------------------------------------------------------------

/// Deletes what this feature downloaded and nothing else: the runner folder, its archive, its partial files, the notes it
/// kept, and the model only when it was this feature that downloaded it. A model the person already had is not touched,
/// and neither is any other file in the models folder.
///
/// # Errors
/// A file that cannot be deleted.
pub fn remove_files(dirs: &Dirs, asset: Option<&Asset>) -> std::io::Result<()> {
    let manifest = read_manifest(dirs);
    SUPERVISOR.stop(serve::CHILD);
    let gone = |p: &Path| match fs::remove_file(p) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    };
    if let Some(a) = asset {
        gone(&dirs.archive(a))?;
        gone(&dirs.archive_part(a))?;
    }
    for dir in [dirs.runner(), dirs.root.join(format!("{}.unpack", catalog::RUNNER_TAG))] {
        if dir.starts_with(&dirs.root) && dir != dirs.root {
            match fs::remove_dir_all(&dir) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e),
                _ => {}
            }
        }
    }
    gone(&dirs.model_part())?;
    if manifest.as_ref().is_some_and(|m| m.model_downloaded) {
        gone(&dirs.model())?;
    }
    for f in [dirs.fit(), dirs.manifest(), dirs.log(), dirs.manifest().with_extension("tmp"), dirs.fit().with_extension("tmp")] {
        gone(&f)?;
    }
    // The folder goes when it is empty; it is left alone when something else is in it.
    let _ = fs::remove_dir(&dirs.root);
    Ok(())
}

// ---- the running install -------------------------------------------------------------------------------------------

struct Run {
    view: RunView,
    pause: Arc<AtomicBool>,
}

static RUN: LazyLock<Mutex<Run>> = LazyLock::new(|| Mutex::new(Run { view: RunView::default(), pause: Arc::new(AtomicBool::new(false)) }));

fn run() -> std::sync::MutexGuard<'static, Run> {
    RUN.lock().unwrap_or_else(PoisonError::into_inner)
}

fn dirs() -> Option<Dirs> {
    Some(Dirs::new(&settings::machine_dir().ok()?, models_dir()))
}

fn free_space(p: &Path) -> u64 {
    fs4::available_space(p).unwrap_or(u64::MAX)
}

/// `local_status` — where the download is.
#[tauri::command]
fn local_status() -> Status {
    let Some(dirs) = dirs() else { return status("failed", 0, 0, Some("no_home".into()), None) };
    status_of(&dirs, catalog::asset_here(), &run().view)
}

/// `local_install` — start the download, or resume it, or time the installed model again. Does nothing while it runs.
#[tauri::command]
fn local_install() -> Status {
    let (Some(dirs), Some(asset)) = (dirs(), catalog::asset_here()) else { return local_status() };
    let pause = {
        let mut r = run();
        if r.view.active {
            drop(r);
            return local_status();
        }
        r.view = RunView { active: true, checking: false, error: None };
        r.pause = Arc::new(AtomicBool::new(false));
        Arc::clone(&r.pause)
    };
    tauri::async_runtime::spawn(async move {
        let plan = Plan::real(asset);
        let result = install_files(&dirs, &plan, &pause, &free_space, &|_| {}).await;
        let outcome = match result {
            Ok(()) => {
                run().view.checking = true;
                check_fit(&dirs).await.map(|_| ()).map_err(str::to_owned)
            }
            Err(InstallError::Paused) => Ok(()),
            Err(e) => Err(e.reason().to_owned()),
        };
        let mut r = run();
        r.view = RunView { active: false, checking: false, error: outcome.err() };
    });
    local_status()
}

/// `local_pause` — stop the download where it is; the partial file stays, and Resume continues it.
#[tauri::command]
fn local_pause() {
    run().pause.store(true, Ordering::SeqCst);
}

/// `local_remove` — delete what this feature downloaded (see [`remove_files`]). Refused while a download runs.
#[tauri::command]
fn local_remove() -> Result<Status, String> {
    if run().view.active {
        return Err("busy".into());
    }
    let dirs = dirs().ok_or("no_home")?;
    remove_files(&dirs, catalog::asset_here()).map_err(|e| e.to_string())?;
    run().view = RunView::default();
    Ok(local_status())
}

/// Whether this setting lets a message reach the 2B: every one but `off`.
#[must_use]
pub const fn uses_local(mode: FrontMode) -> bool {
    !matches!(mode, FrontMode::Off)
}

/// Why the 2B cannot be used right now, or the details to use it.
fn usable() -> Result<serve::Ctx, &'static str> {
    let dirs = dirs().ok_or("not_installed")?;
    match status_of(&dirs, catalog::asset_here(), &RunView::default()).state {
        "ready" => ctx_of(&dirs).ok_or("not_installed"),
        "slow" => Err("too_slow"),
        _ => Err("not_installed"),
    }
}

/// `local_call` — the decision on the 2B; any other op is refused (`bad_request`). Never fails the caller: the reply says why it could not help.
/// Any setting but `off` may ask (`haiku` asks only after Haiku was not connected: the page decides), only when it is installed and fit, and only to 127.0.0.1.
#[tauri::command]
async fn local_call(op: String, text: String, dept: Option<String>) -> Reply {
    let mode = settings::load().map(|s| s.front).unwrap_or_default();
    if !uses_local(mode) {
        return Reply::fail("setting", 0);
    }
    match usable() {
        Ok(ctx) => serve::ask(serve::supervisor(), &ctx, &op, &text, dept.as_deref(), serve::LIMIT).await,
        Err(why) => Reply::fail(why, 0),
    }
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("ondevice")
        .invoke_handler(tauri::generate_handler![local_status, local_install, local_pause, local_remove, local_call])
        .on_event(|_app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                SUPERVISOR.stop(serve::CHILD);
            }
        })
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
