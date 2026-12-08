use std::fmt::Write as _;
use std::{io::Write as _, path::PathBuf, sync::atomic::AtomicU64, time::Duration};

use sha2::{Digest, Sha256};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
};

use super::*;
use crate::voice::model::hex;

fn sha(b: &[u8]) -> String {
    hex(&Sha256::digest(b))
}

/// The runner's executable as this computer's asset names it (`llama-server.exe` in the Windows zip).
fn server() -> &'static str {
    server_name(cfg!(windows))
}

fn runner_archive(extra: &[(&str, &[u8])]) -> Vec<u8> {
    let mut out = Vec::new();
    {
        let gz = flate2::write::GzEncoder::new(&mut out, flate2::Compression::fast());
        let mut b = tar::Builder::new(gz);
        let exe = format!("llama-b13056/{}", server());
        for (name, body) in [(exe.as_str(), &b"#!/bin/sh\n"[..]), ("llama-b13056/libx.dylib", b"lib")].iter().chain(extra.iter()) {
            let mut h = tar::Header::new_gnu();
            h.set_path(name).unwrap();
            h.set_size(body.len() as u64);
            h.set_mode(0o755);
            h.set_cksum();
            b.append(&h, *body).unwrap();
        }
        b.into_inner().unwrap().finish().unwrap();
    }
    out
}

fn payload(n: usize) -> Vec<u8> {
    (0..n).map(|i| u8::try_from((i * 17 + i / 5) % 251).unwrap()).collect()
}

/// A tiny file server: `/runner` and `/model`, with Range support; the first `/model` connection ends early when asked.
struct Files {
    base: String,
    hits: Arc<Mutex<Vec<String>>>,
}

async fn files(runner: Vec<u8>, model: Vec<u8>, drop_first_model_after: Option<usize>) -> Files {
    let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", l.local_addr().unwrap());
    let hits: Arc<Mutex<Vec<String>>> = Arc::default();
    let seen = Arc::clone(&hits);
    let model_calls = Arc::new(AtomicU64::new(0));
    tokio::spawn(async move {
        loop {
            let Ok((mut sock, _)) = l.accept().await else { return };
            let (runner, model, seen, calls) = (runner.clone(), model.clone(), Arc::clone(&seen), Arc::clone(&model_calls));
            tokio::spawn(async move {
                let mut buf = Vec::new();
                let mut tmp = [0u8; 1024];
                while !buf.windows(4).any(|w| w == b"\r\n\r\n") {
                    match sock.read(&mut tmp).await {
                        Ok(0) | Err(_) => return,
                        Ok(n) => buf.extend_from_slice(&tmp[..n]),
                    }
                }
                let head = String::from_utf8_lossy(&buf).to_string();
                let path = head.split_whitespace().nth(1).unwrap_or("").to_owned();
                let range = head.lines().find_map(|l| l.to_ascii_lowercase().strip_prefix("range: bytes=").map(|r| r.trim_end_matches('-').parse::<usize>().unwrap_or(0)));
                seen.lock().unwrap().push(format!("{path} {}", range.map_or(String::new(), |r| format!("from {r}"))));
                let body = if path == "/runner" { &runner } else { &model };
                let nth = if path == "/model" { calls.fetch_add(1, Ordering::SeqCst) } else { 1 };
                let from = range.unwrap_or(0);
                let rest = &body[from..];
                let code = if from > 0 { "206 Partial Content" } else { "200 OK" };
                let mut h = format!("HTTP/1.1 {code}\r\nContent-Length: {}\r\nConnection: close\r\n", rest.len());
                if from > 0 {
                    let _ = write!(h, "Content-Range: bytes {from}-{}/{}\r\n", body.len() - 1, body.len());
                }
                let _ = sock.write_all(format!("{h}\r\n").as_bytes()).await;
                let cut = if nth == 0 { drop_first_model_after.map_or(rest.len(), |n| n.min(rest.len())) } else { rest.len() };
                for piece in rest[..cut].chunks(8192) {
                    if sock.write_all(piece).await.is_err() {
                        return;
                    }
                    tokio::time::sleep(Duration::from_millis(1)).await;
                }
                let _ = sock.shutdown().await;
            });
        }
    });
    Files { base, hits }
}

