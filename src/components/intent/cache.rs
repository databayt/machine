use std::sync::{Arc, Mutex, PoisonError, atomic::{AtomicBool, Ordering}};

use super::{index::Index, types::IntentError};

static INDEX: Mutex<Option<Arc<Index>>> = Mutex::new(None);

static REBUILDING: AtomicBool = AtomicBool::new(false);

/// The shared index. The first caller waits for it; later an old one is served while a new one is built behind it, so
/// typing never pauses for a rebuild. Blocking: call off the async workers.
pub(super) fn current() -> Arc<Index> {
    let mut slot = INDEX.lock().unwrap_or_else(PoisonError::into_inner);
    let Some(have) = slot.as_ref().map(Arc::clone) else {
        let first = Arc::new(Index::from_disk());
        *slot = Some(Arc::clone(&first));
        return first;
    };
    drop(slot);
    if have.stale() && !REBUILDING.swap(true, Ordering::SeqCst) {
        let started = std::thread::Builder::new().name("intent-index".to_owned()).spawn(|| {
            let fresh = Arc::new(Index::from_disk());
            *INDEX.lock().unwrap_or_else(PoisonError::into_inner) = Some(fresh);
            REBUILDING.store(false, Ordering::SeqCst);
        });
        if started.is_err() {
            REBUILDING.store(false, Ordering::SeqCst);
        }
    }
    have
}

/// Runs blocking work (the index build, the fold) off the async workers.
pub(super) async fn off_thread<T: Send + 'static>(f: impl FnOnce() -> Result<T, IntentError> + Send + 'static) -> Result<T, IntentError> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| IntentError::Io(e.to_string()))?
}
