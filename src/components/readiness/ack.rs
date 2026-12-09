use std::path::Path;

use super::model::{FixKind, ReadinessError};

/// What `readiness_ack` serialises: step id to the ISO time the person confirmed it.
type Acks = std::collections::BTreeMap<String, String>;

/// Where confirmations live, under the machine folder.
pub(super) fn acks_path(dir: &Path) -> std::path::PathBuf {
    dir.join("acks.json")
}

/// Serialises writers of `acks.json` inside this process.
static ACK_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// Records that the person confirmed read-and-confirm step `id` in `<dir>/acks.json`. Idempotent:
/// a second call only refreshes the time. The step must be in the catalog with `fix.kind` ack.
///
/// # Errors
/// On an unsafe id, an id that is not an ack step of the catalog, or when the file cannot be written.
pub(super) fn ack(
    dir: &Path,
    catalog: &super::model::Catalog,
    id: &str,
    now: u64,
) -> Result<(), ReadinessError> {
    if !super::catalog::valid_id(id) {
        return Err(ReadinessError::BadId(id.to_owned()));
    }
    let step = catalog
        .steps
        .iter()
        .find(|s| s.id == id)
        .ok_or_else(|| ReadinessError::UnknownStep(id.to_owned()))?;
    if step.fix.as_ref().is_none_or(|f| f.kind != FixKind::Ack) {
        return Err(ReadinessError::NotAck(id.to_owned()));
    }
    let _lock = ACK_LOCK.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let path = acks_path(dir);
    // A missing or damaged file starts over: the person's next confirmation rewrites it.
    let mut acks: Acks = std::fs::read(&path)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default();
    acks.insert(id.to_owned(), super::catalog::iso(now));
    let io = |e: std::io::Error| ReadinessError::Other(format!("could not save the confirmation: {e}"));
    std::fs::create_dir_all(dir).map_err(io)?;
    let text = serde_json::to_string_pretty(&acks).map_err(|e| ReadinessError::Other(e.to_string()))?;
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, text).map_err(io)?;
    std::fs::rename(&tmp, &path).map_err(io)
}
