use std::{sync::PoisonError, time::Instant};

use tauri::{Runtime, ipc::Invoke};

use super::{DriverModels, DriverStatus, DriverKind, locate::detect, models::{MODEL_CACHE, read_models}};

/// `driver_models` — what `kind` can run, for the model picker. Cached for an hour; a list that cannot be
/// read is empty and free text (nothing is cached, so the next ask tries again).
#[tauri::command]
async fn driver_models(kind: DriverKind) -> DriverModels {
    let hit = MODEL_CACHE.lock().unwrap_or_else(PoisonError::into_inner).get(kind, Instant::now());
    if let Some(models) = hit {
        return models;
    }
    match read_models(kind).await {
        Some(models) => {
            MODEL_CACHE.lock().unwrap_or_else(PoisonError::into_inner).put(kind, Instant::now(), models.clone());
            models
        }
        None => DriverModels { kind, models: Vec::new(), free_text: true, efforts: Vec::new() },
    }
}

/// `drivers` — which agent CLIs this machine has.
#[tauri::command(async)]
fn drivers() -> Vec<DriverStatus> {
    detect()
}


/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![drivers, driver_models]
}
