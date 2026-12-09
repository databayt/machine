use std::{
    fs,
    path::{Path, PathBuf},
};

use serde_json::{Value, json};

use super::produce::json_of;

/// Where the films live: `PRODUCE_HOME`, else `~/media/_projects`.
pub(super) fn projects_root(home: &Path) -> PathBuf {
    match std::env::var_os("PRODUCE_HOME") {
        Some(p) if !p.is_empty() => PathBuf::from(p),
        _ => home.join("media/_projects"),
    }
}

/// Reads a JSON file when it exists and sits under `home`.
fn read_json_under(path: &Path, home: &Path) -> Option<Value> {
    let real = path.canonicalize().ok()?;
    if !real.starts_with(home.canonicalize().ok()?) || !real.is_file() {
        return None;
    }
    serde_json::from_str(&fs::read_to_string(real).ok()?).ok()
}

/// A path the status JSON names for one of the two files (several spellings are tried), else the default under the film's folder.
fn file_of(status: Option<&Value>, keys: &[&str], default: &Path, home: &Path) -> PathBuf {
    let named = status.and_then(|s| {
        keys.iter().find_map(|k| {
            let raw = s.get(*k).or_else(|| s.get("paths").and_then(|p| p.get(*k)))?.as_str()?;
            Some(raw.strip_prefix("~/").map_or_else(|| PathBuf::from(raw), |r| home.join(r)))
        })
    });
    named.filter(|p| p.is_absolute()).unwrap_or_else(|| default.to_path_buf())
}

/// The status of one film plus the two files the Scenes tab reads. Pure over its inputs.
#[must_use]
pub fn status_in(stdout: &str, id: &str, home: &Path, root: &Path) -> Value {
    let status = json_of(stdout).filter(Value::is_object);
    let dir = root.join(id);
    let shot = file_of(status.as_ref(), &["shotList", "shot_list", "shotListPath"], &dir.join("04-storyboard/shot-list.json"), home);
    let manifest = file_of(status.as_ref(), &["assetManifest", "asset_manifest", "assetManifestPath"], &dir.join("05-assets/asset-manifest.json"), home);
    json!({
        "status": status,
        "shotList": read_json_under(&shot, home),
        "assetManifest": read_json_under(&manifest, home),
    })
}
