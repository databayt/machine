//! How much an agent may do on its own in a run, and the CLI flag for it.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// How much an agent may do on its own in a run. `Plan` makes the first answer a plan. `ReadOnly` is what the
/// chat bus asks of a reviewing agent: it may read and never change anything (Claude and Antigravity plan mode,
/// Codex `--sandbox read-only`, opencode's plan agent; Hermes has no such mode and refuses it).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "driver/permission.ts")]
#[serde(rename_all = "lowercase")]
pub enum PermissionMode {
    #[default]
    Auto,
    Plan,
    ReadOnly,
    /// Claude Code's default: it asks the person before each step that changes something.
    Manual,
    /// Edits go through, anything else asks.
    AcceptEdits,
    /// Nothing asks. Deny rules and hooks still hold.
    Bypass,
}

impl PermissionMode {
    /// The allow-list for what the UI sends: `"plan"` and `"auto"`; anything else is auto.
    #[must_use]
    pub fn parse(raw: Option<&str>) -> Self {
        match raw {
            Some("plan") => Self::Plan,
            _ => Self::Auto,
        }
    }

    /// The mode the person cycled to in the chat (shift+tab), by its saved name. Read-only is not theirs to pick.
    #[must_use]
    pub fn chosen(raw: &str) -> Option<Self> {
        Some(match raw {
            "auto" => Self::Auto,
            "plan" => Self::Plan,
            "manual" => Self::Manual,
            "acceptedits" => Self::AcceptEdits,
            "bypass" => Self::Bypass,
            _ => return None,
        })
    }

    #[must_use]
    pub const fn flag(self) -> &'static str {
        match self {
            Self::Auto => "auto",
            Self::Plan | Self::ReadOnly => "plan",
            Self::Manual => "manual",
            Self::AcceptEdits => "acceptEdits",
            Self::Bypass => "bypassPermissions",
        }
    }

    /// Whether the run only plans or reads.
    #[must_use]
    pub const fn plans(self) -> bool {
        matches!(self, Self::Plan | Self::ReadOnly)
    }

    /// Whether the run may stop to ask, so it needs somebody to answer.
    #[must_use]
    pub const fn asks(self) -> bool {
        matches!(self, Self::Manual | Self::AcceptEdits)
    }

    /// Whether the run may not change anything.
    #[must_use]
    pub const fn read_only(self) -> bool {
        matches!(self, Self::ReadOnly)
    }
}