struct World {
    tmp: tempfile::TempDir,
    dirs: Dirs,
    plan: Plan,
    model: Vec<u8>,
}

fn world(runner: &[u8], model: Vec<u8>, base: &str) -> World {
    let t = tempfile::tempdir().unwrap();
    let dirs = Dirs::new(&t.path().join("machine"), t.path().join("models"));
    let asset = Asset { name: "llama-test.tar.gz", size: runner.len() as u64, sha256: Box::leak(sha(runner).into_boxed_str()) };
    let plan = Plan { asset, runner_url: format!("{base}/runner"), model_url: format!("{base}/model"), model_size: model.len() as u64, model_sha256: sha(&model) };
    World { tmp: t, dirs, plan, model }
}

fn roomy(_: &Path) -> u64 {
    u64::MAX
}

async fn install(w: &World, pause: &AtomicBool) -> Result<(), InstallError> {
    install_files(&w.dirs, &w.plan, pause, &roomy, &|_| {}).await
}

fn real_model_file(w: &World) -> PathBuf {
    w.dirs.model()
}

#[tokio::test]
async fn a_fresh_install_downloads_both_unpacks_and_records_what_it_made() {
    let runner = runner_archive(&[]);
    let model = payload(200_000);
    let f = files(runner.clone(), model.clone(), None).await;
    let w = world(&runner, model, &f.base);
    install(&w, &AtomicBool::new(false)).await.unwrap();
    let m = read_manifest(&w.dirs).unwrap();
    assert!(m.model_downloaded);
    assert_eq!(m.binary, format!("b13056/llama-b13056/{}", server()));
    assert!(runner_binary(&w.dirs).is_some());
    assert_eq!(fs::read(real_model_file(&w)).unwrap(), w.model);
    assert!(!w.dirs.archive(&w.plan.asset).exists(), "the archive is deleted once unpacked");
    assert!(!w.dirs.model_part().exists());
    // Without a timing it is not "ready" yet.
    let view = RunView::default();
    assert_eq!(status_of(&w.dirs, Some(&w.plan.asset), &view).state, "paused");
}

#[tokio::test]
async fn a_model_already_on_disk_is_adopted_not_downloaded_and_never_deleted() {
    let runner = runner_archive(&[]);
    let model = payload(150_000);
    let f = files(runner.clone(), vec![0; 10], None).await;
    let w = world(&runner, model.clone(), &f.base);
    fs::create_dir_all(&w.dirs.models).unwrap();
    fs::write(real_model_file(&w), &model).unwrap();
    fs::write(w.dirs.models.join("ggml-base.bin"), "speech").unwrap();
    install(&w, &AtomicBool::new(false)).await.unwrap();
    assert!(f.hits.lock().unwrap().iter().all(|h| h.starts_with("/runner")), "the model was not downloaded again: {:?}", f.hits.lock().unwrap());
    assert!(!read_manifest(&w.dirs).unwrap().model_downloaded);
    // Remove takes the runner and leaves the model, and every other file in that folder, exactly where they were.
    remove_files(&w.dirs, Some(&w.plan.asset)).unwrap();
    assert_eq!(fs::read(real_model_file(&w)).unwrap(), model);
    assert_eq!(fs::read_to_string(w.dirs.models.join("ggml-base.bin")).unwrap(), "speech");
    assert!(!w.dirs.runner().exists() && !w.dirs.manifest().exists());
    assert!(!w.dirs.root.exists(), "the folder is gone when nothing else is in it");
}

