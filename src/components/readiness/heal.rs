//! readiness — the heal attempt cap: a failing auto step is retried by the health pass at most
//! three times per 24 hours, so a step that cannot be fixed never loops. The counts live in the
//! app data dir (`heal-attempts.json`), never in the heartbeat.

use std::{collections::BTreeMap, fs, io, path::Path};

/// Attempts a step gets per window.
pub(super) const MAX_ATTEMPTS: usize = 3;
/// The window, in seconds.
pub(super) const WINDOW_SECS: u64 = 24 * 60 * 60;

/// Step id → unix seconds of each attempt in the window.
pub(super) type Ledger = BTreeMap<String, Vec<u64>>;

/// A missing or unreadable ledger is an empty one.
pub(super) fn load(path: &Path) -> Ledger {
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn recent(times: &[u64], now: u64) -> usize {
    times
        .iter()
        .filter(|t| now.saturating_sub(**t) < WINDOW_SECS)
        .count()
}

/// Whether the step may be tried again now.
pub(super) fn under_cap(ledger: &Ledger, id: &str, now: u64) -> bool {
    ledger.get(id).is_none_or(|t| recent(t, now) < MAX_ATTEMPTS)
}

/// Adds an attempt, dropping those older than the window, and writes the ledger atomically.
///
/// # Errors
/// When the file cannot be written.
pub(super) fn record(path: &Path, id: &str, now: u64) -> io::Result<()> {
    let mut ledger = load(path);
    for times in ledger.values_mut() {
        times.retain(|t| now.saturating_sub(*t) < WINDOW_SECS);
    }
    ledger.retain(|_, t| !t.is_empty());
    ledger.entry(id.to_owned()).or_default().push(now);
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(
        &tmp,
        serde_json::to_string_pretty(&ledger).unwrap_or_else(|_| "{}".into()),
    )?;
    fs::rename(&tmp, path)
}

/// Whether the catalog makes `id` a read-and-confirm step: only the person does those, so no
/// unattended heal ever touches one.
pub(super) fn is_ack(catalog: &super::model::Catalog, id: &str) -> bool {
    catalog
        .steps
        .iter()
        .any(|s| s.id == id && s.fix.as_ref().is_some_and(|f| f.kind == super::model::FixKind::Ack))
}

/// The failing steps the health pass may fix on its own: in the catalog and applicable here,
/// `fix.kind` auto, not human, and still under the attempt cap. In catalog order.
pub(super) fn candidates(
    catalog: &super::model::Catalog,
    scope: &super::catalog::Scope,
    state: &super::model::ReadinessState,
    ledger: &Ledger,
    now: u64,
) -> Vec<String> {
    super::catalog::ordered(catalog, scope)
        .into_iter()
        .filter(|s| state.failing.contains(&s.id))
        .filter(|s| {
            !s.human
                && s.fix
                    .as_ref()
                    .is_some_and(|f| f.kind == super::model::FixKind::Auto)
        })
        .filter(|s| under_cap(ledger, &s.id, now))
        .map(|s| s.id)
        .collect()
}

/// `<machine dir>/first-heal.json`: written before the agent's first unattended run on this install.
pub(super) fn first_marker_path(dir: &Path) -> std::path::PathBuf {
    dir.join("first-heal.json")
}

/// What the first-run marker says has already happened on this install.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(super) struct FirstDone {
    pub complete: bool,
    pub heal: bool,
}

/// Reads the marker; a missing or unreadable file means nothing happened yet.
pub(super) fn read_first_marker(path: &Path) -> FirstDone {
    let v: serde_json::Value = fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    FirstDone {
        complete: v.get("complete").is_some(),
        heal: v.get("heal").is_some(),
    }
}

/// Records a phase (`complete` or `heal`) with time and step ids before it starts, so a crash
/// cannot loop it.
///
/// # Errors
/// When the file cannot be written.
pub(super) fn write_first_marker(path: &Path, phase: &str, ids: &[String], now: u64) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let mut v: serde_json::Value = fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .filter(serde_json::Value::is_object)
        .unwrap_or_else(|| serde_json::json!({}));
    v[phase] = serde_json::json!({ "at": now, "ids": ids });
    fs::write(path, v.to_string())
}

/// The failing steps a first run may do unattended: applicable here, not removed by the person,
/// not human, and not read-and-confirm. In catalog order.
pub(super) fn first_run_steps(
    catalog: &super::model::Catalog,
    scope: &super::catalog::Scope,
    state: &super::model::ReadinessState,
) -> Vec<String> {
    super::catalog::ordered(catalog, scope)
        .into_iter()
        .filter(|s| state.failing.contains(&s.id) && !state.removed.contains(&s.id))
        .filter(|s| !s.human && !is_ack(catalog, &s.id))
        .map(|s| s.id)
        .collect()
}

/// What the first-run decision looks at. `steps` is how many eligible steps fail right now.
pub(super) struct FirstRun {
    pub catalog_present: bool,
    pub gate: super::model::GateLevel,
    pub done: FirstDone,
    pub claude_signed_in: bool,
    pub steps: usize,
}

/// The next unattended move on a fresh install.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum FirstPlan {
    Nothing,
    /// The deterministic provision run (no model, no account).
    Complete,
    /// After that run: the agent finishes what is left (Claude signed in).
    Heal,
}

/// Decides the next move; asked once before the complete run and once after it. The complete run
/// needs only kun here and a gate that is not green; the agent also needs a Claude login. Each
/// phase happens once per install.
pub(super) fn first_plan(i: &FirstRun) -> FirstPlan {
    use super::model::GateLevel;
    let open = i.catalog_present && matches!(i.gate, GateLevel::Orange | GateLevel::Red) && i.steps > 0;
    if !open {
        FirstPlan::Nothing
    } else if !i.done.complete {
        FirstPlan::Complete
    } else if !i.done.heal && i.claude_signed_in {
        FirstPlan::Heal
    } else {
        FirstPlan::Nothing
    }
}

/// Whether `claude auth status --json` output says signed in.
pub(super) fn parse_logged_in(out: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(out)
        .ok()
        .and_then(|v| v.get("loggedIn")?.as_bool())
        .unwrap_or(false)
}
