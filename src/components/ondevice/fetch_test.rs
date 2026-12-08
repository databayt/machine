use std::fmt::Write as _;
use std::{path::PathBuf, sync::{Arc, Mutex, atomic::AtomicU64}};

use sha2::{Digest, Sha256};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
};

use super::*;
use crate::voice::model::hex;

/// How the test server misbehaves.
#[derive(Clone, Default)]
struct Plan {
    /// The first connection ends after this many body bytes (the headers promised all of it).
    drop_first_after: Option<usize>,
    /// Answers 200 with the whole file whatever `Range` says.
    ignore_range: bool,
    /// Answers 416 to any `Range`.
    range_416: bool,
    /// Sends the headers and then nothing.
    hang: bool,
    status: Option<u16>,
}

struct Server {
    url: String,
    ranges: Arc<Mutex<Vec<Option<String>>>>,
}

fn payload(n: usize) -> Vec<u8> {
    (0..n).map(|i| u8::try_from((i * 31 + i / 7) % 251).unwrap()).collect()
}

fn sha(b: &[u8]) -> String {
    hex(&Sha256::digest(b))
}

async fn serve(body: Vec<u8>, plan: Plan) -> Server {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/file.bin", listener.local_addr().unwrap());
    let ranges = Arc::new(Mutex::new(Vec::new()));
    let seen = Arc::clone(&ranges);
    let count = Arc::new(AtomicU64::new(0));
    tokio::spawn(async move {
        loop {
            let Ok((mut sock, _)) = listener.accept().await else { return };
            let (body, plan, seen, nth) = (body.clone(), plan.clone(), Arc::clone(&seen), count.fetch_add(1, Ordering::SeqCst));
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
                let range = head.lines().find_map(|l| l.to_ascii_lowercase().strip_prefix("range: bytes=").map(|r| r.trim_end_matches('-').to_owned()));
                seen.lock().unwrap().push(range.clone());
                if let Some(code) = plan.status {
                    let _ = sock.write_all(format!("HTTP/1.1 {code} X\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").as_bytes()).await;
                    return;
                }
                let start = if plan.ignore_range { None } else { range.as_deref().and_then(|r| r.parse::<usize>().ok()) };
                if plan.range_416 && start.is_some() {
                    let _ = sock.write_all(b"HTTP/1.1 416 Range Not Satisfiable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").await;
                    return;
                }
                let (code, from) = start.map_or(("200 OK", 0), |s| ("206 Partial Content", s));
                let rest = &body[from..];
                let mut h = format!("HTTP/1.1 {code}\r\nContent-Length: {}\r\nConnection: close\r\n", rest.len());
                if from > 0 {
                    let _ = write!(h, "Content-Range: bytes {from}-{}/{}\r\n", body.len() - 1, body.len());
                }
                let _ = sock.write_all(format!("{h}\r\n").as_bytes()).await;
                if plan.hang {
                    tokio::time::sleep(Duration::from_secs(30)).await;
                    return;
                }
                let cut = if nth == 0 { plan.drop_first_after.map_or(rest.len(), |n| n.min(rest.len())) } else { rest.len() };
                for piece in rest[..cut].chunks(16 * 1024) {
                    if sock.write_all(piece).await.is_err() {
                        return;
                    }
                    tokio::time::sleep(Duration::from_millis(2)).await;
                }
                let _ = sock.shutdown().await;
            });
        }
    });
    Server { url, ranges }
}

struct Dir {
    _t: tempfile::TempDir,
    part: PathBuf,
    dest: PathBuf,
}

fn dir() -> Dir {
    let t = tempfile::tempdir().unwrap();
    Dir { part: t.path().join("m.gguf.part"), dest: t.path().join("m.gguf"), _t: t }
}

async fn run(url: &str, d: &Dir, body: &[u8], sum: &str, pause: &AtomicBool, progress: &(dyn Fn(u64) + Send + Sync)) -> Result<(), FetchError> {
    let job = Job { url, part: &d.part, dest: &d.dest, size: body.len() as u64, sha256: sum };
    fetch(&job, pause, progress, Duration::from_secs(5)).await
}

#[tokio::test]
async fn a_whole_download_checks_its_sum_and_takes_its_name() {
    let body = payload(300_000);
    let srv = serve(body.clone(), Plan::default()).await;
    let d = dir();
    let top = AtomicU64::new(0);
    run(&srv.url, &d, &body, &sha(&body), &AtomicBool::new(false), &|n| top.store(n, Ordering::SeqCst)).await.unwrap();
    assert_eq!(std::fs::read(&d.dest).unwrap(), body);
    assert!(!d.part.exists(), "the partial file is renamed, not copied");
    assert_eq!(top.load(Ordering::SeqCst), body.len() as u64);
    assert_eq!(srv.ranges.lock().unwrap().as_slice(), [None], "no range asked for a fresh download");
}

