//! Linux: the names the agent sees for AT-SPI roles, and the matching of an X11 window to its accessibility
//! frame. Pure, so both are tested on every system.
#![cfg_attr(not(target_os = "linux"), allow(dead_code, reason = "only the Linux backend reads AT-SPI; the tests run everywhere"))]

/// The role words the agent knows, from an AT-SPI role name (`push button`, `entry`, `menu item`, ...).
/// Anything not in the table keeps its own name, which is already plain English.
#[must_use]
pub(super) fn role_word(atspi: &str) -> String {
    match atspi.trim() {
        "push button" | "button" => "button",
        "entry" | "password text" => "text field",
        "frame" | "dialog" | "alert" | "file chooser" => "window",
        "toggle button" => "check box",
        "page tab" => "tab item",
        "page tab list" => "tab",
        "tool bar" | "toolbar" => "tool bar",
        "label" | "static" | "text" => "text",
        other => return other.to_owned(),
    }
    .to_owned()
}

/// The longest title an element carries to the agent.
pub(super) const TITLE_MAX: usize = 120;

/// A title cut to [`TITLE_MAX`] characters.
#[must_use]
pub(super) fn clip(title: &str) -> String {
    title.chars().take(TITLE_MAX).collect()
}

/// The index of the accessibility frame that is this window: the same title and the same place, else the same
/// place, else the same title, else the only one. `frames` are `(title, [x, y, w, h])`.
#[must_use]
pub(super) fn match_window(frames: &[(String, [f64; 4])], title: &str, frame: [f64; 4]) -> Option<usize> {
    let near = |a: [f64; 4], b: [f64; 4]| a.iter().zip(b).all(|(x, y)| (x - y).abs() <= 24.0);
    let same_title = |t: &str| !title.is_empty() && t == title;
    frames
        .iter()
        .position(|(t, f)| same_title(t) && near(*f, frame))
        .or_else(|| frames.iter().position(|(_, f)| near(*f, frame)))
        .or_else(|| frames.iter().position(|(t, _)| same_title(t)))
        .or_else(|| (frames.len() == 1).then_some(0))
}

/// The action to run for a click: the first of the usual names, else the first action.
#[must_use]
pub(super) fn click_action(names: &[String]) -> Option<usize> {
    ["click", "press", "activate", "jump", "toggle", "select", "open"].iter().find_map(|w| names.iter().position(|n| n.eq_ignore_ascii_case(w))).or_else(|| (!names.is_empty()).then_some(0))
}

/// The id a window of a Wayland session is given: a counter in the high half of the range, so it never
/// collides with an X11 window id.
#[must_use]
pub(super) fn virtual_id(counter: u64) -> u64 {
    (1_u64 << 40) | counter
}

/// Whether a window id is one of those.
#[must_use]
pub(super) fn is_virtual(id: u64) -> bool {
    id >= (1_u64 << 40)
}
