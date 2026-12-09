use std::time::Duration;

use tokio::process::Command;

use super::{
    Brain,
    ladder::{BrainInputs, OPENCODE_FREE_MODEL, Rung, pick_brain},
};
use crate::{
    driver::{self, DriverKind},
    profile::OsStore,
};

/// How long one sign-in or model probe may take.
const PROBE_SECS: u64 = 15;

/// Whether `claude auth status --json` output says signed in. Pure.
#[must_use]
pub fn parse_logged_in(out: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(out)
        .ok()
        .and_then(|v| v.get("loggedIn")?.as_bool())
        .unwrap_or(false)
}

/// The free model to run from `opencode models` output: the default when it is listed, else the first
/// `opencode/…` model whose id ends in `free`, else the default. Pure.
#[must_use]
pub fn free_model_from(models: &str) -> String {
    let free: Vec<&str> = models
        .lines()
        .map(str::trim)
        .filter(|l| l.starts_with("opencode/") && l.ends_with("free") && l.chars().all(|c| c.is_ascii_alphanumeric() || "/-._".contains(c)))
        .collect();
    if free.contains(&OPENCODE_FREE_MODEL) {
        return OPENCODE_FREE_MODEL.to_owned();
    }
    free.first().map_or_else(|| OPENCODE_FREE_MODEL.to_owned(), |m| (*m).to_owned())
}

/// Runs `program args` (no shell) with the installers' PATH, `PROBE_SECS` at most; `None` when it cannot
/// run or does not answer.
async fn probe(program: std::path::PathBuf, args: &[&str]) -> Option<std::process::Output> {
    let dirs = driver::search_dirs();
    let (program, lead) = driver::command_for_in(&program, &dirs);
    let mut cmd = crate::quiet::hidden(Command::new(program));
    cmd.args(&lead)
        .args(args)
        .env("PATH", driver::run_path(&dirs))
        .stdin(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true);
    tokio::time::timeout(Duration::from_secs(PROBE_SECS), cmd.output()).await.ok()?.ok()
}

/// Whether `kind`'s own sign-in is good. Claude: `claude auth status --json` says `loggedIn`; Codex:
/// `codex login status` exits 0; Agy and Hermes have no probe, so readiness' own step decides (a step the
/// state lists as failing is not signed in; no state reads as signed in and a failed run moves on); Opencode
/// and the rest are never "signed in" here (opencode free needs none). A failure of any kind is "no".
pub async fn signed_in(kind: DriverKind, installed: bool) -> bool {
    if !installed {
        return false;
    }
    let Some(bin) = driver::find_driver(kind, &driver::search_dirs()) else { return false };
    match kind {
        DriverKind::Claude => probe(bin, &["auth", "status", "--json"]).await.is_some_and(|o| parse_logged_in(&String::from_utf8_lossy(&o.stdout))),
        DriverKind::Codex => probe(bin, &["login", "status"]).await.is_some_and(|o| o.status.success()),
        DriverKind::Agy => !crate::readiness::step_failing("agy.eligible"),
        DriverKind::Hermes => !crate::readiness::step_failing("hermes.login"),
        DriverKind::Opencode | DriverKind::Free | DriverKind::Web | DriverKind::Native => false,
    }
}

/// The free model opencode would run: `opencode models`, else the default.
async fn opencode_free_model() -> String {
    let Some(bin) = driver::find_driver(DriverKind::Opencode, &driver::search_dirs()) else {
        return OPENCODE_FREE_MODEL.to_owned();
    };
    probe(bin, &["models"]).await.map_or_else(|| OPENCODE_FREE_MODEL.to_owned(), |o| free_model_from(&String::from_utf8_lossy(&o.stdout)))
}

/// Routes that are installed with a key, in fallback order. Blocking work off the async thread.
pub async fn ready_routes() -> Vec<Brain> {
    tokio::task::spawn_blocking(|| super::view(&OsStore).map(|v| super::ready_fallbacks(&v.routes, super::pool_usable())).unwrap_or_default())
        .await
        .unwrap_or_default()
}

/// Reads this computer's facts into [`BrainInputs`]: what is installed, who is signed in (the probes run
/// together), opencode's free model and the ready routes.
pub async fn gather(pick: Option<DriverKind>, private: bool) -> BrainInputs {
    let installed: Vec<DriverKind> = tokio::task::spawn_blocking(|| driver::detect().into_iter().filter(|d| d.installed).map(|d| d.kind).collect())
        .await
        .unwrap_or_default();
    let has = |k: DriverKind| installed.contains(&k);
    let (claude, codex, agy, hermes, free_model, routes) = tokio::join!(
        signed_in(DriverKind::Claude, has(DriverKind::Claude)),
        signed_in(DriverKind::Codex, has(DriverKind::Codex)),
        signed_in(DriverKind::Agy, has(DriverKind::Agy)),
        signed_in(DriverKind::Hermes, has(DriverKind::Hermes)),
        async { if has(DriverKind::Opencode) { Some(opencode_free_model().await) } else { None } },
        ready_routes(),
    );
    let signed_in = [(DriverKind::Claude, claude), (DriverKind::Codex, codex), (DriverKind::Agy, agy), (DriverKind::Hermes, hermes)]
        .into_iter()
        .filter_map(|(k, ok)| ok.then_some(k))
        .collect();
    BrainInputs { pick, installed, signed_in, opencode_free: free_model, routes, private }
}

/// The ladder for this computer now: the person's pick from Settings, then the rest.
pub async fn rungs_now() -> Vec<Rung> {
    let pick = tokio::task::spawn_blocking(|| crate::settings::load_effective().ok().map(|s| s.driver)).await.ok().flatten();
    pick_brain(&gather(pick, false).await)
}
