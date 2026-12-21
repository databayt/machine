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

/// `words` — every word the bundled lists hold, one per line: the page never changes one of these while it is typed.
#[tauri::command]
async fn words() -> String {
    tauri::async_runtime::spawn_blocking(|| corrector::real_words().join("\n")).await.unwrap_or_default()
}

pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![spell_fix, words]
}
