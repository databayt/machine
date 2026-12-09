use serde::Serialize;
use ts_rs::TS;

/// One launcher and where it stands on this computer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "launchers/types.ts")]
pub struct LauncherRow {
    pub id: String,
    pub name: String,
    /// The exact command the shell runs, bypass flag included.
    pub command: String,
    pub bypass: bool,
    pub bypass_note: Option<String>,
    /// The program is on this computer.
    pub installed: bool,
    /// The launcher is in the managed block.
    pub enabled: bool,
    /// The readiness step that installs the program.
    pub needs: Option<String>,
}

/// Everything the Agents settings page draws.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "launchers/types.ts")]
pub struct LaunchersView {
    /// False when kun has no launchers file on this computer yet.
    pub found: bool,
    pub rows: Vec<LauncherRow>,
    /// The shell files the block lives in (`~/.zshrc`, …).
    pub files: Vec<String>,
}

#[derive(Debug, thiserror::Error)]
pub enum LauncherError {
    #[error("kun has no launchers file here ({0}); update the kun checkout")]
    NoCatalog(String),
    #[error("the launchers file is damaged: {0}")]
    Bad(String),
    #[error("not a launcher: {0}")]
    Unknown(String),
    #[error("could not write {0}: {1}")]
    Write(String, String),
    #[error("{0}")]
    Other(String),
}

impl Serialize for LauncherError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}
