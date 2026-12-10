//! support/guides — the help-center guides and the videos beside them, read from the hogwarts checkout on this computer.
//!
//! Guides: `~/hogwarts/content/docs-{ar,en}/support/*.mdx` (the frontmatter `title`; the `index` page is skipped). Videos: the
//! entries of kind `video` in `~/hogwarts/src/components/docs/media-manifest.json`, whose ids are `<flow>/<name>` (the flow of a
//! guide is its frontmatter `flow:` and any `<FlowMedia flow="…">` in its body). Their URLs are the CDN's own (`media.ts` writes
//! them into the manifest), so none is built here. Nothing on this computer is an empty answer.

use std::{collections::BTreeMap, fs, path::Path, sync::LazyLock};

use regex::Regex;
use serde_json::Value;

use super::{
    config::MAX_INDEX_BYTES,
    help_types::{HelpGuide, HelpVideo},
    parse::parse_json,
};

const MAX_GUIDE_BYTES: u64 = 256 * 1024;

static FLOW: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"flow="([a-z0-9][a-z0-9-]*)""#).expect("flow pattern"));

/// A frontmatter string value: `title: "Add a student"` → `Add a student`.
fn front(text: &str, key: &str) -> Option<String> {
    let rest = text.strip_prefix("---")?;
    let block = &rest[..rest.find("\n---")?];
    let line = block.lines().find_map(|l| l.strip_prefix(key)?.strip_prefix(':'))?;
    let v = line.trim().trim_matches(['"', '\'']).trim();
    (!v.is_empty()).then(|| v.to_owned())
}

fn flows_of(text: &str) -> Vec<String> {
    let mut out: Vec<String> = front(text, "flow").into_iter().collect();
    out.extend(FLOW.captures_iter(text).map(|c| c[1].to_owned()));
    out.sort();
    out.dedup();
    out
}

fn read_capped(p: &Path, cap: u64) -> Option<String> {
    fs::metadata(p).ok().filter(|m| m.is_file() && m.len() <= cap)?;
    fs::read_to_string(p).ok()
}

/// The manifest's playable videos by id (a missing or broken manifest is none; a video with no https mp4 is left out).
fn manifest_in(home: &Path) -> Vec<(String, Value)> {
    let Some(Value::Object(m)) = read_capped(&home.join("hogwarts/src/components/docs/media-manifest.json"), MAX_INDEX_BYTES).and_then(|t| parse_json(&t)) else { return Vec::new() };
    m.into_iter().filter(|(_, v)| v.get("kind").and_then(Value::as_str) == Some("video") && mp4_of(v).is_some()).collect()
}

struct Page {
    title: String,
    flows: Vec<String>,
}

/// slug -> (en, ar) pages.
fn pages_in(home: &Path) -> BTreeMap<String, [Option<Page>; 2]> {
    let mut out: BTreeMap<String, [Option<Page>; 2]> = BTreeMap::new();
    for (i, lang) in ["en", "ar"].iter().enumerate() {
        let Ok(dir) = fs::read_dir(home.join(format!("hogwarts/content/docs-{lang}/support"))) else { continue };
        for e in dir.flatten() {
            let path = e.path();
            let (Some(slug), Some("mdx")) = (path.file_stem().and_then(|s| s.to_str()), path.extension().and_then(|s| s.to_str())) else { continue };
            if slug == "index" || !slug.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
                continue;
            }
            let Some(text) = read_capped(&path, MAX_GUIDE_BYTES) else { continue };
            out.entry(slug.to_owned()).or_default()[i] = Some(Page { title: front(&text, "title").unwrap_or_else(|| slug.to_owned()), flows: flows_of(&text) });
        }
    }
    out
}

/// The slugs of the guides whose flows start the video `id` (`<flow>/<name>`).
fn guides_of_video(id: &str, pages: &BTreeMap<String, [Option<Page>; 2]>) -> Vec<String> {
    let Some((flow, _)) = id.split_once('/') else { return Vec::new() };
    pages.iter().filter(|(_, p)| p.iter().flatten().any(|pg| pg.flows.iter().any(|f| f == flow))).map(|(s, _)| s.clone()).collect()
}

/// Every support guide, by slug, with the videos its flows have.
#[must_use]
pub fn guides_in(home: &Path) -> Vec<HelpGuide> {
    let videos = manifest_in(home);
    pages_in(home)
        .into_iter()
        .map(|(slug, [en, ar])| {
            let flows: Vec<&String> = en.iter().chain(ar.iter()).flat_map(|p| &p.flows).collect();
            let mut ids: Vec<String> = videos.iter().filter(|(id, _)| id.split_once('/').is_some_and(|(f, _)| flows.iter().any(|x| x.as_str() == f))).map(|(id, _)| id.clone()).collect();
            ids.sort();
            let mut langs = Vec::new();
            if ar.is_some() {
                langs.push("ar".to_owned());
            }
            if en.is_some() {
                langs.push("en".to_owned());
            }
            HelpGuide {
                title_en: en.as_ref().or(ar.as_ref()).map(|p| p.title.clone()).unwrap_or_default(),
                title_ar: ar.as_ref().or(en.as_ref()).map(|p| p.title.clone()).unwrap_or_default(),
                slug,
                langs,
                videos: ids,
            }
        })
        .collect()
}

/// The mp4 a browser plays: the H.264 source, else the last one listed.
fn mp4_of(v: &Value) -> Option<String> {
    let sources = v.get("sources")?.as_array()?;
    let pick = sources.iter().find(|s| s.get("type").and_then(Value::as_str).is_some_and(|t| t.contains("avc1"))).or_else(|| sources.last())?;
    pick.get("src").and_then(Value::as_str).filter(|u| u.starts_with("https://")).map(str::to_owned)
}

/// Every video of the manifest with its poster, mp4 and the guides that show it; ids in order.
#[must_use]
pub fn videos_in(home: &Path) -> Vec<HelpVideo> {
    let pages = pages_in(home);
    let mut out: Vec<HelpVideo> = manifest_in(home)
        .into_iter()
        .filter_map(|(id, v)| {
            let url = mp4_of(&v)?;
            let title = |l: &str| v.get("title").and_then(|t| t.get(l)).and_then(Value::as_str).unwrap_or(&id).to_owned();
            Some(HelpVideo {
                title_en: title("en"),
                title_ar: title("ar"),
                poster: v.get("poster").and_then(Value::as_str).filter(|u| u.starts_with("https://")).map(str::to_owned),
                seconds: v.get("duration").and_then(Value::as_f64),
                guides: guides_of_video(&id, &pages),
                url,
                id,
            })
        })
        .collect();
    out.sort_by(|a, b| a.id.cmp(&b.id));
    out
}
