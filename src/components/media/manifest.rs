use std::path::Path;

use serde_json::Value;

use super::types::MediaItem;

pub(super) fn text(v: &Value, key: &str) -> String {
    v.get(key)
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string()
}

pub(super) fn dim(v: &Value, key: &str) -> u32 {
    v.get(key)
        .and_then(Value::as_u64)
        .and_then(|n| u32::try_from(n).ok())
        .unwrap_or(0)
}

/// `{"1600": url, "2400": url}` as (width, url), narrowest first.
pub(super) fn renditions(v: &Value, key: &str) -> Vec<(u32, String)> {
    let mut all: Vec<(u32, String)> = v
        .get(key)
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter_map(|(w, u)| Some((w.parse().ok()?, u.as_str()?.to_string())))
        .collect();
    all.sort_by_key(|(w, _)| *w);
    all
}

pub(super) fn lang_of(id: &str, url: &str) -> String {
    let lower = id.to_lowercase();
    for l in ["ar", "en"] {
        if lower.ends_with(&format!("-{l}")) || url.contains(&format!("/{l}/")) {
            return l.to_string();
        }
    }
    String::new()
}

pub(super) fn bilingual(v: &Value, key: &str) -> (String, String) {
    let o = v.get(key);
    let pick = |l: &str| {
        o.and_then(|o| o.get(l))
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string()
    };
    (pick("ar"), pick("en"))
}

pub(super) fn map_entry(id: &str, v: &Value) -> Option<MediaItem> {
    match v.get("kind").and_then(Value::as_str)? {
        "video" => {
            let sources = v.get("sources").and_then(Value::as_array)?;
            let src = |s: &Value| (text(s, "src"), text(s, "type"));
            let url = sources
                .iter()
                .map(src)
                .find(|(_, t)| t.contains("avc1"))
                .or_else(|| sources.first().map(src))
                .map(|(u, _)| u)
                .filter(|u| !u.is_empty())?;
            let (title_ar, title_en) = bilingual(v, "title");
            Some(MediaItem {
                id: id.to_string(),
                kind: "video".into(),
                title_ar,
                title_en,
                thumb: text(v, "poster"),
                lang: lang_of(id, &url),
                url,
                width: dim(v, "width"),
                height: dim(v, "height"),
                duration: v.get("duration").and_then(Value::as_f64).unwrap_or(0.0),
            })
        }
        "image" => {
            // webp renders everywhere; avif is the fallback when a manifest ships only that.
            let mut all = renditions(v, "webp");
            if all.is_empty() {
                all = renditions(v, "avif");
            }
            let thumb = all.first()?.1.clone();
            let url = all.last()?.1.clone();
            let (title_ar, title_en) = bilingual(v, "alt");
            Some(MediaItem {
                id: id.to_string(),
                kind: "image".into(),
                title_ar,
                title_en,
                thumb,
                lang: lang_of(id, &url),
                url,
                width: dim(v, "width"),
                height: dim(v, "height"),
                duration: 0.0,
            })
        }
        _ => None,
    }
}

/// Maps a whole `media-manifest.json` (id → entry); entries of other kinds are skipped.
pub(super) fn map_manifest(manifest: &Value) -> Vec<MediaItem> {
    manifest
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(id, v)| map_entry(id, v))
        .collect()
}

/// The approved videos of `repo` in the produce index (`video/index.json`).
pub(super) fn map_cdn_index(index: &Value, repo: &str) -> Vec<MediaItem> {
    let urls_of = |v: &Value| -> Vec<String> {
        v.get("urls")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
            .filter_map(|(_, u)| u.as_str().map(str::to_string))
            .collect()
    };
    index
        .get("videos")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|v| {
            v.get("approved").and_then(Value::as_bool).unwrap_or(false)
                && text(v, "product").eq_ignore_ascii_case(repo)
        })
        .filter_map(|v| {
            let urls = urls_of(v);
            let url = urls.iter().find(|u| is_mp4(u))?.clone();
            let thumb = urls
                .iter()
                .find(|u| u.contains(".webp") || u.contains(".jpg") || u.contains(".png"))
                .cloned()
                .unwrap_or_default();
            let id = text(v, "id");
            let title = {
                let t = text(v, "title");
                if t.is_empty() { text(v, "feature") } else { t }
            };
            Some(MediaItem {
                lang: lang_of(&id, &url),
                id: format!("cdn:{id}"),
                kind: "video".into(),
                title_ar: title.clone(),
                title_en: title,
                thumb,
                url,
                width: 0,
                height: 0,
                duration: 0.0,
            })
        })
        .collect()
}
pub(super) fn is_mp4(url: &str) -> bool {
    Path::new(url)
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("mp4"))
}
