use std::time::Duration;

use tauri::{AppHandle, Emitter, Runtime, ipc::Channel};

use crate::model::ladder;

use super::{
    catalog::{self, Scope},
    heal,
    lock::{self, acquire_doctor_within, acquire_person},
    model::{GateLevel, GateView, Mode, ReadinessError, RunEvent},
    repair::heal_run,
    run,
    state::{load_all, now_secs},
    verdict,
};

/// Eligible failing steps now, with the gate level.
async fn first_run_view(scope: Scope) -> Option<(GateLevel, Vec<String>)> {
    tokio::task::spawn_blocking(move || {
        let (catalog, state) = load_all();
        let catalog = catalog?;
        let level = verdict::gate_view(state.as_ref(), &catalog, &scope).level;
        let ids = state
            .as_ref()
            .map(|s| heal::first_run_steps(&catalog, &scope, s))
            .unwrap_or_default();
        Some((level, ids))
    })
    .await
    .ok()
    .flatten()
}

/// After the launch doctor, once per install: when kun is here and the gate is not green, run the
/// deterministic complete over the person's failing non-human steps (no model, no account), then,
/// if steps still fail and a brain is ready (any signed-in agent, opencode's free model, a free route),
/// let the agent finish them. Each phase writes its
/// marker first, so a crash never loops it. Tells the webview with `readiness:autoheal`
/// (`start`/`end`), the runner's events on `readiness:event` and the agent's on `readiness:heal-event`.
async fn first_run<R: Runtime>(app: &AppHandle<R>, scope: &Scope, fresh: bool) {
    let Ok(dir) = crate::pack::machine_dir() else { return };
    let marker = heal::first_marker_path(&dir);
    // Later launches only finish a first run that began (the agent phase after a sign-in).
    if !fresh && !marker.exists() {
        return;
    }
    let mut started = false;
    for _ in 0..2 {
        let done = heal::read_first_marker(&marker);
        let Some((gate, ids)) = first_run_view(scope.clone()).await else { break };
        let signed = if done.complete && !done.heal { !ladder::rungs_now().await.is_empty() } else { false };
        let plan = heal::first_plan(&heal::FirstRun {
            catalog_present: true,
            gate,
            done,
            brain_ready: signed,
            steps: ids.len(),
        });
        if plan == heal::FirstPlan::Nothing {
            break;
        }
        let phase = if plan == heal::FirstPlan::Complete { "complete" } else { "heal" };
        let Ok(_guard) = lock::acquire() else { break };
        if heal::write_first_marker(&marker, phase, &ids, now_secs()).is_err() {
            break;
        }
        if !started {
            started = true;
            let _ = app.emit("readiness:autoheal", serde_json::json!({ "phase": "start", "ids": ids }));
        }
        if plan == heal::FirstPlan::Complete {
            let sink = app.clone();
            let result = run::provision(&crate::engine::kun_dir(), Mode::Complete, &ids, scope, &mut |e| {
                let _ = sink.emit("readiness:event", e);
            })
            .await;
            if let Err(e) = result {
                tracing::debug!("the first complete run failed: {e}");
            }
        } else {
            let sink = app.clone();
            if let Err(e) = heal_run(&ids, |e| {
                let _ = sink.emit("readiness:heal-event", e);
            })
            .await
            {
                tracing::debug!("the first agent run failed: {e}");
            }
        }
    }
    if started {
        if let Ok(g) = gate_now(scope.clone()).await {
            let _ = app.emit("readiness:gate", g);
        }
        let _ = app.emit("readiness:autoheal", serde_json::json!({ "phase": "end" }));
    }
}

/// The gate verdict after a run, from the state the run just wrote.
pub(super) async fn gate_now(scope: Scope) -> Result<GateView, ReadinessError> {
    tokio::task::spawn_blocking(move || {
        let (catalog, state) = load_all();
        let catalog = catalog.ok_or_else(|| {
            ReadinessError::NoCatalog(catalog::catalog_path(&crate::engine::kun_dir()).display().to_string())
        })?;
        Ok(verdict::gate_view(state.as_ref(), &catalog, &scope))
    })
    .await
    .map_err(|e| ReadinessError::Other(e.to_string()))?
}