#[tokio::test]
async fn a_file_with_the_models_name_that_is_not_the_model_is_left_alone() {
    let runner = runner_archive(&[]);
    let model = payload(120_000);
    let f = files(runner.clone(), model.clone(), None).await;
    let w = world(&runner, model, &f.base);
    fs::create_dir_all(&w.dirs.models).unwrap();
    fs::write(real_model_file(&w), "somebody's own different file").unwrap();
    let err = install(&w, &AtomicBool::new(false)).await.unwrap_err();
    assert!(matches!(err, InstallError::Occupied(_)), "{err}");
    assert_eq!(fs::read_to_string(real_model_file(&w)).unwrap(), "somebody's own different file");
    remove_files(&w.dirs, Some(&w.plan.asset)).unwrap();
    assert_eq!(fs::read_to_string(real_model_file(&w)).unwrap(), "somebody's own different file", "Remove never deletes a file this feature did not download");
}

#[tokio::test]
async fn remove_deletes_what_was_downloaded_and_only_that() {
    let runner = runner_archive(&[]);
    let model = payload(100_000);
    let f = files(runner.clone(), model.clone(), None).await;
    let w = world(&runner, model, &f.base);
    install(&w, &AtomicBool::new(false)).await.unwrap();
    fs::write(w.dirs.models.join("mine.gguf"), "keep").unwrap();
    fs::write(w.dirs.root.join("notes.txt"), "keep").unwrap();
    remove_files(&w.dirs, Some(&w.plan.asset)).unwrap();
    assert!(!real_model_file(&w).exists(), "this feature downloaded it");
    assert!(!w.dirs.runner().exists());
    assert_eq!(fs::read_to_string(w.dirs.models.join("mine.gguf")).unwrap(), "keep");
    assert_eq!(fs::read_to_string(w.dirs.root.join("notes.txt")).unwrap(), "keep", "a stranger's file in the folder keeps the folder");
    assert_eq!(status_of(&w.dirs, Some(&w.plan.asset), &RunView::default()).state, "none");
}

#[tokio::test]
async fn a_dropped_model_download_resumes_from_the_partial_file() {
    let runner = runner_archive(&[]);
    let model = payload(400_000);
    let f = files(runner.clone(), model.clone(), Some(150_000)).await;
    let w = world(&runner, model.clone(), &f.base);
    let err = install(&w, &AtomicBool::new(false)).await.unwrap_err();
    assert_eq!(err.reason(), "network");
    assert!(runner_binary(&w.dirs).is_some(), "the runner was finished and stays");
    let kept = file_len(&w.dirs.model_part()).unwrap();
    assert!(kept > 0 && kept < 400_000);
    // (the real model's size is a constant here, so only the state is asserted, not the percent)
    assert_eq!(status_of(&w.dirs, Some(&w.plan.asset), &RunView::default()).state, "paused");
    install(&w, &AtomicBool::new(false)).await.unwrap();
    assert_eq!(fs::read(real_model_file(&w)).unwrap(), model);
    assert!(f.hits.lock().unwrap().iter().any(|h| h == &format!("/model from {kept}")), "{:?}", f.hits.lock().unwrap());
    assert_eq!(f.hits.lock().unwrap().iter().filter(|h| h.starts_with("/runner")).count(), 1, "the runner was not fetched twice");
}

#[tokio::test]
async fn a_pause_stops_between_chunks_and_keeps_both_partial_files() {
    let runner = runner_archive(&[]);
    let model = payload(300_000);
    let f = files(runner.clone(), model.clone(), None).await;
    let w = world(&runner, model, &f.base);
    let pause = AtomicBool::new(false);
    let err = install_files(&w.dirs, &w.plan, &pause, &roomy, &|n| {
        if n > w.plan.asset.size + 20_000 {
            pause.store(true, Ordering::SeqCst);
        }
    })
    .await
    .unwrap_err();
    assert_eq!(err, InstallError::Paused);
    assert!(file_len(&w.dirs.model_part()).unwrap() > 0);
    pause.store(false, Ordering::SeqCst);
    install(&w, &pause).await.unwrap();
    assert_eq!(fs::read(real_model_file(&w)).unwrap(), w.model);
}

