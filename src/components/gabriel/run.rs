use std::{fs, future::Future, path::{Path, PathBuf}, process::Stdio, time::Duration};

use tokio::process::Command;

use super::{
    config::MAX_DETAIL,
    parse::{Parsed, parse_preview},
    plans::{new_id, write_atomic},
    types::GabrielError,
    validation::plan_args,
};
use crate::{network::api::Api, settings::FrontMode};

// ── running the script ──────────────────────────────────────────────────────
fn script() -> Result<PathBuf, GabrielError> {
    let path = crate::engine::kun_dir().join(".claude/scripts/gabriel.mjs");
    if path.is_file() { Ok(path) } else { Err(GabrielError::NoPlanner(path.display().to_string())) }
}

/// Node, the planner's script, and the folders programs are looked for in.
pub(super) fn node_and_script() -> Result<(PathBuf, PathBuf, Vec<PathBuf>), GabrielError> {
    let dirs = crate::driver::search_dirs();
    let node = crate::driver::find_binary("node", &dirs).ok_or(GabrielError::NoNode)?;
    Ok((node, script()?, dirs))
}

/// Runs `node gabriel.mjs <args>` in the kun folder. Returns stdout and whether it exited 0 (`ok:false`
/// exits 1 but still prints its JSON, so the caller reads stdout either way).
pub(super) async fn run_script(args: Vec<String>, limit: Duration) -> Result<(String, String, bool), GabrielError> {
    let _busy = crate::health::busy(); // a silent update waits for the plan
    let (node, script, dirs) = node_and_script()?;
    let mut cmd = crate::quiet::hidden(Command::new(node));
    cmd.arg(script)
        .args(args)
        .current_dir(crate::engine::kun_dir())
        .env("PATH", crate::driver::run_path(&dirs))
        .env("NO_COLOR", "1")
        .stdin(Stdio::null())
        .kill_on_drop(true);
    let out = tokio::time::timeout(limit, cmd.output())
        .await
        .map_err(|_| GabrielError::Timeout(limit.as_secs()))?
        .map_err(|e| GabrielError::Spawn(e.to_string()))?;
    Ok((String::from_utf8_lossy(&out.stdout).into_owned(), String::from_utf8_lossy(&out.stderr).into_owned(), out.status.success()))
}

/// The ask names an agent a step may be given to.
pub(super) fn names_agent(ask: &str) -> bool {
    let ask = ask.to_lowercase();
    ask.split(|c: char| !c.is_ascii_alphanumeric()).any(|w| matches!(w, "codex" | "opencode"))
}

/// A readable reason when the script printed nothing parseable.
pub(super) fn detail(stdout: &str, stderr: &str) -> String {
    let text = if stderr.trim().is_empty() { stdout } else { stderr };
    let t = text.trim();
    let skip = t.chars().count().saturating_sub(MAX_DETAIL);
    t.chars().skip(skip).collect()
}

/// A parse error after a failed run says what the script printed instead.
pub(super) fn explain<T>(parsed: Result<T, GabrielError>, stdout: &str, stderr: &str, ok: bool) -> Result<T, GabrielError> {
    match parsed {
        Err(GabrielError::Parse(_)) if !ok => Err(GabrielError::Failed(detail(stdout, stderr))),
        other => other,
    }
}

/// The dry run's answer. A repo is needed for the front layer's steps: they are written for one repo, and without a choice the
/// planner resolves it from the ask, which only the planner can do. The front layer reads the ask first (its steps go through the
/// same `--steps-file` dry run and `validateSteps`, no model call there); when it fails or the planner refuses its steps, the
/// planner runs as it always did. Nothing here opens an issue: opening is `gabriel_open`, after a press.
pub(super) async fn dry_plan<A, F, Fut>(front: Option<(&A, FrontMode)>, ask: &str, repo: Option<&str>, dir: &Path, run: F) -> Result<Parsed, GabrielError>
where
    A: Api,
    F: Fn(Vec<String>) -> Fut,
    Fut: Future<Output = Result<(String, String, bool), GabrielError>>,
{
    // The front layer names no agent: an ask that does is the planner's.
    if let (Some((api, mode)), Some(repo)) = (front.filter(|_| !names_agent(ask)), repo)
        && let Some(steps) = crate::front::split_steps(api, mode, ask, Some(repo)).await
    {
        fs::create_dir_all(dir)?;
        let file = dir.join(format!("{}.front.json", new_id()));
        let bytes = serde_json::to_vec(&steps).map_err(|e| GabrielError::Parse(e.to_string()))?;
        let ran = match write_atomic(&file, &bytes) {
            Ok(()) => run(plan_args(ask, Some(repo), true, Some(&file))).await,
            Err(e) => Err(e),
        };
        let _ = fs::remove_file(&file);
        if let Ok((stdout, stderr, ok)) = ran
            && let Ok(parsed) = explain(parse_preview(&stdout), &stdout, &stderr, ok)
            && parsed.preview.errors.is_empty()
            && parsed.raw.is_some()
        {
            return Ok(parsed);
        }
    }
    let (stdout, stderr, ok) = run(plan_args(ask, repo, true, None)).await?;
    explain(parse_preview(&stdout), &stdout, &stderr, ok)
}
