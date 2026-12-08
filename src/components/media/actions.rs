use std::{sync::PoisonError, time::Instant};

use tauri::{Runtime, ipc::Invoke};

use super::{
    queries::{CACHE, cached, load_cdn, load_local},
    types::{MediaError, MediaItem},
};

pub(super) fn valid_repo(repo: &str) -> bool {
    !repo.is_empty()
        && repo.len() <= 64
        && !repo.starts_with('.')
        && repo
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
}

/// `media_library` — the images and videos of `repo` that can be attached to a message.
#[tauri::command]
async fn media_library(repo: String) -> Result<Vec<MediaItem>, MediaError> {
    if !valid_repo(&repo) {
        return Err(MediaError::BadRepo);
    }
    if let Some(hit) = cached(&repo) {
        return Ok(hit);
    }
    let root = crate::repos::repos_root().map_err(|e| MediaError::Root(e.to_string()))?;
    let name = repo.clone();
    let mut items = tokio::task::spawn_blocking(move || load_local(&root, &name))
        .await
        .unwrap_or_default();
    let known: Vec<String> = items.iter().map(|i| i.url.clone()).collect();
    items.extend(
        load_cdn(&repo)
            .await
            .into_iter()
            .filter(|i| !known.contains(&i.url)),
    );
    CACHE
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .insert(repo, (Instant::now(), items.clone()));
    Ok(items)
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![media_library]
}
