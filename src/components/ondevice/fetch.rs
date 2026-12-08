//! `ondevice::fetch` — one big file, downloaded so that stopping is cheap: it keeps a `.part`, asks for the rest with a
//! `Range` header, and checks the whole file's sha256 before the name it is called by exists.
//!
//! Unlike `voice::model::ensure`, which deletes its partial file on any error, a pause or a dropped connection keeps the
//! partial file here; only a wrong size or checksum deletes it. The three answers a server may give to a ranged request
//! are all handled: 206 (append), 200 (the server ignored the range: start again) and 416 (the range was not satisfiable:
//! start again).

use std::{
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};

use tokio::io::AsyncWriteExt as _;

use crate::voice::model::sha256_file;

/// A chunk that takes longer than this has stalled; the partial file is kept.
pub const STALL: Duration = Duration::from_secs(60);

/// What to fetch and where it ends up.
pub struct Job<'a> {
    pub url: &'a str,
    /// The partial file: always `<dest>.part` in practice; kept on a pause or a dropped connection.
    pub part: &'a Path,
    pub dest: &'a Path,
    pub size: u64,
    pub sha256: &'a str,
}

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum FetchError {
    #[error("paused")]
    Paused,
    #[error("the connection dropped: {0}")]
    Network(String),
    #[error("the server answered {0}")]
    Status(u16),
    #[error("the file did not match its checksum and was deleted")]
    Checksum,
    #[error("disk error: {0}")]
    Disk(String),
}

fn disk(e: &std::io::Error) -> FetchError {
    FetchError::Disk(e.to_string())
}

/// The start offset of a `Content-Range: bytes 100-199/1000` header.
fn range_start(v: &str) -> Option<u64> {
    v.strip_prefix("bytes ")?.split('-').next()?.trim().parse().ok()
}

/// Downloads `job`. `progress` gets the bytes the partial file holds, now and after every chunk (so a resumed download
/// starts from where it was). `pause` is read between chunks.
///
/// # Errors
/// `Paused` and `Network` keep the partial file; `Checksum` deletes it; `Status` and `Disk` leave it as it was.
pub async fn fetch(job: &Job<'_>, pause: &AtomicBool, progress: &(dyn Fn(u64) + Send + Sync), stall: Duration) -> Result<(), FetchError> {
    let client = reqwest::Client::builder().connect_timeout(Duration::from_secs(15)).build().map_err(|e| FetchError::Network(e.to_string()))?;
    if let Some(dir) = job.part.parent() {
        tokio::fs::create_dir_all(dir).await.map_err(|e| disk(&e))?;
    }
    let mut have = tokio::fs::metadata(job.part).await.map_or(0, |m| m.len());
    if have > job.size {
        let _ = tokio::fs::remove_file(job.part).await;
        have = 0;
    }
    let mut restarted = false;
    while have < job.size {
        progress(have);
        let mut req = client.get(job.url);
        if have > 0 {
            req = req.header(reqwest::header::RANGE, format!("bytes={have}-"));
        }
        let mut resp = req.send().await.map_err(|e| FetchError::Network(e.to_string()))?;
        let status = resp.status().as_u16();
        let append = match status {
            206 => {
                let at = resp.headers().get(reqwest::header::CONTENT_RANGE).and_then(|v| v.to_str().ok()).and_then(range_start);
                if at != Some(have) {
                    // Not the piece asked for: nothing here can be trusted to line up.
                    let _ = tokio::fs::remove_file(job.part).await;
                    have = 0;
                    if std::mem::replace(&mut restarted, true) {
                        return Err(FetchError::Status(206));
                    }
                    continue;
                }
                true
            }
            200 => false,
            416 if have > 0 && !restarted => {
                let _ = tokio::fs::remove_file(job.part).await;
                have = 0;
                restarted = true;
                continue;
            }
            other => return Err(FetchError::Status(other)),
        };
        if !append {
            have = 0;
        }
        let mut file = tokio::fs::OpenOptions::new().create(true).write(true).append(append).truncate(!append).open(job.part).await.map_err(|e| disk(&e))?;
        loop {
            if pause.load(Ordering::SeqCst) {
                file.flush().await.map_err(|e| disk(&e))?;
                return Err(FetchError::Paused);
            }
            let chunk = match tokio::time::timeout(stall, resp.chunk()).await {
                Err(_) => {
                    let _ = file.flush().await;
                    return Err(FetchError::Network("the download stalled".into()));
                }
                Ok(Err(e)) => {
                    let _ = file.flush().await;
                    return Err(FetchError::Network(e.to_string()));
                }
                Ok(Ok(c)) => c,
            };
            let Some(chunk) = chunk else { break };
            file.write_all(&chunk).await.map_err(|e| disk(&e))?;
            have += chunk.len() as u64;
            progress(have);
        }
        file.flush().await.map_err(|e| disk(&e))?;
        drop(file);
        // A clean end that is short is a dropped connection too: the partial file stays.
        let len = tokio::fs::metadata(job.part).await.map_or(0, |m| m.len());
        if len < job.size {
            return Err(FetchError::Network("the connection closed early".into()));
        }
        let _ = len;
        break;
    }
    let len = tokio::fs::metadata(job.part).await.map_err(|e| disk(&e))?.len();
    let sum = {
        let part = job.part.to_owned();
        tokio::task::spawn_blocking(move || sha256_file(&part).map_err(|e| e.to_string())).await.map_err(|e| FetchError::Disk(e.to_string()))?
    };
    if len != job.size || !sum.is_ok_and(|s| s == job.sha256) {
        let _ = tokio::fs::remove_file(job.part).await;
        return Err(FetchError::Checksum);
    }
    tokio::fs::rename(job.part, job.dest).await.map_err(|e| disk(&e))?;
    Ok(())
}

/// Whether `free` bytes are enough for `need` more bytes and a margin to work in.
#[must_use]
pub const fn has_room(free: u64, need: u64, margin: u64) -> bool {
    free >= need.saturating_add(margin)
}

#[cfg(test)]
#[path = "fetch_test.rs"]
mod tests;