#[tokio::test]
async fn a_wrong_checksum_deletes_the_download() {
    let runner = runner_archive(&[]);
    let model = payload(100_000);
    let f = files(runner.clone(), payload(100_000).into_iter().map(|b| b ^ 1).collect(), None).await;
    let w = world(&runner, model, &f.base);
    let err = install(&w, &AtomicBool::new(false)).await.unwrap_err();
    assert_eq!(err, InstallError::Fetch(FetchError::Checksum));
    assert!(!w.dirs.model_part().exists() && !real_model_file(&w).exists());
    // And a wrong runner archive never gets unpacked.
    let f = files(runner_archive(&[("extra", b"x")]), payload(10), None).await;
    let w = world(&runner, payload(10), &f.base);
    assert_eq!(install(&w, &AtomicBool::new(false)).await.unwrap_err(), InstallError::Fetch(FetchError::Checksum));
    assert!(!w.dirs.runner().exists() && !w.dirs.archive_part(&w.plan.asset).exists());
}

#[tokio::test]
async fn an_archive_entry_that_escapes_stops_the_install_and_leaves_no_runner() {
    let mut out = Vec::new();
    {
        let gz = flate2::write::GzEncoder::new(&mut out, flate2::Compression::fast());
        let mut b = tar::Builder::new(gz);
        for name in [format!("llama-b13056/{}", server()).as_str(), "../../evil"] {
            let mut h = tar::Header::new_gnu();
            h.as_gnu_mut().unwrap().name[..name.len()].copy_from_slice(name.as_bytes());
            h.set_size(1);
            h.set_mode(0o755);
            h.set_cksum();
            b.append(&h, &b"x"[..]).unwrap();
        }
        b.into_inner().unwrap().finish().unwrap();
    }
    let f = files(out.clone(), payload(10), None).await;
    let w = world(&out, payload(10), &f.base);
    let err = install(&w, &AtomicBool::new(false)).await.unwrap_err();
    assert_eq!(err.reason(), "unpack", "{err}");
    assert!(!w.dirs.runner().exists());
    assert!(!w.dirs.root.join("b13056.unpack").exists(), "the half-made folder is removed");
    assert!(!w.tmp.path().join("evil").exists() && !w.dirs.root.join("evil").exists());
}

#[tokio::test]
async fn too_little_disk_space_stops_before_a_byte_is_fetched() {
    let runner = runner_archive(&[]);
    let model = payload(100_000);
    let f = files(runner.clone(), model.clone(), None).await;
    let w = world(&runner, model, &f.base);
    let err = install_files(&w.dirs, &w.plan, &AtomicBool::new(false), &|_| 1000, &|_| {}).await.unwrap_err();
    assert_eq!(err, InstallError::DiskFull);
    assert!(f.hits.lock().unwrap().is_empty());
    // An adopted model needs no room for itself.
    fs::create_dir_all(&w.dirs.models).unwrap();
    fs::write(real_model_file(&w), &w.model).unwrap();
    install(&w, &AtomicBool::new(false)).await.unwrap();
    let _ = std::io::stdout().flush();
}

