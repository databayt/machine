use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
};

use serde_json::Value;

use super::{
    paths::valid_name,
    rename::{canonical, same},
    station,
    types::{DataClass, Formula, FormulaMeta, PackError, PackMeta},
};

/// Parses the pack's raw `formula`; absent, malformed or blank gives none.
#[must_use]
pub fn parse_formula(raw: Option<&Value>) -> Option<Formula> {
    let f = serde_json::from_value::<Formula>(raw?.clone()).ok()?;
    let f = Formula { ar: f.ar.trim().to_owned(), en: f.en.trim().to_owned() };
    (!f.ar.is_empty() || !f.en.is_empty()).then_some(f)
}

/// The class a run of the formula is held to: [`formula_records`] under the data policy (`policy.rs`).
#[must_use]
pub fn formula_data(kun: &Path, dept: &str, id: &str) -> Option<DataClass> {
    formula_records(kun, dept, id).map(|c| super::policy::held(kun, c))
}

/// The data class a formula declares in its header (its file, see [`formula_path`]; the first block is one JSON
/// object between two `---` lines). None when it declares none or anything fails.
#[must_use]
pub fn formula_records(kun: &Path, dept: &str, id: &str) -> Option<DataClass> {
    if !valid_name(dept) || !station::valid_formula_id(id) {
        return None;
    }
    let text = fs::read_to_string(formula_path(kun, dept, id)?).ok()?;
    let rest = text.trim_start().strip_prefix("---")?;
    let header = &rest[..rest.find("\n---")?];
    match serde_json::from_str::<Value>(header).ok()?.get("data")?.as_str()? {
        "private" => Some(DataClass::Private),
        "own" => Some(DataClass::Own),
        _ => None,
    }
}

/// The class a run is held to: the formula's own when it has one, else the pack's.
#[must_use]
pub fn data_class(meta: &PackMeta, formula: Option<DataClass>) -> DataClass {
    formula.unwrap_or(meta.data)
}

/// The header of a formula file: the JSON between the leading `---` fences.
#[must_use]
pub fn formula_header(raw: &str) -> Option<Value> {
    let rest = raw.strip_prefix("---")?.trim_start_matches(['\r', '\n']);
    let end = rest.find("\n---")?;
    serde_json::from_str(&rest[..end]).ok()
}

fn md_files(dir: &Path) -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "md"))
        .collect();
    v.sort();
    v
}

/// The sub folders of a department in the new layout (folders holding a `unit.json`), as the pack lists its
/// `subs` first, then any other alphabetically.
fn sub_dirs(dept_dir: &Path) -> Vec<PathBuf> {
    let mut subs: Vec<PathBuf> = fs::read_dir(dept_dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.join("unit.json").is_file())
        .collect();
    subs.sort();
    let listed: Vec<String> = fs::read_to_string(dept_dir.join("pack.json"))
        .ok()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .and_then(|v| v.get("subs")?.as_array().cloned())
        .map(|a| a.iter().filter_map(|s| Some(s.get("name")?.as_str()?.to_owned())).collect())
        .unwrap_or_default();
    let rank = |p: &PathBuf| {
        let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        listed.iter().position(|l| *l == name).unwrap_or(usize::MAX)
    };
    subs.sort_by_key(rank);
    subs
}

/// The formula files of a department with the rank of the sub folder each sits in (0 in the old layout and
/// for a root unit). Old layout: `departments/<dept>/formulas/*.md`. New layout: `departments/<dept>/<sub>/*.md`
/// for every sub folder, or, when the department has no sub folder (the ceo), the `*.md` files of the
/// department folder except `prompt.md`. A missing folder is none.
#[must_use]
pub fn formula_files(kun: &Path, dept: &str) -> Vec<(PathBuf, usize)> {
    if !valid_name(dept) {
        return Vec::new();
    }
    let dir = kun.join("departments").join(dept);
    let old = dir.join("formulas");
    if old.is_dir() {
        return md_files(&old).into_iter().map(|p| (p, 0)).collect();
    }
    let subs = sub_dirs(&dir);
    if subs.is_empty() {
        return md_files(&dir).into_iter().filter(|p| p.file_name().is_some_and(|n| n != "prompt.md")).map(|p| (p, 0)).collect();
    }
    subs.iter().enumerate().flat_map(|(rank, s)| md_files(s).into_iter().map(move |p| (p, rank))).collect()
}

