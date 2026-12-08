use std::{collections::{BTreeMap, BTreeSet}, fs, path::Path};

use super::{
    queries::file_state,
    storage::{read_disabled, read_lock, registry_or_empty},
    types::{CatalogItem, Entry, EntryState, Env, Owner, Res},
    validation::{Kind, parse_id, validate_name},
};

/// A unit found on disk.
struct Found {
    kind: Kind,
    name: String,
    files: Vec<String>,
}

/// The most files listed for one personal folder.
const MAX_UNIT_FILES: usize = 1000;

/// The plain files under `dir` as paths relative to `~/.claude`; dot-files and symlinks skipped.
fn walk_files(dir: &Path, rel: &str, out: &mut Vec<String>) {
    let Ok(read) = fs::read_dir(dir) else { return };
    let mut entries: Vec<_> = read.filter_map(std::result::Result::ok).collect();
    entries.sort_by_key(fs::DirEntry::file_name);
    for entry in entries {
        if out.len() >= MAX_UNIT_FILES {
            return;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if name.starts_with('.') || kind.is_symlink() {
            continue;
        }
        let path = format!("{rel}/{name}");
        if kind.is_dir() {
            walk_files(&entry.path(), &path, out);
        } else if kind.is_file() {
            out.push(path);
        }
    }
}

/// Scans `~/.claude` for every unit of every kind, by id.
fn scan_disk(env: &Env) -> BTreeMap<String, Found> {
    let mut found = BTreeMap::new();
    let Ok(root) = env.claude_dir.canonicalize() else {
        return found;
    };
    for kind in Kind::ALL {
        let Ok(read) = fs::read_dir(env.claude_dir.join(kind.dir())) else {
            continue;
        };
        for entry in read.filter_map(std::result::Result::ok) {
            let file_name = entry.file_name().to_string_lossy().into_owned();
            if file_name.starts_with('.') {
                continue;
            }
            let path = entry.path();
            // A link that leads out of `~/.claude` is not ours to list.
            let linked = entry.file_type().is_ok_and(|t| t.is_symlink());
            if linked && !path.canonicalize().is_ok_and(|p| p.starts_with(&root)) {
                continue;
            }
            let name = match kind {
                Kind::Skill => {
                    (path.is_dir() && path.join("SKILL.md").is_file()).then(|| file_name.clone())
                }
                Kind::Pack => path.is_dir().then(|| file_name.clone()),
                Kind::Agent | Kind::Rule => path
                    .is_file()
                    .then(|| file_name.strip_suffix(".md").map(str::to_owned))
                    .flatten(),
                Kind::Hook => path
                    .is_file()
                    .then(|| file_name.strip_suffix(".sh").map(str::to_owned))
                    .flatten(),
            };
            let Some(name) = name.filter(|n| !n.is_empty()) else {
                continue;
            };
            let unit = kind.unit(&name);
            let files = if matches!(kind, Kind::Skill | Kind::Pack) {
                let mut files = Vec::new();
                walk_files(&path, &unit, &mut files);
                files
            } else {
                vec![unit]
            };
            found.insert(
                format!("{}:{name}", kind.prefix()),
                Found { kind, name, files },
            );
        }
    }
    found
}

/// Builds one entry from its parts; the three `can_*` follow from state, owner and kind.
fn make_entry(
    kind: Kind,
    name: &str,
    state: EntryState,
    item: Option<&CatalogItem>,
    files: Vec<String>,
) -> Entry {
    let kun = item.is_some();
    let present = matches!(
        state,
        EntryState::Installed | EntryState::Outdated | EntryState::Personal | EntryState::Disabled
    );
    Entry {
        id: format!("{}:{name}", kind.prefix()),
        dir: kind.dir().to_owned(),
        name: name.to_owned(),
        title: item.map_or_else(|| name.to_owned(), |i| i.title.clone()),
        description: item.map(|i| i.description.clone()).unwrap_or_default(),
        title_ar: item.and_then(|i| i.title_ar.clone()),
        description_ar: item.and_then(|i| i.description_ar.clone()),
        state,
        owner: if kun { Owner::Kun } else { Owner::You },
        files,
        dependencies: item.map(|i| i.dependencies.clone()).unwrap_or_default(),
        keywords: item.map(|i| i.keywords.clone()).unwrap_or_default(),
        version: item.map(|i| i.version.clone()).unwrap_or_default(),
        can_install: kun && matches!(state, EntryState::Available | EntryState::Outdated),
        can_uninstall: kun
            && matches!(
                state,
                EntryState::Installed | EntryState::Outdated | EntryState::Disabled
            ),
        can_toggle: kind.toggleable() && present && validate_name(name).is_ok(),
    }
}

/// The real `~/.claude` tree merged with the registry.
///
/// # Errors
/// When the registry exists but cannot be read.
pub fn tree_entries(env: &Env) -> Res<Vec<Entry>> {
    tree_entries_scoped(env, None)
}

/// [`tree_entries`], with kun's units limited to `allowed` when it is `Some`; units the person
/// made are always listed.
///
/// # Errors
/// When the registry exists but cannot be read.
pub fn tree_entries_scoped(env: &Env, allowed: Option<&BTreeSet<String>>) -> Res<Vec<Entry>> {
    let registry = registry_or_empty(env)?;
    let kun_ids: BTreeSet<&str> = registry
        .iter()
        .filter(|i| parse_id(&i.id).is_some())
        .map(|i| i.id.as_str())
        .collect();
    let disk = scan_disk(env);
    let record = read_disabled(env);
    let lock = read_lock(env);
    let mut out = Vec::new();

    for item in &registry {
        let Some((kind, name)) = parse_id(&item.id) else {
            continue;
        };
        if allowed.is_some_and(|a| !a.contains(&item.id)) {
            continue;
        }
        let state = if record.disabled.contains_key(&item.id) {
            EntryState::Disabled
        } else {
            file_state(env, item)
        };
        let files = item.files.iter().map(|f| f.target.clone()).collect();
        let mut entry = make_entry(kind, name, state, Some(item), files);
        // A hook the engine's own installer shipped is wired from `settings.json`: without the
        // file every event would error. Only a hook this app installed can be removed here.
        if kind == Kind::Hook && !lock.items.contains_key(&item.id) {
            entry.can_uninstall = false;
        }
        out.push(entry);
    }
    for (id, found) in &disk {
        if kun_ids.contains(id.as_str()) || record.disabled.contains_key(id) {
            continue;
        }
        out.push(make_entry(
            found.kind,
            &found.name,
            EntryState::Personal,
            None,
            found.files.clone(),
        ));
    }
    for (id, held) in &record.disabled {
        if kun_ids.contains(id.as_str()) {
            continue;
        }
        if let Some((kind, name)) = parse_id(id) {
            out.push(make_entry(
                kind,
                name,
                EntryState::Disabled,
                None,
                held.files.clone(),
            ));
        }
    }
    out.sort_by(|a, b| (&a.dir, &a.name).cmp(&(&b.dir, &b.name)));
    Ok(out)
}
