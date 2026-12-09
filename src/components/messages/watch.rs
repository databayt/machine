//! New-mail watcher: one IMAP IDLE connection per connected mailbox, started and stopped by a
//! supervisor that looks at the credential store every minute (connect starts it, disconnect ends it).
//! New mail becomes the Tauri event `mail:new` (`{ "address": … }`); the sidebar dot and the open
//! list listen. When a server has no IDLE, or the connection keeps dropping, the watcher polls
//! `STATUS` every two minutes instead and emits when the unseen count rises: the old poll, kept as
//! the fallback. Nothing here logs an address or a message.

use std::{
    collections::HashSet,
    sync::{LazyLock, Mutex, OnceLock},
    time::Duration,
};

use async_imap::extensions::idle::IdleResponse;
use tokio::time::sleep;

use super::{
    imap::{RealImap, bounded, command_error, open},
    model::{Creds, MAILBOXES, MailError},
    service::{self, Imap as _},
};
use crate::profile::OsStore;

/// The event the page listens for.
pub const EVENT: &str = "mail:new";

/// IDLE is re-issued this often (servers drop silent connections; RFC 2177 says 29 minutes at most).
const IDLE_SECS: u64 = 9 * 60;
/// How often the supervisor looks for a mailbox without a watcher.
const SUPERVISE_SECS: u64 = 60;
/// The polling fallback's period, and how long it runs before IDLE is tried again.
const POLL_SECS: u64 = 120;
const POLL_ROUNDS: u32 = 5;

type Emit = Box<dyn Fn(&str, serde_json::Value) + Send + Sync>;

static EMIT: OnceLock<Emit> = OnceLock::new();
static RUNNING: LazyLock<Mutex<HashSet<String>>> = LazyLock::new(|| Mutex::new(HashSet::new()));

/// Installs how events reach the page (the plugin's setup calls this once).
pub fn set_emitter(f: impl Fn(&str, serde_json::Value) + Send + Sync + 'static) {
    let _ = EMIT.set(Box::new(f));
}

fn emit(address: &str) {
    if let Some(f) = EMIT.get() {
        f(EVENT, serde_json::json!({ "address": address }));
    }
}

/// How long to wait after the `n`th failure in a row: 15 s, doubling, never over 10 minutes.
#[must_use]
pub fn backoff(failures: u32) -> Duration {
    Duration::from_secs((15u64 << failures.min(6)).min(600))
}

/// Whether a server's unseen count going from `before` to `now` is news.
#[must_use]
pub fn is_news(before: Option<u32>, now: u32) -> bool {
    before.is_some_and(|b| now > b)
}

/// How an IDLE session ended.
enum Ended {
    /// No IDLE capability: poll instead.
    Unsupported,
}

/// One IDLE connection until it fails (`Err`) or the server cannot IDLE (`Ok(Unsupported)`). The
/// mailbox's credentials are looked at again between rounds, so a disconnect ends it.
async fn idle_session(c: &Creds) -> Result<Ended, MailError> {
    let mut s = bounded(open(c)).await?;
    if !s.capabilities().await.map_err(|e| command_error(&e))?.has_str("IDLE") {
        let _ = s.logout().await;
        return Ok(Ended::Unsupported);
    }
    s.examine("INBOX").await.map_err(|e| command_error(&e))?;
    loop {
        let mut handle = s.idle();
        handle.init().await.map_err(|e| command_error(&e))?;
        let (wait, _stop) = handle.wait_with_timeout(Duration::from_secs(IDLE_SECS));
        let res = wait.await.map_err(|e| command_error(&e))?;
        s = handle.done().await.map_err(|e| command_error(&e))?;
        if matches!(res, IdleResponse::NewData(_)) {
            emit(&c.address);
        }
        if service::creds(&OsStore, &c.address).is_err() {
            let _ = s.logout().await;
            return Err(MailError::NotConnected);
        }
    }
}

/// The polling fallback: `STATUS` every two minutes for a while.
async fn poll_rounds(c: &Creds) {
    let mut last: Option<u32> = None;
    for _ in 0..POLL_ROUNDS {
        if service::creds(&OsStore, &c.address).is_err() {
            return;
        }
        if let Ok(n) = RealImap.unseen(c).await {
            if is_news(last, n) {
                emit(&c.address);
            }
            last = Some(n);
        }
        sleep(Duration::from_secs(POLL_SECS)).await;
    }
}

/// Watches one mailbox until it is disconnected.
async fn watch(address: String) {
    let mut failures = 0u32;
    while let Ok(c) = service::creds(&OsStore, &address) {
        match idle_session(&c).await {
            Ok(Ended::Unsupported) => {
                failures = 0;
                poll_rounds(&c).await;
            }
            Err(MailError::NotConnected) => break,
            Err(_) => {
                failures += 1;
                // A connection that keeps dropping is polled for a while rather than hammered.
                if failures >= 3 {
                    poll_rounds(&c).await;
                    failures = 0;
                } else {
                    sleep(backoff(failures)).await;
                }
            }
        }
    }
    if let Ok(mut r) = RUNNING.lock() {
        r.remove(&address);
    }
}

/// Starts a watcher for each connected mailbox that has none. Runs forever.
pub async fn supervise() {
    loop {
        for m in &MAILBOXES {
            if service::creds(&OsStore, m.address).is_err() {
                continue;
            }
            let fresh = RUNNING.lock().is_ok_and(|mut r| r.insert(m.address.to_owned()));
            if fresh {
                tauri::async_runtime::spawn(watch(m.address.to_owned()));
            }
        }
        sleep(Duration::from_secs(SUPERVISE_SECS)).await;
    }
}
