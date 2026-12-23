use std::{fs, path::Path};

use serde::Deserialize;
use serde_json::Value;

use crate::driver::DriverKind;

use super::{
    config::{MAX_LINE_CHARS, MAX_LIST, MAX_TIMEOUT_SECS, MIN_TIMEOUT_SECS},
    folder::item_names,
    guest,
    formulas::parse_formula,
    health,
    lanes::{parse_run, read_lanes},
    paths::valid_name,
    routes::{parse_routes, valid_route_id},
    station,
    types::{DataClass, Keywords, PackError, PackInfo, PackMeta, QuickAction, Sub},
};

#[derive(Debug, Default, Deserialize)]
struct RawSub {
    #[serde(default)]
    name: String,
    /// Text, or `{ar, en}` as a repo's own pack writes it.
    #[serde(default)]
    title: Value,
    #[serde(default)]
    title_ar: Option<String>,
    #[serde(default)]
    default: bool,
    #[serde(default)]
    agent: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
struct RawQuick {
    #[serde(default)]
    id: Option<String>,
    #[serde(default)]
    label_ar: String,
    #[serde(default)]
    label_en: String,
    #[serde(default)]
    prompt: String,
    #[serde(default)]
    description_en: String,
    #[serde(default)]
    description_ar: String,
    #[serde(default)]
    repos: Vec<String>,
    #[serde(default)]
    route: Option<String>,
    #[serde(default)]
    subs: Vec<String>,
    #[serde(default)]
    blocks: Vec<String>,
    #[serde(default)]
    triggers: Vec<String>,
}

#[derive(Debug, Default, Deserialize)]
pub(super) struct RawPack {
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    title: Value,
    #[serde(default)]
    title_ar: Option<String>,
    #[serde(default)]
    pub(super) items: Vec<Value>,
    #[serde(default, rename = "defaultDriver")]
    default_driver: Option<DriverKind>,
    #[serde(default, rename = "quickActions")]
    quick_actions: Vec<RawQuick>,
    /// Sub-departments under this one; a pack without `subs` has none.
    #[serde(default)]
    subs: Vec<RawSub>,
    /// The frame for a finished prompt `{ar, en}` ([`parse_formula`]).
    #[serde(default)]
    formula: Option<Value>,
    #[serde(default)]
    lead: Option<String>,
    #[serde(default)]
    line: Option<String>,
    #[serde(default)]
    guard: Option<String>,
    /// MCP servers this department's sessions get, by name in kun's `.claude/mcp.json` catalog.
    #[serde(default)]
    pub(super) mcp: Vec<String>,
    #[serde(default)]
    keywords: Option<Value>,
    #[serde(default)]
    constraints: Vec<Value>,
    /// Things refine reads first; each entry is one thing to read.
    #[serde(default)]
    gather: Vec<Value>,
    /// kun.databayt.org home card ids this department shows (`public/r/kun/home.json`).
    #[serde(default)]
    cards: Vec<String>,
    /// The databayt repos this department works in.
    #[serde(default)]
    repos: Vec<String>,
    /// Extra folders under `$HOME` the department's chat runs may write (`--add-dir`).
    #[serde(default)]
    dirs: Vec<String>,
    /// A longer turn timeout for departments whose runs take hours (clamped on read).
    #[serde(default, rename = "timeoutSecs")]
    timeout_secs: Option<u32>,
    /// An automatic health check (and fix) for the department's home-page light.
    #[serde(default)]
    health: Option<health::HealthSpec>,
    /// Model, effort and agent per turn type (`plan` / `work`); validated by [`parse_run`].
    #[serde(default)]
    run: Option<Value>,
    /// Named run routes (`parse_routes`); entries are parsed one by one.
    #[serde(default)]
    routes: Vec<Value>,
    #[serde(default, rename = "defaultRoute")]
    default_route: Option<String>,
    /// `private` keeps the department's data on the owner's machine; anything else is `own`.
    #[serde(default)]
    data: Option<String>,
}

/// `pack.json` of `dept` under `root` (kun, or the clone a repo's own department lives in).
pub(super) fn read_pack(root: &Path, dept: &str) -> RawPack {
    fs::read_to_string(root.join("departments").join(dept).join("pack.json"))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

/// The non-blank strings of a list, trimmed, at most [`MAX_LIST`], each at most `max` characters.
fn clean_lines(raw: &[Value], max: usize) -> Vec<String> {
    raw.iter()
        .filter_map(Value::as_str)
        .map(str::trim)
        .filter(|l| !l.is_empty() && l.chars().count() <= max)
        .take(MAX_LIST)
        .map(str::to_owned)
        .collect()
}

fn parse_keywords(raw: Option<&Value>) -> Keywords {
    let list = |key: &str| {
        raw.and_then(|v| v.get(key))
            .and_then(Value::as_array)
            .map_or_else(Vec::new, |a| clean_lines(a, 64))
    };
    Keywords { en: list("en"), ar: list("ar") }
}

/// A title's English and Arabic: plain text is English, `{ar, en}` gives both.
fn titles_of(title: &Value) -> (Option<String>, Option<String>) {
    let text = |v: &Value| v.as_str().map(str::trim).filter(|t| !t.is_empty()).map(str::to_owned);
    match title {
        Value::Object(o) => (o.get("en").and_then(text), o.get("ar").and_then(text)),
        other => (text(other), None),
    }
}

/// Reads `departments/<dept>/pack.json`, from kun or from the repo that brings the department. A missing file gives an empty meta.
///
/// # Errors
/// On a bad name.
pub fn meta_in(kun: &Path, dept: &str) -> Result<PackMeta, PackError> {
    meta_from(&guest::source_of(kun, dept), kun, dept)
}

/// [`meta_in`] with the pack read under `root`; the lanes are always kun's.
///
/// # Errors
/// On a bad name.
pub fn meta_from(root: &Path, kun: &Path, dept: &str) -> Result<PackMeta, PackError> {
    if !valid_name(dept) {
        return Err(PackError::BadName);
    }
    let raw = read_pack(root, dept);
    let (title_en, title_ar) = titles_of(&raw.title);
    let run = parse_run(raw.run.as_ref());
    let lanes = read_lanes(kun);
    let (routes, default_route) =
        parse_routes(&raw.routes, raw.default_route.as_deref(), run.as_ref(), &lanes);
    let name = |v: &Option<String>| v.clone().filter(|n| valid_name(n));
    Ok(PackMeta {
        data: super::policy::held(kun, DataClass::from_pack(raw.data.as_deref())),
        records: DataClass::from_pack(raw.data.as_deref()),
        routes,
        default_route,
        lead: name(&raw.lead),
        line: name(&raw.line),
        guard: name(&raw.guard),
        mcp: raw.mcp.iter().filter(|n| valid_name(n)).cloned().collect(),
        keywords: parse_keywords(raw.keywords.as_ref()),
        constraints: clean_lines(&raw.constraints, MAX_LINE_CHARS),
        gather: clean_lines(&raw.gather, MAX_LINE_CHARS),
        title_ar: raw.title_ar.clone().or(title_ar),
        title_en,
        skills: item_names(&raw.items),
        default_driver: raw.default_driver,
        cards: raw.cards.iter().filter(|c| valid_name(c)).cloned().collect(),
        repos: raw.repos.iter().filter(|r| valid_name(r)).cloned().collect(),
        dirs: raw.dirs.clone(),
        health: raw.health.clone(),
        run,
        timeout_secs: raw
            .timeout_secs
            .map(|t| t.clamp(MIN_TIMEOUT_SECS, MAX_TIMEOUT_SECS)),
        subs: raw
            .subs
            .into_iter()
            .filter(|s| valid_name(&s.name))
            .filter_map(|s| {
                let (en, ar) = titles_of(&s.title);
                Some(Sub {
                    name: s.name,
                    title: en.or_else(|| ar.clone())?,
                    title_ar: s.title_ar.map(|t| t.trim().to_owned()).filter(|t| !t.is_empty()).or(ar),
                    default: s.default,
                    agent: s.agent.map(|a| a.trim().to_owned()).filter(|a| !a.is_empty()),
                })
            })
            .collect(),
        quick_actions: raw
            .quick_actions
            .into_iter()
            .filter(|q| !q.prompt.trim().is_empty())
            .map(|q| QuickAction {
                id: q.id.filter(|i| station::valid_formula_id(i)),
                label_ar: q.label_ar,
                label_en: q.label_en,
                prompt: q.prompt,
                description_en: q.description_en,
                description_ar: q.description_ar,
                repos: q.repos.into_iter().filter(|r| valid_name(r)).collect(),
                route: q.route.filter(|r| valid_route_id(r)),
                subs: q.subs.into_iter().filter(|s| valid_name(s)).collect(),
                blocks: q.blocks.into_iter().filter(|b| valid_name(b)).collect(),
                triggers: q.triggers.into_iter().map(|t| t.trim().to_owned()).filter(|t| !t.is_empty() && t.chars().count() <= MAX_LINE_CHARS).take(MAX_LIST).collect(),
            })
            .collect(),
    })
}

/// A department's pack as the UI needs it. A missing `pack.json` gives an empty pack.
///
/// # Errors
/// On a bad name.
pub fn info_in(kun: &Path, dept: &str) -> Result<PackInfo, PackError> {
    let meta = meta_in(kun, dept)?;
    let raw = read_pack(&guest::source_of(kun, dept), dept);
    let formula = parse_formula(raw.formula.as_ref());
    let fallback = raw.name.unwrap_or_else(|| dept.to_owned());
    Ok(PackInfo {
        department: dept.to_owned(),
        title_ar: meta.title_ar.unwrap_or_else(|| fallback.clone()),
        title_en: meta.title_en.unwrap_or(fallback),
        default_driver: meta.default_driver,
        quick_actions: meta.quick_actions,
        formula,
        lead: meta.lead,
        line: meta.line,
        guard: meta.guard,
        keywords: meta.keywords,
        constraints: meta.constraints,
        gather: meta.gather,
        routes: meta.routes,
        default_route: meta.default_route,
        data: meta.data,
        records: meta.records,
    })
}

/// Departments that ship a pack in this kun checkout, sorted. A missing `departments/` is empty.
#[must_use]
pub fn departments_in(kun: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(kun.join("departments"))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().join("prompt.md").is_file())
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|n| valid_name(n))
        .collect();
    names.sort();
    names
}
