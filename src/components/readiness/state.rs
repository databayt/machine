use std::{path::PathBuf, time::Duration};

use super::{
    cards,
    catalog::{self, Scope},
    fix,
    heal,
    lock::{self, acquire_within},
    model::{Catalog, GateView, Mode, ReadinessBeat, ReadinessError, ReadinessState},
    run,
    verdict,
};

pub(super) fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

/// Now as `YYYY-MM-DDTHH:MM:SSZ`.
#[must_use]
pub fn iso_now() -> String {
    catalog::iso(now_secs())
}

/// Re-checks only `seat.<seat>.*` in the background (`--check --only …`), after the seat's cache file
/// changed. Waits up to a minute for a run that is going; never blocks the caller and never raises.
pub fn recheck_seat(seat: &str) {
    let seat = seat.to_owned();
    tauri::async_runtime::spawn(async move {
        let Ok((scope, Some(catalog))) = tokio::task::spawn_blocking(|| (Scope::current(), catalog::load(&crate::engine::kun_dir()).ok())).await else {
            return;
        };
        let ids = cards::seat_step_ids(&catalog, &scope, &seat);
        if ids.is_empty() {
            return;
        }
        let Some(_guard) = acquire_within(Duration::from_mins(1), Duration::from_secs(5)).await else { return };
        if let Err(e) = run::provision(&crate::engine::kun_dir(), Mode::Check, &ids, &scope, &mut |_| {}).await {
            tracing::debug!("the {seat} re-check did not run: {e}");
        }
    });
}

pub(super) fn ledger_path() -> Option<PathBuf> {
    crate::pack::machine_dir()
        .ok()
        .map(|d| d.join("heal-attempts.json"))
}

pub(super) fn load_all() -> (Option<Catalog>, Option<ReadinessState>) {
    let catalog = catalog::load(&crate::engine::kun_dir()).ok();
    (catalog, catalog::load_state(&crate::engine::claude_dir()))
}

/// The heartbeat's readiness field, from the state file; `None` before the first run.
#[must_use]
pub fn beat() -> Option<ReadinessBeat> {
    let state = catalog::load_state(&crate::engine::claude_dir())?;
    let catalog = catalog::load(&crate::engine::kun_dir()).ok();
    Some(verdict::beat(
        &state,
        catalog.as_ref(),
        &Scope::current(),
        now_secs(),
    ))
}

/// The doctor's verdict from the latest state: unknown (never blocking) when no state or no catalog
/// is here. Blocking: reads files.
#[must_use]
pub fn gate() -> GateView {
    let (catalog, state) = load_all();
    gate_of(catalog.as_ref(), state.as_ref(), &Scope::current())
}

/// [`gate`] over what was loaded: no catalog is unknown, never red (the setup screen leads from there).
pub(super) fn gate_of(catalog: Option<&Catalog>, state: Option<&ReadinessState>, scope: &Scope) -> GateView {
    catalog.map_or_else(GateView::default, |c| verdict::gate_view(state, c, scope))
}

/// Failing catalog steps the health pass may fix by itself (auto, under the attempt cap).
#[must_use]
pub fn failing_auto_steps() -> Vec<String> {
    let (Ok(catalog), Some(state)) = (
        catalog::load(&crate::engine::kun_dir()),
        catalog::load_state(&crate::engine::claude_dir()),
    ) else {
        return Vec::new();
    };
    let ledger = ledger_path().map(|p| heal::load(&p)).unwrap_or_default();
    heal::candidates(&catalog, &Scope::current(), &state, &ledger, now_secs())
}

/// Fixes one step with `provision.mjs --complete --only <id>`, counting the attempt. Blocking: the
/// health pass calls it from its worker thread.
///
/// # Errors
/// When the step id is bad, a run is already going, or the step is still failing afterwards.
pub fn heal_step(id: &str) -> Result<(), String> {
    if !catalog::valid_id(id) {
        return Err(ReadinessError::BadId(id.to_owned()).to_string());
    }
    if catalog::load(&crate::engine::kun_dir()).is_ok_and(|c| heal::is_ack(&c, id)) {
        return Err(format!("step {id} is read-and-confirm: only the person does it"));
    }
    let _guard = lock::acquire().map_err(|e| e.to_string())?;
    if let Some(path) = ledger_path() {
        heal::record(&path, id, now_secs()).map_err(|e| e.to_string())?;
    }
    let only = [id.to_owned()];
    let summary = tokio::runtime::Handle::try_current()
        .map_err(|e| e.to_string())?
        .block_on(run::provision(
            &crate::engine::kun_dir(),
            Mode::Complete,
            &only,
            &Scope::current(),
            &mut |_| {},
        ))
        .map_err(|e| e.to_string())?;
    if summary.failing.iter().any(|f| f == id) {
        Err("still failing after the fix".to_owned())
    } else {
        Ok(())
    }
}

/// The terminal line for `kind` (`fix`, `uninstall`, `bootstrap`) and the step `id`, rebuilt here from
/// kun's catalog; the page never sends command text. The terminal feature runs it in its own tab.
///
/// # Errors
/// On an unknown kind, an unsafe or unknown id, a step without that terminal line, or no catalog.
pub fn terminal_fix_line(kind: &str, id: Option<&str>) -> Result<String, String> {
    let kun = crate::engine::kun_dir();
    // Refused before anything is read from disk.
    if matches!(kind, "fix" | "uninstall") && id.is_none_or(|i| !catalog::valid_id(i)) {
        return Err("not a step id".to_owned());
    }
    let catalog = if matches!(kind, "fix" | "uninstall") {
        Some(catalog::load(&kun).map_err(|e| e.to_string())?)
    } else {
        None
    };
    fix::resolve_line(fix::LineShell::host(), &kun, catalog.as_ref(), kind, id).map_err(|e| e.to_string())
}

/// Single-quotes text for a POSIX shell.
#[must_use]
pub fn shell_quote(text: &str) -> String {
    fix::shell_quote(text)
}