/// kun's own old-to-new table (`departments/_shared/renames.json`, new layout only); empty when absent.
fn kun_renames(kun: &Path) -> HashMap<String, String> {
    fs::read_to_string(kun.join("departments/_shared/renames.json"))
        .ok()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .and_then(|v| serde_json::from_value(v.get("map")?.clone()).ok())
        .unwrap_or_default()
}

/// The file of one formula. Old layout: `formulas/<id>.md`. New layout: `<sub>/<word>.md` (or `<word>.md` for a
/// root unit) for the id `<dept>.<sub>.<word>`; an old id is resolved through kun's `renames.json`, then the app's
/// own table, and last by the header ids of the department's files. None when the id is invalid or has no file.
#[must_use]
pub fn formula_path(kun: &Path, dept: &str, id: &str) -> Option<PathBuf> {
    if !valid_name(dept) || !station::valid_formula_id(id) {
        return None;
    }
    let dir = kun.join("departments").join(dept);
    let old = dir.join("formulas");
    if old.is_dir() {
        return Some(old.join(format!("{id}.md"))).filter(|p| p.is_file());
    }
    let theirs = kun_renames(kun);
    let mut candidates = vec![id.to_owned()];
    candidates.extend(theirs.get(id).cloned());
    candidates.push(canonical(id));
    for cand in candidates {
        let Some(rest) = cand.strip_prefix(dept).and_then(|r| r.strip_prefix('.')) else { continue };
        let path = match rest.split('.').collect::<Vec<_>>().as_slice() {
            [word] => dir.join(format!("{word}.md")),
            [sub, word] => dir.join(sub).join(format!("{word}.md")),
            _ => continue,
        };
        if path.is_file() {
            return Some(path);
        }
    }
    formula_files(kun, dept).into_iter().map(|(p, _)| p).find(|p| {
        fs::read_to_string(p).ok().and_then(|raw| formula_header(&raw)).is_some_and(|h| h["id"].as_str().is_some_and(|x| same(x, id)))
    })
}

/// A department's formulas (see [`formula_files`] for where they are read). Ordered by sub (as the pack lists
/// them), then by the header's `rank` (its place in the sub), then by id; the old layout has no subs and no `rank`, so it is by id.
/// Files that do not parse, or whose id is not a valid name, are skipped; a missing folder is an empty list.
///
/// # Errors
/// [`PackError::BadName`] when the department name is invalid.
pub fn formulas_in(kun: &Path, dept: &str) -> Result<Vec<FormulaMeta>, PackError> {
    if !valid_name(dept) {
        return Err(PackError::BadName);
    }
    let text = |v: &Value| v.as_str().unwrap_or_default().trim().to_owned();
    let mut out: Vec<((usize, u64), FormulaMeta)> = formula_files(kun, dept)
        .into_iter()
        .filter_map(|(p, rank)| Some((rank, fs::read_to_string(p).ok()?)))
        .filter_map(|(rank, raw)| Some((rank, formula_header(&raw)?)))
        .filter_map(|(rank, h)| {
            let id = text(&h["id"]);
            valid_name(&id).then(|| {
                let meta = FormulaMeta {
                    label_en: Some(text(&h["label"]["en"])).filter(|s| !s.is_empty()).unwrap_or_else(|| id.clone()),
                    label_ar: text(&h["label"]["ar"]),
                    intent: text(&h["when"]["intent"]),
                    icon: Some(text(&h["icon"])).filter(|s| !s.is_empty()),
                    stage: Some(text(&h["when"]["stage"])).filter(|s| !s.is_empty()),
                    id,
                };
                ((rank, h["rank"].as_u64().or_else(|| h["order"].as_u64()).unwrap_or(u64::MAX)), meta)
            })
        })
        .collect();
    out.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.id.cmp(&b.1.id)));
    Ok(out.into_iter().map(|(_, m)| m).collect())
}
