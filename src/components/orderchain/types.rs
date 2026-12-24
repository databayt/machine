use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Why something did not happen. The first few are codes the screen has words for; `Said` is somebody else's sentence.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub(super) enum LoopError {
    #[error("no-access")]
    NoAccess,
    #[error("no-clone")]
    NoClone,
    /// The clone is older than the loop.
    #[error("old-clone")]
    OldClone,
    #[error("not-installed")]
    NotInstalled,
    #[error("no-node")]
    NoNode,
    #[error("busy")]
    Busy,
    #[error("bad-input")]
    Bad,
    #[error("{0}")]
    Said(String),
}

impl Serialize for LoopError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// What the selects say. The clone checks each word against its own lists.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize, TS)]
#[ts(export, export_to = "orderchain/types.ts")]
pub struct Want {
    pub line: String,
    pub issue: Option<String>,
    pub band: Option<String>,
    pub hero: Option<String>,
    pub ask: Option<String>,
    /// How much care is taken: the clone lists the levels.
    pub level: Option<String>,
}

/// What the worker is doing. `turn` goes up each time the run on disk changed, so the screen knows when to read it again.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "orderchain/types.ts")]
pub struct Now {
    /// The run it works on, or last worked on.
    pub run: Option<String>,
    /// `model`, `pictures`, `render`, or null while it rests.
    pub doing: Option<String>,
    /// Pictures there, of how many.
    pub done: u32,
    pub total: u32,
    pub turn: u32,
    /// Runs from another door that wait their turn.
    pub waiting: u32,
    /// Why it stopped before a person was needed.
    pub error: Option<String>,
}
