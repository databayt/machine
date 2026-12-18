//! Why a message could not run at all, as something the person can act on: the chat draws it as a card, and sends the
//! message again once it is fixed.

use serde::Serialize;
use ts_rs::TS;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "driver/blocked.ts")]
pub enum BlockedWhy {
    /// The agent's program is not on this computer.
    Missing,
    /// No sign-in, or one that expired.
    Login,
    /// The account has no plan the agent may use.
    Plan,
    /// Private work that was sent to anything but the person's own Claude.
    Private,
    /// The chat is set to free and no free route is ready.
    NoFree,
    /// A web chat that is not signed in.
    Seat,
}

/// One thing the card can do. The first of a list is the one it recommends.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "driver/blocked_fix.ts")]
pub enum BlockedFix {
    Install,
    Login,
    Billing,
    /// Go on with a free model. Never offered for private work.
    Free,
    /// Run it on the person's own Claude.
    Claude,
    /// Set up the free pool.
    Pool,
    Seat,
}
