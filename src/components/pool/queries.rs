use std::sync::{LazyLock, Mutex, PoisonError};

use super::{
    donor::{self, Snapshot, ToolPaths, Tools},
    model::DonorStatus,
};
use crate::network::resources::{self, RealProbe};

pub(super) static STATE: LazyLock<Mutex<DonorStatus>> = LazyLock::new(|| Mutex::new(DonorStatus { state: "off".into(), ..DonorStatus::default() }));

pub(super) fn set_state(f: impl FnOnce(&mut DonorStatus)) {
    f(&mut STATE.lock().unwrap_or_else(PoisonError::into_inner));
}

pub(super) fn tool_paths() -> ToolPaths {
    ToolPaths { whisper: crate::tools::find("whisper-cli"), ffmpeg: crate::tools::find("ffmpeg"), blender: crate::tools::find("blender") }
}

/// Reads the machine (blocking: shell-outs and a directory walk) into what the rules look at.
pub(super) fn snapshot() -> Snapshot {
    let share = crate::settings::load().map(|s| s.share).unwrap_or_default();
    let paths = tool_paths();
    let p = RealProbe;
    let models = donor::find_models(&donor::model_dirs()).iter().filter_map(|m| m.file_name().map(|n| n.to_string_lossy().into_owned())).collect();
    Snapshot {
        share,
        on_ac: resources::power(&p).map(|w| w.on_ac),
        idle_secs: resources::idle_secs(&p),
        ram_free: resources::ram_free(&p).map(|n| n as f64),
        disk_free: crate::network::host::Host::disk_free_bytes(&crate::network::host::RealHost).map(|n| n as f64),
        has_gpu: None,
        tools: Tools { whisper: paths.whisper.is_some(), ffmpeg: paths.ffmpeg.is_some(), blender: paths.blender.is_some() },
        models,
        doctor_red: crate::readiness::gate().level == crate::readiness::GateLevel::Red,
    }
}

/// The donor state for a snapshot (not while a job runs).
pub(super) fn status_for(s: &Snapshot) -> DonorStatus {
    let (state, reason) = match donor::gate(s) {
        Ok(()) => ("eligible", None),
        Err(donor::Why::Off) => ("off", None),
        Err(w) => ("waiting", Some(w.code().to_owned())),
    };
    DonorStatus {
        state: state.into(),
        reason,
        kinds_available: donor::kinds_available(&s.tools),
        on_ac: s.on_ac,
        idle_secs: s.idle_secs,
        job: None,
        last_error: STATE.lock().unwrap_or_else(PoisonError::into_inner).last_error.clone(),
    }
}

pub(super) async fn evaluate() -> Option<(Snapshot, DonorStatus)> {
    let snap = tokio::task::spawn_blocking(snapshot).await.ok()?;
    let status = status_for(&snap);
    Some((snap, status))
}
