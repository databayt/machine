use std::{fs, io::Write, path::{Path, PathBuf}};

use serde_json::{Map, Value, json};

use super::{
    types::{AccountsError, BrandRef, EntityInput, EntityView},
    validation::{check_input, slug_of},
};

/// `KUN_ENTITY` (as kun reads it) or `~/.claude/state/entity.json`.
#[must_use]
pub fn entity_path() -> PathBuf {
    match std::env::var_os("KUN_ENTITY") {
        Some(v) if !v.is_empty() => PathBuf::from(v),
        _ => crate::engine::claude_dir().join("state/entity.json"),
    }
}

fn text<'a>(v: &'a Value, path: &[&str]) -> &'a str {
    path.iter().try_fold(v, |x, k| x.get(k)).and_then(Value::as_str).unwrap_or_default()
}

/// The view of an entity document. Missing parts are empty, never an error.
#[must_use]
pub fn view_of(doc: &Value) -> EntityView {
    let mut v = EntityView {
        org_name: text(doc, &["org", "name"]).to_owned(),
        domain: text(doc, &["org", "domain"]).to_owned(),
        name: text(doc, &["person", "name"]).to_owned(),
        handle: text(doc, &["person", "handle"]).to_owned(),
        email: text(doc, &["person", "email"]).to_owned(),
        brands: doc
            .get("brands")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(|b| {
                        let id = text(b, &["id"]);
                        (!id.is_empty()).then(|| BrandRef { id: id.to_owned(), name: text(b, &["name"]).to_owned() })
                    })
                    .collect()
            })
            .unwrap_or_default(),
        complete: false,
    };
    v.complete = ![&v.org_name, &v.domain, &v.name, &v.handle, &v.email].iter().any(|f| f.is_empty());
    v
}

/// Reads the entity at `path`. No file is an empty entity; a file that is not a JSON object is damaged (never
/// silently replaced).
///
/// # Errors
/// [`AccountsError::Damaged`].
pub fn read_in(path: &Path) -> Result<EntityView, AccountsError> {
    Ok(view_of(&load(path)?))
}

fn load(path: &Path) -> Result<Value, AccountsError> {
    match fs::read_to_string(path) {
        Ok(s) if s.trim().is_empty() => Ok(json!({})),
        Ok(s) => serde_json::from_str::<Value>(&s)
            .ok()
            .filter(Value::is_object)
            .ok_or_else(|| AccountsError::Damaged("not a JSON object".to_owned())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(json!({})),
        Err(e) => Err(AccountsError::Damaged(e.to_string())),
    }
}

/// The object under `key`, taken out of `root` (an absent or non-object value is an empty one).
fn take_map(root: &mut Map<String, Value>, key: &str) -> Map<String, Value> {
    match root.remove(key) {
        Some(Value::Object(m)) => m,
        _ => Map::new(),
    }
}

/// Merges the form into the entity at `path`: the five fields are set, `slug` and `keychainService` (the domain's first label)
/// only when absent, and everything else (mail, brands, departments, what kun adds later) stays as it
/// was. Written through a temp file and a rename, owner-only.
///
/// # Errors
/// An invalid field, a damaged file, or a write that failed.
pub fn set_in(path: &Path, input: &EntityInput) -> Result<EntityView, AccountsError> {
    check_input(input)?;
    let Value::Object(mut root) = load(path)? else {
        return Err(AccountsError::Damaged("not a JSON object".to_owned()));
    };
    let slug = slug_of(&input.domain);
    root.entry("slug").or_insert_with(|| json!(slug));
    root.entry("keychainService").or_insert_with(|| json!(slug));
    let mut org = take_map(&mut root, "org");
    org.insert("name".into(), json!(input.org_name));
    org.insert("domain".into(), json!(input.domain));
    root.insert("org".into(), Value::Object(org));
    let mut person = take_map(&mut root, "person");
    person.insert("name".into(), json!(input.name));
    person.insert("handle".into(), json!(input.handle));
    person.insert("email".into(), json!(input.email));
    root.insert("person".into(), Value::Object(person));
    let doc = Value::Object(root);
    write_atomic(path, &doc)?;
    Ok(view_of(&doc))
}

fn write_atomic(path: &Path, doc: &Value) -> Result<(), AccountsError> {
    let fail = |e: std::io::Error| AccountsError::Run(format!("could not write {}: {e}", path.display()));
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(fail)?;
    }
    let tmp = path.with_extension("json.tmp");
    let mut file = fs::File::create(&tmp).map_err(fail)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        file.set_permissions(fs::Permissions::from_mode(0o600)).map_err(fail)?;
    }
    let body = serde_json::to_string_pretty(doc).map_err(|e| AccountsError::Run(e.to_string()))?;
    file.write_all(format!("{body}\n").as_bytes()).map_err(fail)?;
    file.sync_all().map_err(fail)?;
    fs::rename(&tmp, path).map_err(fail)
}
