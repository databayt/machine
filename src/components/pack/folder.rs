use std::{fs, path::{Path, PathBuf}};

use serde_json::Value;

use super::{
    config::{ASK_FALLBACK, BRAIN_FALLBACK, ENDING_FALLBACK},
    guest, link,
    meta::read_pack,
    paths::{io_err, kun_dir, machine_dir, valid_name, write_if_changed},
    types::PackError,
};

/// The question protocol every department's workspace `CLAUDE.md` carries: kun's own text
/// (`departments/_shared/ask.md`), else [`ASK_FALLBACK`]. Kun owns the wording; machine only includes it.
#[must_use]
pub fn ask_protocol(kun: &Path) -> String {
    fs::read_to_string(kun.join("departments/_shared/ask.md"))
        .ok()
        .map(|t| t.trim().to_owned())
        .filter(|t| !t.is_empty())
        .unwrap_or_else(|| ASK_FALLBACK.to_owned())
}

/// The brain rule every workspace `CLAUDE.md` / `AGENTS.md` carries: kun's own text
/// (`departments/_shared/brain.md`), else [`BRAIN_FALLBACK`], with `<kun>` set to the checkout.
#[must_use]
pub fn brain_rule(kun: &Path) -> String {
    let text = fs::read_to_string(kun.join("departments/_shared/brain.md"))
        .ok()
        .map(|t| t.trim().to_owned())
        .filter(|t| !t.is_empty())
        .unwrap_or_else(|| BRAIN_FALLBACK.to_owned());
    text.replace("<kun>", &kun.display().to_string())
}

/// How an agent closes a piece of work (`departments/_shared/ending.md`, else [`ENDING_FALLBACK`]).
#[must_use]
pub fn ending_rule(kun: &Path) -> String {
    let text = fs::read_to_string(kun.join("departments/_shared/ending.md")).ok().map(|t| t.trim().to_owned()).filter(|t| !t.is_empty());
    text.unwrap_or_else(|| ENDING_FALLBACK.to_owned())
}

/// The company brief every department's workspace `CLAUDE.md` may carry: kun's `departments/_shared/company.md`
/// (the Drive, the North Star, the sprint, the pilot). `None` when kun has none yet, so older checkouts are unchanged.
#[must_use]
pub fn company_brief(kun: &Path) -> Option<String> {
    fs::read_to_string(kun.join("departments/_shared/company.md"))
        .ok()
        .map(|t| crate::gabriel::company::brief_of(kun, t.trim()))
        .filter(|t| !t.is_empty())
}

/// `\n---\n\n<brief>\n` after the question protocol, or nothing.
fn company_section(kun: &Path) -> String {
    company_brief(kun).map_or_else(String::new, |c| format!("\n---\n\n{c}\n"))
}

/// Skill names an `items` list asks for: the catalog id `"skill:edit"`, `"skills/edit"`,
/// `"edit"` or `{"name": "edit"}`. Other catalog types (`"agent:lead"`) are not skills.
pub(super) fn item_names(items: &[Value]) -> Vec<String> {
    items
        .iter()
        .filter_map(|v| match v {
            Value::String(s) => match s.split_once(':') {
                Some(("skill", name)) => Some(name.to_owned()),
                Some(_) => None,
                None => s.rsplit('/').next().map(str::to_owned),
            },
            Value::Object(o) => o.get("name").and_then(Value::as_str).map(str::to_owned),
            _ => None,
        })
        .filter(|n| valid_name(n))
        .collect()
}

/// Agent names an `items` list asks for: only the catalog id `"agent:media-qa"`.
fn agent_names(items: &[Value]) -> Vec<String> {
    items
        .iter()
        .filter_map(|v| match v {
            Value::String(s) => match s.split_once(':') {
                Some(("agent", name)) => Some(name.to_owned()),
                _ => None,
            },
            _ => None,
        })
        .filter(|n| valid_name(n))
        .collect()
}

/// Builds (or refreshes) `<machine>/<dept>/` from `<kun>/departments/<dept>/`.
///
/// # Errors
/// On a bad name, a department without a `prompt.md`, or a filesystem failure.
pub fn ensure_in(kun: &Path, machine: &Path, dept: &str) -> Result<PathBuf, PackError> {
    if !valid_name(dept) {
        return Err(PackError::BadName);
    }
    let root = guest::source_of(kun, dept);
    let prompt_path = root.join("departments").join(dept).join("prompt.md");
    let prompt = fs::read_to_string(&prompt_path)
        .map_err(|_| PackError::Missing(dept.to_owned(), prompt_path.display().to_string()))?;
    let dir = machine.join(dept);
    fs::create_dir_all(&dir).map_err(io_err(&dir))?;

    let rules = kun.join("CLAUDE.md");
    // A repo's own department brings the repo's rules, for the agents that do not start in the clone.
    let own = guest::repo_of_department(dept).map(|_| format!("\n\nThis repository's own rules come first: read {} before you start.", root.join("AGENTS.md").display()));
    let body = format!("{}{}", prompt.trim_end(), own.unwrap_or_default());
    let ask = ask_protocol(kun);
    let company = format!("{}\n---\n\n{}\n\n{}\n", company_section(kun), brain_rule(kun), ending_rule(kun));
    write_if_changed(
        &dir.join("CLAUDE.md"),
        &format!(
            "{body}\n\n---\n\n@{}\n\n---\n\n{ask}\n{company}",
            rules.display().to_string().replace('\\', "/")
        ),
    )?;
    write_if_changed(
        &dir.join("AGENTS.md"),
        &format!(
            "{body}\n\n---\n\nCompany rules: read {} before you start.\n\n---\n\n{ask}\n{company}",
            rules.display()
        ),
    )?;

    let pack = read_pack(&root, dept);
    let wanted = item_names(&pack.items);
    link::link_skills(
        &kun.join(".claude/skills"),
        &dir.join(".claude/skills"),
        &wanted,
    )?;
    let agents = kun.join(".agents/skills");
    if agents.is_dir() {
        link::link_skills(&agents, &dir.join(".agents/skills"), &wanted)?;
    }
    link::link_agents(
        &kun.join(".claude/agents"),
        &dir.join(".claude/agents"),
        &agent_names(&pack.items),
    )?;
    write_mcp(kun, &dir, &pack.mcp.iter().filter(|n| valid_name(n)).cloned().collect::<Vec<_>>())?;
    Ok(dir)
}

