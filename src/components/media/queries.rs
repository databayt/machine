use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{LazyLock, Mutex, PoisonError},
    time::{Duration, Instant},
};

use serde_json::Value;
use walkdir::WalkDir;

use super::{
    manifest::{map_cdn_index, map_manifest},
    types::MediaItem,
};

pub(super) const MANIFEST: &str = "media-manifest.json";
const CDN_INDEX: &str = "https://cdn.databayt.org/video/index.json";
const TTL: Duration = Duration::from_mins(10);
const MAX_DEPTH: usize = 6;

/// The first `media-manifest.json` under `<repo>/src`, skipping dependency and build folders.
pub(super) fn find_manifest(repo_dir: &Path) -> Option<PathBuf> {
    WalkDir::new(repo_dir.join("src"))
        .max_depth(MAX_DEPTH)
        .sort_by_file_name()
        .into_iter()
        .filter_entry(|e| {
            let n = e.file_name().to_string_lossy();
            n != "node_modules" && n != ".next"
        })
        .filter_map(Result::ok)
        .find(|e| e.file_type().is_file() && e.file_name() == MANIFEST)
        .map(walkdir::DirEntry::into_path)
}

/// The manifest's items for `repo` under `root`; nothing when the repo or its manifest is absent.
pub(super) fn load_local(root: &Path, repo: &str) -> Vec<MediaItem> {
    let Some(path) = find_manifest(&root.join(repo)) else {
        return Vec::new();
    };
    std::fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .map(|v| map_manifest(&v))
        .unwrap_or_default()
}

pub(super) async fn load_cdn(repo: &str) -> Vec<MediaItem> {
    let Ok(client) = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .user_agent(concat!("kun-machine/", env!("CARGO_PKG_VERSION")))
        .build()
    else {
        return Vec::new();
    };
    let Ok(res) = client.get(CDN_INDEX).send().await else {
        return Vec::new();
    };
    if !res.status().is_success() {
        return Vec::new();
    }
    res.json::<Value>()
        .await
        .map(|v| map_cdn_index(&v, repo))
        .unwrap_or_default()
}

pub(super) type Cache = HashMap<String, (Instant, Vec<MediaItem>)>;
pub(super) static CACHE: LazyLock<Mutex<Cache>> = LazyLock::new(|| Mutex::new(HashMap::new()));

pub(super) fn cached(repo: &str) -> Option<Vec<MediaItem>> {
    let map = CACHE.lock().unwrap_or_else(PoisonError::into_inner);
    map.get(repo)
        .filter(|(at, _)| at.elapsed() < TTL)
        .map(|(_, items)| items.clone())
}
