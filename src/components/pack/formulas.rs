use std::{fs, path::Path};

use serde_json::Value;

use super::{
    paths::valid_name,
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

/// The data class a formula declares in its header (`departments/<dept>/formulas/<id>.md`, whose first
/// block is one JSON object between two `---` lines). None when it declares none or anything fails.
#[must_use]
pub fn formula_data(kun: &Path, dept: &str, id: &str) -> Option<DataClass> {
    if !valid_name(dept) || !station::valid_formula_id(id) {
        return None;
    }
    let text = fs::read_to_string(kun.join("departments").join(dept).join("formulas").join(format!("{id}.md"))).ok()?;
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

/// A department's formulas, read from `departments/<dept>/formulas/*.md`, ordered by id. Files that
/// do not parse, or whose id is not a valid name, are skipped; a missing folder is an empty list.
///
/// # Errors
/// [`PackError::BadName`] when the department name is invalid.
pub fn formulas_in(kun: &Path, dept: &str) -> Result<Vec<FormulaMeta>, PackError> {
    if !valid_name(dept) {
        return Err(PackError::BadName);
    }
    let Ok(rd) = fs::read_dir(kun.join("departments").join(dept).join("formulas")) else {
        return Ok(Vec::new());
    };
    let text = |v: &Value| v.as_str().unwrap_or_default().trim().to_owned();
    let mut out: Vec<FormulaMeta> = rd
        .filter_map(Result::ok)
        .filter(|e| e.path().extension().is_some_and(|x| x == "md"))
        .filter_map(|e| fs::read_to_string(e.path()).ok())
        .filter_map(|raw| formula_header(&raw))
        .filter_map(|h| {
            let id = text(&h["id"]);
            valid_name(&id).then(|| FormulaMeta {
                label_en: Some(text(&h["label"]["en"])).filter(|s| !s.is_empty()).unwrap_or_else(|| id.clone()),
                label_ar: text(&h["label"]["ar"]),
                intent: text(&h["when"]["intent"]),
                icon: Some(text(&h["icon"])).filter(|s| !s.is_empty()),
                id,
            })
        })
        .collect();
    out.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(out)
}
