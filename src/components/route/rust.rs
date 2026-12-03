//! route — what kun's router says about a piece of text, before a run starts.
//!
//! kun's own router (`.claude/scripts/resolve.mjs --json`) decides the skill, agent, lane and data
//! class of a request, and writes the `<kun-route>` line its `UserPromptSubmit` hook gives Claude Code.
//! This feature asks the same script, so the app can show the route and give the line to agents that
//! have no hook. It is a preview: any failure is "no route", never an error and never a stalled run.

use std::{
    path::Path,
    process::Stdio,
    time::Duration,
};

use serde::Serialize;
use serde_json::Value;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use tokio::process::Command;
use ts_rs::TS;

use crate::pack::{self, health};

/// The router, under kun's scripts folder.
const SCRIPT: &str = ".claude/scripts/resolve.mjs";
const SCRIPTS_DIR: &str = ".claude/scripts";

/// How long the router may take. A run must never wait longer than this for its route line.
pub const TIMEOUT: Duration = Duration::from_secs(3);

/// The most characters of a request the router reads.
pub const MAX_TEXT_CHARS: usize = 2_000;

/// What the router answered. Every field is optional on the wire, so an older or newer kun still reads.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "route/types.ts")]
pub struct RoutePreview {
    pub skill: Option<String>,
    pub agent: Option<String>,
    pub mcp: Vec<String>,
    pub lane: Option<String>,
    pub repo: Option<String>,
    pub blocks: Vec<String>,
    pub dept: Option<String>,
    /// `private` (client data: only Claude on the person's own sign-in) or `own`.
    #[ts(type = "\"private\" | \"own\"")]
    pub data: String,
    pub words: Vec<String>,
    /// The exact `<kun-route>…</kun-route>` text kun's hook injects; empty when nothing routes.
    pub preface: String,
    /// Whether kun's index was readable when it answered.
    pub index: bool,
}

/// Why a request is not sent to the router.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Refusal {
    EmptyText,
    BadDepartment,
    BadRepo,
}

/// The text as the router reads it: no NUL bytes, trimmed, at most [`MAX_TEXT_CHARS`], and without
/// leading dashes so it can never read as a flag. Empty when nothing is left.
#[must_use]
pub fn clean_text(text: &str) -> String {
    let kept: String = text.chars().filter(|c| *c != '\0').take(MAX_TEXT_CHARS).collect();
    kept.trim().trim_start_matches('-').trim_start().to_owned()
}

/// The arguments after the script path: `--json <text> --dept <dept> [--repo <repo>]`. Each value is
/// one argument (there is no shell), the names are checked with the same rule the rest of the app uses.
///
/// # Errors
/// When the text is empty or the department or repo name is not a valid name.
pub fn preview_args(text: &str, dept: &str, repo: Option<&str>) -> Result<Vec<String>, Refusal> {
    let text = clean_text(text);
    if text.is_empty() {
        return Err(Refusal::EmptyText);
    }
    if !pack::valid_name(dept) {
        return Err(Refusal::BadDepartment);
    }
    let mut args = vec!["--json".to_owned(), text, "--dept".to_owned(), dept.to_owned()];
    if let Some(r) = repo.filter(|r| !r.is_empty()) {
        if !pack::valid_name(r) {
            return Err(Refusal::BadRepo);
        }
        args.extend(["--repo".to_owned(), r.to_owned()]);
    }
    Ok(args)
}

fn strings(v: Option<&Value>) -> Vec<String> {
    v.and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_str).map(str::to_owned).collect())
        .unwrap_or_default()
}

fn text_of(v: Option<&Value>) -> Option<String> {
    v.and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_owned)
}

/// The router's answer from its stdout. It may follow log noise, so the last line that is an object is
/// tried too. Anything without a string `preface` (an older kun prints another shape, or nothing) is
/// "no route": `None`.
#[must_use]
pub fn parse_preview(stdout: &str) -> Option<RoutePreview> {
    let value = serde_json::from_str::<Value>(stdout.trim()).ok().filter(Value::is_object).or_else(|| {
        stdout
            .lines()
            .rev()
            .map(str::trim)
            .filter(|l| l.starts_with('{'))
            .find_map(|l| serde_json::from_str::<Value>(l).ok())
    })?;
    let preface = value.get("preface")?.as_str()?.to_owned();
    let data = if value.get("data").and_then(Value::as_str) == Some("private") { "private" } else { "own" };
    Some(RoutePreview {
        skill: text_of(value.get("skill")),
        agent: text_of(value.get("agent")),
        mcp: strings(value.get("mcp")),
        lane: text_of(value.get("lane")),
        repo: text_of(value.get("repo")),
        blocks: strings(value.get("blocks")),
        dept: text_of(value.get("dept")),
        data: data.to_owned(),
        words: strings(value.get("words")),
        preface,
        index: value.get("index").and_then(Value::as_bool).unwrap_or(false),
    })
}

/// Runs the router with no shell: `node` is found on the GUI-safe search dirs (a Finder-launched app has a
/// minimal PATH) and the script must resolve under kun's scripts folder.
async fn run_script(kun: &Path, home: &Path, args: Vec<String>) -> Option<String> {
    let mut full = vec!["node".to_owned(), kun.join(SCRIPT).display().to_string()];
    full.extend(args);
    let checked = health::safe_argv_under(&full, home, &[kun.join(SCRIPTS_DIR)]).ok()?;
    let dirs = crate::driver::search_dirs();
    let node = dirs.iter().map(|d| d.join("node")).find(|p| p.is_file())?;
    let mut cmd = crate::quiet::hidden(Command::new(node));
    cmd.args(&checked[1..])
        .current_dir(home)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    if let Ok(path) = std::env::join_paths(&dirs) {
        cmd.env("PATH", path);
    }
    // On timeout the future is dropped and kill_on_drop ends the child.
    let out = tokio::time::timeout(TIMEOUT, cmd.output()).await.ok()?.ok()?;
    Some(String::from_utf8_lossy(&out.stdout).into_owned())
}

/// The route kun's router gives `text` in `dept`. Never an error: a bad name, a missing node or kun, a
/// timeout, an older kun or garbage all answer `None`.
pub async fn preview(text: &str, dept: &str, repo: Option<&str>) -> Option<RoutePreview> {
    let args = preview_args(text, dept, repo).ok()?;
    let kun = pack::kun_dir().ok()?;
    let home = dirs::home_dir()?;
    parse_preview(&run_script(&kun, &home, args).await?)
}

/// `route_preview` — what kun's router says about the text: the skill, agent, lane, data class and
/// the exact route line. `null` when nothing routes or anything fails.
#[tauri::command]
async fn route_preview(text: String, department: String, repo: Option<String>) -> Option<RoutePreview> {
    preview(&text, &department, repo.as_deref()).await
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("route")
        .invoke_handler(tauri::generate_handler![route_preview])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