/// Runs `mode` over `only`, streaming its events, then reports the gate.
pub(super) async fn run_gate(
    mode: Mode,
    only: &[String],
    scope: Scope,
    channel: &Channel<RunEvent>,
) -> Result<GateView, ReadinessError> {
    if !only.is_empty() {
        let _guard = acquire_person().await?;
        run::provision(&crate::engine::kun_dir(), mode, only, &scope, &mut |e| {
            let _ = channel.send(e);
        })
        .await?;
    }
    gate_now(scope).await
}

/// The doctor on its own, once per launch, in the background: when no state exists, kun's catalog
/// changed since the state, or the app version differs from the one that last ran it. Check mode,
/// gate steps only. Skips quietly while another readiness run holds the lock. Tells the webview
/// through `readiness:event` (each runner event) and `readiness:gate` (the verdict at the end).
pub(super) async fn auto_doctor<R: Runtime>(app: AppHandle<R>) {
    // Let the window come up first.
    tokio::time::sleep(Duration::from_secs(4)).await;
    doctor_then_first_run(app).await;
}

/// The Install screen finished: kun and its catalog are on this computer now, and the launch doctor
/// (which ran before the catalog existed and found nothing) never runs again, so run the same path once:
/// the doctor, then the first-run auto setup.
pub async fn after_install<R: Runtime>(app: AppHandle<R>) {
    doctor_then_first_run(app).await;
}

async fn doctor_then_first_run<R: Runtime>(app: AppHandle<R>) {
    let version = app.package_info().version.to_string();
    let marker = crate::pack::machine_dir().ok().map(|d| verdict::doctor_marker_path(&d));
    let last = marker.as_deref().and_then(verdict::read_doctor_marker);
    // A fresh install has never run the doctor; an existing one is never touched unattended.
    let fresh = last.is_none();
    let Ok((scope, Some(catalog), state)) = tokio::task::spawn_blocking(|| {
        let (catalog, state) = load_all();
        (Scope::current(), catalog, state)
    })
    .await
    else {
        return;
    };
    if verdict::needs_doctor(state.as_ref(), &catalog, last.as_deref(), &version) {
        let ids = verdict::gate_ids(&catalog, &scope);
        if !ids.is_empty() {
            // Another run is going: wait for it to end instead of marking the doctor as done. A marker
            // written now would make the next launch skip the doctor and the first-run auto setup.
            let Some(guard) = acquire_doctor_within(Duration::from_mins(10), Duration::from_secs(5)).await else {
                return;
            };
            // The page learns the lock is taken, so it shows a run and never offers a button that would find it Busy.
            let _ = app.emit("readiness:doctor", serde_json::json!({ "phase": "start" }));
            let sink = app.clone();
            let result = run::provision(&crate::engine::kun_dir(), Mode::Check, &ids, &scope, &mut |e| {
                let _ = sink.emit("readiness:event", e);
            })
            .await;
            drop(guard);
            let cancelled = matches!(&result, Ok(s) if s.cancelled);
            if let Err(e) = &result {
                tracing::debug!("the automatic doctor did not run: {e}");
            }
            let _ = app.emit("readiness:doctor", serde_json::json!({ "phase": "end", "cancelled": cancelled }));
            // A cancelled doctor (a person's action pre-empted it) leaves no marker: it runs again next launch.
            if cancelled {
                return;
            }
        }
        if let Some(m) = &marker {
            let _ = verdict::write_doctor_marker(m, &version);
        }
        if let Ok(g) = gate_now(scope.clone()).await {
            let _ = app.emit("readiness:gate", g);
        }
    }
    first_run(&app, &scope, fresh).await;
}
