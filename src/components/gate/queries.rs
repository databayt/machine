use super::{config::CATEGORIES_MAX, lanes::LaneTable, types::{GateError, GateFormula, GatePack, GateSub, Triggers}};
use crate::{pack, profile};

/// The valid subs of a pack's raw JSON; a sub with a bad name is skipped, every other field is optional.
fn subs_of(raw: &serde_json::Value) -> Vec<GateSub> {
    raw.get("subs")
        .and_then(serde_json::Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|s| {
                    let name = s.get("name")?.as_str()?.trim().to_owned();
                    if !pack::valid_name(&name) {
                        return None;
                    }
                    let door = s.get("word").and_then(serde_json::Value::as_str) == Some("door");
                    Some(GateSub {
                        word: door.then(|| "door".to_owned()),
                        title_ar: s.get("title_ar").and_then(serde_json::Value::as_str).map(|t| t.trim().to_owned()).filter(|t| door && !t.is_empty()),
                        keywords: Triggers { en: strings_of(&s["keywords"], "en"), ar: strings_of(&s["keywords"], "ar") },
                        formulas: s.get("formulas").and_then(serde_json::Value::as_array).map(|f| f.iter().filter_map(|x| x.as_str().map(str::to_owned)).collect()).unwrap_or_default(),
                        name,
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

/// A department's formulas (either layout of kun, see [`pack::formula_files`]), ordered by id. Reads each file's header
/// with the pack's own parser ([`pack::formula_header`]); files that do not parse are skipped.
#[must_use]
pub fn formulas_of(kun: &std::path::Path, dept: &str) -> Vec<GateFormula> {
    if !pack::valid_name(dept) {
        return Vec::new();
    }
    let mut out: Vec<GateFormula> = pack::formula_files(kun, dept)
        .into_iter()
        .filter_map(|(p, _)| std::fs::read_to_string(p).ok())
        .filter_map(|raw| {
            let header = pack::formula_header(&raw)?;
            let id = header.get("id")?.as_str()?.trim().to_owned();
            if !pack::valid_name(&id) {
                return None;
            }
            let rest = raw.strip_prefix("---")?;
            let body = rest.find("\n---").map(|at| rest[at + 4..].trim().to_owned()).unwrap_or_default();
            Some(GateFormula {
                route: header.get("route").and_then(serde_json::Value::as_str).map(str::to_owned).filter(|r| !r.is_empty()),
                triggers: Triggers { en: strings_of(&header["triggers"], "en"), ar: strings_of(&header["triggers"], "ar") },
                body,
                id,
            })
        })
        .collect();
    out.sort_by(|a, b| a.id.cmp(&b.id));
    out
}

fn strings_of(v: &serde_json::Value, key: &str) -> Vec<String> {
    v.get(key)
        .and_then(serde_json::Value::as_array)
        .map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_owned)).collect())
        .unwrap_or_default()
}

/// One pack through the loader, with `items` and `repos` read from the same `pack.json` and the department's formulas.
///
/// # Errors
/// When the department name is bad.
pub fn pack_in(kun: &std::path::Path, dept: &str) -> Result<GatePack, GateError> {
    let info = pack::info_in(kun, dept).map_err(|e| GateError::Pack(e.to_string()))?;
    let raw = std::fs::read_to_string(kun.join("departments").join(dept).join("pack.json"))
        .ok()
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .unwrap_or_default();
    Ok(GatePack { info, items: strings_of(&raw, "items"), repos: strings_of(&raw, "repos"), formulas: formulas_of(kun, dept), sub_rules: subs_of(&raw) })
}

/// The shared category file of `kun`, parsed. A missing file is an empty list, never an error.
///
/// # Errors
/// When the file is too big, unreadable, not JSON, or not an object with a `categories` array.
pub fn categories_in(kun: &std::path::Path) -> Result<serde_json::Value, GateError> {
    let path = kun.join("departments").join("_shared").join("categories.json");
    let meta = match std::fs::metadata(&path) {
        Ok(m) => m,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            return Ok(serde_json::json!({ "version": 1, "fallback": null, "categories": [] }));
        }
        Err(e) => return Err(GateError::Pack(format!("categories.json: {e}"))),
    };
    if meta.len() > CATEGORIES_MAX {
        return Err(GateError::Pack("categories.json is over 256 KiB".into()));
    }
    let text = std::fs::read_to_string(&path).map_err(|e| GateError::Pack(format!("categories.json: {e}")))?;
    let value: serde_json::Value =
        serde_json::from_str(&text).map_err(|e| GateError::Pack(format!("categories.json is not JSON: {e}")))?;
    if !value.get("categories").is_some_and(serde_json::Value::is_array) {
        return Err(GateError::Pack("categories.json needs a categories array".into()));
    }
    Ok(value)
}

/// Kun's table of intent lanes with its engine lanes. A table that is missing, too big or unreadable is empty: no lanes.
#[must_use]
pub(super) fn lanes_in(kun: &std::path::Path) -> LaneTable {
    let path = kun.join("departments").join("_shared").join("intents.json");
    if std::fs::metadata(&path).map_or(true, |m| m.len() > CATEGORIES_MAX) {
        return LaneTable::default();
    }
    std::fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .map(|v| LaneTable::parse(&v, &pack::read_lanes(kun)))
        .unwrap_or_default()
}

/// The packs of the departments this machine may use, for scoring: every department the profile allows, as the gate reads it.
///
/// # Errors
/// When the kun folder cannot be found.
pub(super) fn packs_now() -> Result<Vec<GatePack>, GateError> {
    let kun = pack::kun_dir().map_err(|e| GateError::Pack(e.to_string()))?;
    let allowed: Vec<String> = profile::current().map(|r| r.profile.departments.into_iter().map(|d| d.name).collect()).unwrap_or_default();
    Ok(pack::departments_in(&kun).into_iter().filter(|d| allowed.contains(d)).filter_map(|d| pack_in(&kun, &d).ok()).collect())
}
