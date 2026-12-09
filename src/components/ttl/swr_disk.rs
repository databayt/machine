//! The snapshot file behind [`Swr`]: where it lives, reading it back and writing it.

use std::{
    path::PathBuf,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use serde::{Serialize, de::DeserializeOwned};

use super::Swr;

impl<K, V> Swr<K, V>
where
    K: PartialEq + Clone + Serialize + Send + Sync + 'static,
    V: Clone + Serialize + DeserializeOwned + Send + Sync + 'static,
{
    pub(super) fn file(&self) -> Option<PathBuf> {
        let dir = self.dir.clone().or_else(|| {
            dirs::cache_dir().map(|d| d.join("org.databayt.machine").join("snapshots"))
        })?;
        Some(dir.join(format!("{}.json", self.name)))
    }

    pub(super) fn load(&self, key: &K) -> Option<(SystemTime, V)> {
        let path = self.file()?;
        let text = std::fs::read_to_string(&path).ok()?;
        let parsed: Option<(SystemTime, V)> = (|| {
            let doc: serde_json::Value = serde_json::from_str(&text).ok()?;
            if doc.get("key")? != &serde_json::to_value(key).ok()? {
                return None;
            }
            let secs = doc.get("at")?.as_u64()?;
            let value = serde_json::from_value(doc.get("value")?.clone()).ok()?;
            Some((UNIX_EPOCH + Duration::from_secs(secs), value))
        })();
        if parsed.is_none() {
            // An unreadable snapshot (an older shape) is dropped; a snapshot for another key is left.
            let other_key = serde_json::from_str::<serde_json::Value>(&text)
                .ok()
                .and_then(|d| d.get("key").cloned())
                .is_some_and(|k| Some(k) != serde_json::to_value(key).ok());
            if !other_key {
                let _ = std::fs::remove_file(&path);
            }
        }
        parsed
    }

    pub(super) fn save(&self, key: &K, at: SystemTime, value: &V) {
        let Some(path) = self.file() else { return };
        let (Ok(key), Ok(value)) = (serde_json::to_value(key), serde_json::to_value(value)) else {
            return;
        };
        let secs = at.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
        let doc = serde_json::json!({ "key": key, "at": secs, "value": value });
        let Some(dir) = path.parent() else { return };
        let write = || -> std::io::Result<()> {
            std::fs::create_dir_all(dir)?;
            let tmp = path.with_extension("json.tmp");
            std::fs::write(&tmp, doc.to_string())?;
            std::fs::rename(&tmp, &path)
        };
        if let Err(e) = write() {
            tracing::debug!("snapshot {} not saved: {e}", self.name);
        }
    }
}
