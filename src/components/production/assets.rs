use std::{
    collections::HashMap,
    fmt::Write as _,
    fs,
    path::Path,
    sync::{LazyLock, Mutex},
};

use serde_json::{Value, json};

use super::{config::MAX_THUMB_BYTES, types::ProductionError};
use crate::pack;

pub(super) static BRANDS: LazyLock<Mutex<HashMap<String, Value>>> = LazyLock::new(Mutex::default);

/// The brand's on-screen kit from `brand-kit.json`: `{ identity, logo, logoData, fonts, palette, voice }`.
/// The logo is looked up under kun's checkout first (where the marks live), then under the brand's repo.
///
/// # Errors
/// On a bad identity, or a kit that does not name it.
pub fn brand_in(kun: &Path, home: &Path, identity: &str) -> Result<Value, ProductionError> {
    if !pack::valid_name(identity) {
        return Err(ProductionError::Bad("identity is invalid".to_owned()));
    }
    let raw = fs::read_to_string(kun.join("content/media/brand-kit.json")).map_err(|e| ProductionError::Run(format!("brand-kit.json: {e}")))?;
    let kit: Value = serde_json::from_str(&raw).map_err(|e| ProductionError::Run(format!("brand-kit.json: {e}")))?;
    let entry = kit
        .get("production")
        .and_then(|p| p.get(identity))
        .filter(|e| e.is_object())
        .ok_or_else(|| ProductionError::Run(format!("no brand `{identity}` in the kit")))?;
    let repo = entry.get("repo").and_then(Value::as_str).unwrap_or_default();
    let logo_rel = entry.get("logo").and_then(Value::as_str).unwrap_or_default();
    let logo = (!logo_rel.is_empty() && !logo_rel.starts_with('/') && !logo_rel.contains(".."))
        .then(|| {
            let mut roots = vec![kun.to_path_buf()];
            if pack::valid_name(repo) {
                roots.push(home.join(repo));
            }
            roots.into_iter().map(|r| r.join(logo_rel)).find(|p| p.is_file())
        })
        .flatten();
    let logo_data = logo.as_deref().and_then(|p| thumb_of(p, home));
    let palette: serde_json::Map<String, Value> = entry
        .get("video")
        .and_then(Value::as_object)
        .map(|o| o.iter().filter(|(_, v)| v.as_str().is_some_and(|s| s.starts_with('#'))).map(|(k, v)| (k.clone(), v.clone())).collect())
        .unwrap_or_default();
    Ok(json!({
        "identity": identity,
        "status": entry.get("status").cloned().unwrap_or(Value::Null),
        "logo": logo.map(|p| p.display().to_string()),
        "logoData": logo_data,
        "fonts": entry.get("fonts").cloned().unwrap_or_else(|| json!({})),
        "palette": palette,
        "voice": entry.get("voice").cloned().unwrap_or(Value::Null),
    }))
}

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/// Standard base64, padded.
#[must_use]
pub fn base64(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let n = (u32::from(chunk[0]) << 16) | (u32::from(*chunk.get(1).unwrap_or(&0)) << 8) | u32::from(*chunk.get(2).unwrap_or(&0));
        for i in 0..4 {
            if i <= chunk.len() {
                out.push(B64[(n >> (18 - 6 * i) & 63) as usize] as char);
            } else {
                out.push('=');
            }
        }
    }
    out
}

fn mime_of(path: &Path) -> Option<&'static str> {
    match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        "gif" => Some("image/gif"),
        "svg" => Some("image/svg+xml"),
        _ => None,
    }
}

/// An image under `home` as a data URL; `None` for anything else or a file over [`MAX_THUMB_BYTES`].
#[must_use]
pub fn thumb_of(path: &Path, home: &Path) -> Option<String> {
    let real = path.canonicalize().ok()?;
    if !real.starts_with(home.canonicalize().ok()?) {
        return None;
    }
    let mime = mime_of(&real)?;
    let meta = fs::metadata(&real).ok()?;
    if !meta.is_file() || meta.len() > MAX_THUMB_BYTES {
        return None;
    }
    let bytes = fs::read(&real).ok()?;
    let mut url = String::from("data:");
    let _ = write!(url, "{mime};base64,{}", base64(&bytes));
    Some(url)
}

/// Which of `paths` are files under `home` (same order), for the Scenes tab's "missing" mark.
#[must_use]
pub fn exist_in(paths: &[String], home: &Path) -> Vec<bool> {
    let home = home.canonicalize().ok();
    paths
        .iter()
        .map(|p| {
            let real = Path::new(p).canonicalize().ok();
            matches!((&real, &home), (Some(r), Some(h)) if r.starts_with(h) && r.is_file())
        })
        .collect()
}