#[tokio::test]
async fn a_dropped_connection_keeps_the_partial_file_and_the_next_try_resumes_it() {
    let body = payload(300_000);
    let srv = serve(body.clone(), Plan { drop_first_after: Some(100_000), ..Plan::default() }).await;
    let d = dir();
    let err = run(&srv.url, &d, &body, &sha(&body), &AtomicBool::new(false), &|_| {}).await.unwrap_err();
    assert!(matches!(err, FetchError::Network(_)), "{err}");
    let kept = std::fs::metadata(&d.part).unwrap().len();
    assert!(kept > 0 && kept <= 100_000, "the bytes that arrived are kept: {kept}");
    assert!(!d.dest.exists());
    let first = Mutex::new(None);
    run(&srv.url, &d, &body, &sha(&body), &AtomicBool::new(false), &|n| {
        first.lock().unwrap().get_or_insert(n);
    })
    .await
    .unwrap();
    assert_eq!(std::fs::read(&d.dest).unwrap(), body, "the pieces make the same file");
    assert_eq!(*first.lock().unwrap(), Some(kept), "progress starts from the partial file");
    assert_eq!(srv.ranges.lock().unwrap().last().unwrap().as_deref(), Some(kept.to_string().as_str()), "the rest was asked for with a Range header");
}

#[tokio::test]
async fn a_pause_keeps_the_partial_file_and_resume_finishes_it() {
    let body = payload(400_000);
    let srv = serve(body.clone(), Plan::default()).await;
    let d = dir();
    let pause = AtomicBool::new(false);
    let err = run(&srv.url, &d, &body, &sha(&body), &pause, &|n| {
        if n > 50_000 {
            pause.store(true, Ordering::SeqCst);
        }
    })
    .await
    .unwrap_err();
    assert_eq!(err, FetchError::Paused);
    let kept = std::fs::metadata(&d.part).unwrap().len();
    assert!(kept > 50_000 && kept < body.len() as u64);
    pause.store(false, Ordering::SeqCst);
    run(&srv.url, &d, &body, &sha(&body), &pause, &|_| {}).await.unwrap();
    assert_eq!(std::fs::read(&d.dest).unwrap(), body);
}

#[tokio::test]
async fn a_wrong_checksum_deletes_the_file_and_never_creates_the_name() {
    let body = payload(100_000);
    let srv = serve(body.clone(), Plan::default()).await;
    let d = dir();
    let err = run(&srv.url, &d, &body, &"0".repeat(64), &AtomicBool::new(false), &|_| {}).await.unwrap_err();
    assert_eq!(err, FetchError::Checksum);
    assert!(!d.part.exists(), "a bad file is not kept to be resumed");
    assert!(!d.dest.exists());
}

#[tokio::test]
async fn a_server_that_ignores_the_range_or_refuses_it_starts_the_file_again() {
    for plan in [Plan { ignore_range: true, ..Plan::default() }, Plan { range_416: true, ..Plan::default() }] {
        let body = payload(150_000);
        let srv = serve(body.clone(), plan).await;
        let d = dir();
        std::fs::write(&d.part, &body[..60_000]).unwrap();
        run(&srv.url, &d, &body, &sha(&body), &AtomicBool::new(false), &|_| {}).await.unwrap();
        assert_eq!(std::fs::read(&d.dest).unwrap(), body);
    }
}

#[tokio::test]
async fn a_partial_file_longer_than_the_file_is_thrown_away() {
    let body = payload(50_000);
    let srv = serve(body.clone(), Plan::default()).await;
    let d = dir();
    std::fs::write(&d.part, payload(90_000)).unwrap();
    run(&srv.url, &d, &body, &sha(&body), &AtomicBool::new(false), &|_| {}).await.unwrap();
    assert_eq!(std::fs::read(&d.dest).unwrap(), body);
}

#[tokio::test]
async fn a_refusal_or_a_stall_is_an_error_that_leaves_things_as_they_were() {
    let body = payload(10_000);
    let srv = serve(body.clone(), Plan { status: Some(404), ..Plan::default() }).await;
    let d = dir();
    assert_eq!(run(&srv.url, &d, &body, &sha(&body), &AtomicBool::new(false), &|_| {}).await.unwrap_err(), FetchError::Status(404));
    assert!(!d.part.exists());
    let srv = serve(body.clone(), Plan { hang: true, ..Plan::default() }).await;
    let job = Job { url: &srv.url, part: &d.part, dest: &d.dest, size: body.len() as u64, sha256: &sha(&body) };
    let err = fetch(&job, &AtomicBool::new(false), &|_| {}, Duration::from_millis(300)).await.unwrap_err();
    assert!(matches!(err, FetchError::Network(_)), "{err}");
}

#[test]
fn the_range_header_is_read_and_room_is_counted() {
    assert_eq!(range_start("bytes 100-199/1000"), Some(100));
    assert_eq!(range_start("bytes */1000"), None);
    assert_eq!(range_start("items 1-2/3"), None);
    assert!(has_room(2_000, 1_000, 1_000));
    assert!(!has_room(1_999, 1_000, 1_000));
    assert!(!has_room(10, u64::MAX, 5), "no overflow");
}
