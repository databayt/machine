use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// A newer version that is ready to install.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "health/types.ts")]
pub struct UpdateInfo {
    /// True when this version is already installed on disk (macOS, Linux) or downloaded and verified
    /// (Windows, installs when the app quits) and only a restart or a quit is missing.
    pub staged: bool,
    pub version: String,
    pub current: String,
    pub notes: Option<String>,
}

#[derive(Debug, thiserror::Error)]
pub enum UpdaterError {
    #[error("update check failed: {0}")]
    Check(String),
    #[error("no update to install; check again first")]
    Nothing,
    #[error("install failed: {0}")]
    Install(String),
}

impl Serialize for UpdaterError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}
