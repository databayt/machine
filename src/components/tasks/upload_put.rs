use std::{path::Path, sync::{Arc, Mutex, PoisonError}, time::Duration};

use futures_util::stream;
use reqwest::{Body, header};
use sha2::{Digest, Sha256};
use tokio::io::AsyncReadExt;

use super::{TaskError, upload_types::UploadTarget};

/// How much of a file is read at a time.
const CHUNK: usize = 256 * 1024;

/// A single upload may run this long (a film's footage is large).
const PUT_TIMEOUT: Duration = Duration::from_hours(6);

/// A link a file may be `PUT` to: https, or a loopback address (tests, a local object store).
pub(super) fn put_url_ok(u: &str) -> bool {
    u.starts_with("https://") || u.starts_with("http://127.0.0.1") || u.starts_with("http://localhost")
}

pub(super) fn hex(bytes: &[u8]) -> String {
    use std::fmt::Write as _;
    bytes.iter().fold(String::new(), |mut s, b| {
        let _ = write!(s, "{b:02x}");
        s
    })
}

struct Reading {
    file: tokio::fs::File,
    hasher: Arc<Mutex<Sha256>>,
    sent: u64,
    last: u64,
    total: u64,
    progress: Arc<dyn Fn(u64) + Send + Sync>,
}

/// Streams one file to its presigned link, hashing as it goes, and returns its sha256 (hex).
/// `progress` is called with the bytes sent, about once per percent and at the end.
///
/// # Errors
/// [`TaskError::Local`] when the file cannot be read or the link refuses (the status and the start
/// of its answer are in the message).
pub async fn put_file(
    client: &reqwest::Client,
    target: &UploadTarget,
    path: &Path,
    size: u64,
    progress: Arc<dyn Fn(u64) + Send + Sync>,
) -> Result<String, TaskError> {
    let local = |e: String| TaskError::Local(e);
    if !put_url_ok(&target.put_url) {
        return Err(local("the upload link is not https".to_owned()));
    }
    let file = tokio::fs::File::open(path).await.map_err(|e| local(format!("could not read {}: {e}", target.name)))?;
    let hasher = Arc::new(Mutex::new(Sha256::new()));
    let state = Reading { file, hasher: hasher.clone(), sent: 0, last: 0, total: size, progress };
    let step = (size / 100).max(CHUNK as u64);
    let body = Body::wrap_stream(stream::unfold(state, move |mut st| async move {
        let mut buf = vec![0u8; CHUNK];
        match st.file.read(&mut buf).await {
            Ok(0) => None,
            Ok(n) => {
                buf.truncate(n);
                st.hasher.lock().unwrap_or_else(PoisonError::into_inner).update(&buf);
                st.sent += n as u64;
                if st.sent - st.last >= step || st.sent >= st.total {
                    st.last = st.sent;
                    (st.progress)(st.sent);
                }
                Some((Ok::<Vec<u8>, std::io::Error>(buf), st))
            }
            Err(e) => Some((Err(e), st)),
        }
    }));
    let res = client
        .put(&target.put_url)
        .header(header::CONTENT_TYPE, &target.content_type)
        .header(header::CONTENT_LENGTH, size)
        .timeout(PUT_TIMEOUT)
        .body(body)
        .send()
        .await
        .map_err(|e| local(format!("upload of {} failed: {}", target.name, e.without_url())))?;
    let status = res.status();
    if !status.is_success() {
        let text = res.text().await.unwrap_or_default();
        let snippet: String = text.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(300).collect();
        return Err(local(format!("the upload of {} was refused ({}): {snippet}", target.name, status.as_u16())));
    }
    let digest = hasher.lock().unwrap_or_else(PoisonError::into_inner).clone().finalize();
    Ok(hex(&digest))
}

/// The plain HTTP client for presigned links: no token, no redirects.
///
/// # Errors
/// When the client cannot be built.
pub fn put_client() -> Result<reqwest::Client, TaskError> {
    reqwest::Client::builder()
        .user_agent(concat!("kun-machine/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| TaskError::Local(e.to_string()))
}
