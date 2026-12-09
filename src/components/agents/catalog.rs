use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
};

use super::{
    block::{self, Launcher},
    types::LauncherError,
};

/// `<kun>/.claude/machine/launchers.json`.
fn catalog_path(kun: &Path) -> PathBuf {
    kun.join(".claude/machine/launchers.json")
}

pub(super) fn load_launchers() -> Result<Vec<Launcher>, LauncherError> {
    let path = catalog_path(&crate::engine::kun_dir());
    let text = fs::read_to_string(&path)
        .map_err(|_| LauncherError::NoCatalog(path.display().to_string()))?;
    block::parse(&text).map_err(LauncherError::Bad)
}

/// A launcher as the terminal runs it: the program and its fixed arguments, nothing else.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct LauncherSpec {
    pub id: String,
    pub name: String,
    pub bin: String,
    pub args: Vec<String>,
    /// How the program takes an opening prompt: `positional` (one more argument) or a flag such as
    /// `--prompt-interactive` that is followed by the prompt. `None`: it takes none (a chat gateway).
    pub seed_arg: Option<String>,
}

/// `seedArg` is a command-line shape, so it is checked, not trusted: `positional` or `--word`
/// (lowercase letters and dashes). Anything else counts as "takes no opening prompt".
pub(super) fn valid_seed_arg(s: &str) -> bool {
    s == "positional"
        || s.strip_prefix("--").is_some_and(|rest| {
            rest.starts_with(|c: char| c.is_ascii_lowercase()) && rest.chars().all(|c| c.is_ascii_lowercase() || c == '-')
        })
}

/// The valid `seedArg` of each launcher id in the file. Read here, beside the shared parser, so the
/// settings block (which has no use for it) is left as it was.
fn seed_args(text: &str) -> HashMap<String, String> {
    let Ok(file) = serde_json::from_str::<serde_json::Value>(text) else {
        return HashMap::new();
    };
    file.get("launchers")
        .and_then(|l| l.as_array())
        .into_iter()
        .flatten()
        .filter_map(|l| {
            let id = l.get("id")?.as_str()?;
            let seed = l.get("seedArg")?.as_str()?;
            valid_seed_arg(seed).then(|| (id.to_owned(), seed.to_owned()))
        })
        .collect()
}

/// The launchers of a `launchers.json` text, as the terminal runs them.
pub(super) fn specs_from(text: &str) -> Result<Vec<LauncherSpec>, String> {
    let all = block::parse(text)?;
    let mut seeds = seed_args(text);
    Ok(all
        .into_iter()
        .map(|l| {
            let seed_arg = seeds.remove(&l.id);
            LauncherSpec { id: l.id, name: l.name, bin: l.bin, args: l.args, seed_arg }
        })
        .collect())
}

/// The launchers kun lists (`c`, `a`, `o`, `h`, `f`, …), in catalog order.
///
/// # Errors
/// When kun has no launchers file here or it is damaged.
pub(crate) fn launcher_specs() -> Result<Vec<LauncherSpec>, String> {
    let path = catalog_path(&crate::engine::kun_dir());
    let text = fs::read_to_string(&path).map_err(|_| LauncherError::NoCatalog(path.display().to_string()).to_string())?;
    specs_from(&text)
}

/// Each launcher's `ready` list (the readiness steps that make its card green) in a `launchers.json`
/// text, in catalog order. A launcher with no `ready` field has an empty list; a damaged file has none.
pub(super) fn ready_lists(text: &str) -> Vec<(String, Vec<String>)> {
    let Ok(file) = serde_json::from_str::<serde_json::Value>(text) else {
        return Vec::new();
    };
    file.get("launchers")
        .and_then(|l| l.as_array())
        .into_iter()
        .flatten()
        .filter_map(|l| {
            let id = l.get("id")?.as_str()?.to_owned();
            let ready = l
                .get("ready")
                .and_then(|r| r.as_array())
                .into_iter()
                .flatten()
                .filter_map(|s| s.as_str().map(str::to_owned))
                .collect();
            Some((id, ready))
        })
        .collect()
}

/// The `ready` lists of kun's launchers on this computer; empty when kun has no launchers file here.
/// Blocking (reads a file).
pub(crate) fn lanes_ready() -> Vec<(String, Vec<String>)> {
    fs::read_to_string(catalog_path(&crate::engine::kun_dir())).map(|t| ready_lists(&t)).unwrap_or_default()
}
