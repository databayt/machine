//! Linux: the rectangles to hide in a capture. The X11 backend copies the screen, then paints every window of a
//! non-granted app solid black from the bottom of the stacking order to the top, putting the original pixels
//! back over each granted window. The maths is shared with Windows (`windows_geom`), and tested there; this file
//! only turns `_NET_CLIENT_LIST_STACKING` rows into layers.
#![cfg_attr(not(target_os = "linux"), allow(dead_code, reason = "only the Linux backend masks; the tests run everywhere"))]

use super::windows_geom::{Layer, PxRect};

/// One window of the stacking list.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Stacked {
    pub(super) app: String,
    pub(super) rect: PxRect,
    pub(super) mapped: bool,
}

/// The layers of a capture, bottom first. `stacking` is the window manager's list, bottom first as EWMH gives
/// it. Unmapped windows are not drawn and are left out.
#[must_use]
pub(super) fn layers(stacking: &[Stacked], exclude: &[String]) -> Vec<Layer> {
    stacking.iter().filter(|w| w.mapped).map(|w| Layer { rect: w.rect, hidden: exclude.contains(&w.app) }).collect()
}