#[test]
fn the_status_reads_the_disk_and_the_running_install() {
    let t = tempfile::tempdir().unwrap();
    let dirs = Dirs::new(t.path(), t.path().join("models"));
    let asset = catalog::asset_for("macos", "aarch64").unwrap();
    let none = RunView::default();
    assert_eq!(status_of(&dirs, Some(asset), &none).state, "none");
    assert_eq!(status_of(&dirs, None, &none).state, "unsupported");
    fs::create_dir_all(&dirs.models).unwrap();
    fs::write(dirs.model_part(), vec![0u8; 1_048_576 * 3]).unwrap();
    let s = status_of(&dirs, Some(asset), &none);
    assert_eq!((s.state, s.done_mb), ("paused", 3));
    assert_eq!(status_of(&dirs, Some(asset), &RunView { active: true, ..RunView::default() }).state, "downloading");
    assert_eq!(status_of(&dirs, Some(asset), &RunView { active: true, checking: true, ..RunView::default() }).state, "preparing");
    let failed = status_of(&dirs, Some(asset), &RunView { error: Some("network".into()), ..RunView::default() });
    assert_eq!((failed.state, failed.reason.as_deref()), ("failed", Some("network")));
}

#[test]
fn a_model_that_was_already_here_and_nothing_else_of_ours_is_not_installed() {
    let t = tempfile::tempdir().unwrap();
    let dirs = Dirs::new(t.path(), t.path().join("models"));
    let asset = catalog::asset_for("macos", "aarch64").unwrap();
    fs::create_dir_all(&dirs.models).unwrap();
    fs::File::create(dirs.model()).unwrap().set_len(MODEL_SIZE).unwrap();
    let s = status_of(&dirs, Some(asset), &RunView::default());
    assert_eq!((s.state, s.percent, s.done_mb), ("none", 0, 0), "nothing was started here: Download, not Resume");
    // The moment something of ours is on disk next to it, it is a started install.
    fs::create_dir_all(&dirs.root).unwrap();
    fs::write(dirs.archive_part(asset), vec![0u8; 1_048_576]).unwrap();
    assert_eq!(status_of(&dirs, Some(asset), &RunView::default()).state, "paused");
    // And while the install runs, it is running.
    fs::remove_file(dirs.archive_part(asset)).unwrap();
    assert_eq!(status_of(&dirs, Some(asset), &RunView { active: true, ..RunView::default() }).state, "downloading");
}

#[test]
fn the_fit_decides_ready_or_slow() {
    let t = tempfile::tempdir().unwrap();
    let dirs = Dirs::new(t.path(), t.path().join("models"));
    let asset = Asset { name: "t.tar.gz", size: 10, sha256: "x" };
    fs::create_dir_all(dirs.root.join("b13056")).unwrap();
    fs::write(dirs.root.join("b13056/llama-server"), "x").unwrap();
    write_manifest(&dirs, &Manifest { tag: "b13056".into(), binary: "b13056/llama-server".into(), model_downloaded: false }).unwrap();
    fs::create_dir_all(&dirs.models).unwrap();
    let f = fs::File::create(dirs.model()).unwrap();
    f.set_len(MODEL_SIZE).unwrap();
    let view = RunView::default();
    assert_eq!(status_of(&dirs, Some(&asset), &view).state, "paused", "installed but not timed");
    fs::write(dirs.fit(), serde_json::to_vec(&fit::judge(11_000, Some(8_000))).unwrap()).unwrap();
    let s = status_of(&dirs, Some(&asset), &view);
    assert_eq!((s.state, s.fit_ms), ("ready", Some(11_000)));
    fs::write(dirs.fit(), serde_json::to_vec(&fit::judge(21_000, Some(8_000))).unwrap()).unwrap();
    let s = status_of(&dirs, Some(&asset), &view);
    assert_eq!((s.state, s.reason.as_deref()), ("slow", Some("slow")));
    fs::write(dirs.fit(), serde_json::to_vec(&fit::judge(5_000, Some(1_000))).unwrap()).unwrap();
    assert_eq!(status_of(&dirs, Some(&asset), &view).reason.as_deref(), Some("memory"));
}

#[test]
fn every_setting_but_off_may_ask_the_2b() {
    assert!(uses_local(FrontMode::Haiku));
    assert!(uses_local(FrontMode::Both));
    assert!(uses_local(FrontMode::Local));
    assert!(!uses_local(FrontMode::Off));
}
