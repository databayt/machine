//! One IMAP session per mailbox, kept up to a minute idle and reused by the reads (`list`, `read`, `counts`, `folders`):
//! a fresh TLS handshake plus LOGIN costs more than the FETCH it serves. A session that fails is dropped, never put back;
//! a reused one that fails is replaced once and the call retried (the server may have closed it while it sat idle).

use std::{
    collections::HashMap,
    sync::{LazyLock, Mutex, PoisonError},
    time::{Duration, Instant},
};

use futures_util::future::BoxFuture;

use super::{
    model::{Creds, MailError},
    session::{Conn, open},
};

/// A session older than this idle is not reused.
const IDLE: Duration = Duration::from_secs(60);

static POOL: LazyLock<Mutex<HashMap<String, (Conn, Instant)>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

fn key(address: &str) -> String {
    address.to_ascii_lowercase()
}

fn lock() -> std::sync::MutexGuard<'static, HashMap<String, (Conn, Instant)>> {
    POOL.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The idle session for `c`, when there is a fresh one.
fn take(c: &Creds) -> Option<Conn> {
    let mut pool = lock();
    pool.retain(|_, (_, at)| at.elapsed() < IDLE);
    pool.remove(&key(&c.address)).map(|(s, _)| s)
}

fn put(c: &Creds, s: Conn) {
    lock().insert(key(&c.address), (s, Instant::now()));
}

/// Drops a mailbox's idle session (a password change or a disconnect must not leave the old login open).
pub(super) fn forget(address: &str) {
    lock().remove(&key(address));
}

/// Runs `f` on a pooled session (or a new one) and puts the session back when it succeeded. Milliseconds spent
/// opening a session are added to `connect_ms`.
pub(super) async fn with_session<T, F>(c: &Creds, connect_ms: &mut u32, mut f: F) -> Result<T, MailError>
where
    F: for<'a> FnMut(&'a mut Conn) -> BoxFuture<'a, Result<T, MailError>>,
{
    let mut reused = take(c);
    loop {
        let (mut s, was_reused) = if let Some(s) = reused.take() {
            (s, true)
        } else {
            let t = Instant::now();
            let s = open(c).await?;
            *connect_ms = connect_ms.saturating_add(u32::try_from(t.elapsed().as_millis()).unwrap_or(u32::MAX));
            (s, false)
        };
        match f(&mut s).await {
            Ok(v) => {
                put(c, s);
                return Ok(v);
            }
            // The session is dropped (closed) either way; only a stale one earns a second try.
            Err(e) if was_reused && e != MailError::BadPassword => tracing::debug!("mail: pooled session failed ({e}), reopening"),
            Err(e) => return Err(e),
        }
    }
}
