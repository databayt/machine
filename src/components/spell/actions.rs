use tauri::{Runtime, ipc::Invoke};

use super::corrector;

/// `spell_fix` — the fix for one finished word, or nothing. Only a sure fix is returned; the case of the first letter is kept.
#[tauri::command]
async fn spell_fix(word: String) -> Option<String> {
    // The first call builds the index (some hundred ms): off the async executor's threads.
    tauri::async_runtime::spawn_blocking(move || corrector::fix(&word))
        .await
        .ok()
        .flatten()
}

pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![spell_fix]
}
