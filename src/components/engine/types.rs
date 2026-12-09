use serde::Serialize;
use ts_rs::TS;

#[derive(Debug, thiserror::Error)]
pub enum EngineError {
    #[error("no kun checkout at {0}")]
    NoCheckout(String),
    #[error("{0} is not installed or not on a known path")]
    NotInstalled(&'static str),
    #[error("{0}")]
    Unsupported(&'static str),
    #[error("could not run {0}: {1}")]
    Spawn(&'static str, std::io::Error),
    #[error("{0} timed out after {1}s")]
    Timeout(&'static str, u64),
    #[error("cannot read {0}: {1}")]
    Read(String, std::io::Error),
}

impl Serialize for EngineError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// Result of the last `health` run.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "engine/types.ts")]
pub struct HealthReport {
    pub ok: bool,
    /// Unix seconds when it finished.
    pub at: u32,
    /// ANSI-stripped output, capped.
    pub output: String,
}

/// The kun checkout: where it is, which commit, how far behind its upstream.
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "engine/types.ts")]
pub struct EngineStatus {
    pub dir: String,
    pub exists: bool,
    pub branch: Option<String>,
    pub sha: Option<String>,
    pub subject: Option<String>,
    /// Commits upstream has that this checkout lacks. `None` when it could not be checked.
    pub behind: Option<u32>,
    /// Uncommitted changes in the checkout (an update may refuse).
    pub dirty: bool,
    pub health: Option<HealthReport>,
    /// Why part of the status is missing (offline, no git, ...).
    pub note: Option<String>,
}

/// What `update` did.
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "engine/types.ts")]
pub struct UpdateReport {
    pub ok: bool,
    pub up_to_date: bool,
    pub before: Option<String>,
    pub after: Option<String>,
    pub output: String,
}

/// The live state file (`~/.claude/state/aware.md`).
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "engine/types.ts")]
pub struct LiveState {
    pub path: String,
    pub exists: bool,
    pub text: String,
}