/// The `mcpServers` object for the catalog servers `names` (kun's `.claude/mcp.json`), shaped for a
/// project `.mcp.json`: kun's own annotations (`description`, `$…`) dropped, and only entries that
/// carry no secret. A header must reference its value as `${VAR}`; one that holds the value itself
/// is dropped, so a key can never be written into a file. `None` when no name resolves.
#[must_use]
pub fn mcp_servers(kun: &Path, names: &[String]) -> Option<Value> {
    let catalog: Value = serde_json::from_str(&fs::read_to_string(kun.join(".claude/mcp.json")).ok()?).ok()?;
    let servers = catalog.get("mcpServers")?.as_object()?;
    let mut out = serde_json::Map::new();
    for name in names {
        let Some(Value::Object(entry)) = servers.get(name) else { continue };
        let mut clean: serde_json::Map<String, Value> =
            entry.iter().filter(|(k, _)| !k.starts_with('$') && *k != "description").map(|(k, v)| (k.clone(), v.clone())).collect();
        let literal = clean
            .get("headers")
            .and_then(Value::as_object)
            .is_some_and(|h| h.values().filter_map(Value::as_str).any(|v| !v.contains("${")));
        if literal || clean.contains_key("headersHelper") || !clean.contains_key("url") {
            continue;
        }
        clean.remove("env");
        out.insert(name.clone(), Value::Object(clean));
    }
    (!out.is_empty()).then_some(Value::Object(out))
}

/// The names of the `${VAR}` references in one `mcpServers` object: the environment the run must carry.
#[must_use]
pub fn mcp_env_vars(servers: &Value) -> Vec<String> {
    let mut vars: Vec<String> = Vec::new();
    let text = servers.to_string();
    let mut rest = text.as_str();
    while let Some(at) = rest.find("${") {
        rest = &rest[at + 2..];
        let end = rest.find(['}', ':']).unwrap_or(rest.len());
        let name = &rest[..end];
        if !name.is_empty() && name.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_') && !vars.iter().any(|v| v == name) {
            vars.push(name.to_owned());
        }
    }
    vars
}

/// `<dir>/.mcp.json` and the approval in `<dir>/.claude/settings.json` for the department's catalog
/// servers, or neither (a stale pair is removed) when the pack declares none. The file holds `${VAR}`
/// references only; the run's environment supplies the values.
fn write_mcp(kun: &Path, dir: &Path, names: &[String]) -> Result<(), PackError> {
    let mcp_path = dir.join(".mcp.json");
    let settings_path = dir.join(".claude/settings.json");
    let Some(servers) = mcp_servers(kun, names) else {
        let _ = fs::remove_file(&mcp_path);
        // Only the file this function writes; a settings file with anything else in it is not ours.
        if fs::read_to_string(&settings_path)
            .ok()
            .and_then(|t| serde_json::from_str::<Value>(&t).ok())
            .is_some_and(|v| v.as_object().is_some_and(|o| o.len() == 1 && o.contains_key("enabledMcpjsonServers")))
        {
            let _ = fs::remove_file(&settings_path);
        }
        return Ok(());
    };
    let approved: Vec<&String> = servers.as_object().map(|o| o.keys().collect()).unwrap_or_default();
    let mut mcp = serde_json::to_string_pretty(&serde_json::json!({ "mcpServers": servers })).unwrap_or_default();
    mcp.push('\n');
    write_if_changed(&mcp_path, &mcp)?;
    fs::create_dir_all(dir.join(".claude")).map_err(io_err(&dir.join(".claude")))?;
    let mut settings = serde_json::to_string_pretty(&serde_json::json!({ "enabledMcpjsonServers": approved })).unwrap_or_default();
    settings.push('\n');
    write_if_changed(&settings_path, &settings)
}

/// The department's working folder, built on demand. Chat runs every job in it.
///
/// # Errors
/// See [`ensure_in`].
pub fn workdir(dept: &str) -> Result<PathBuf, PackError> {
    ensure_in(&kun_dir()?, &machine_dir()?, dept)
}
