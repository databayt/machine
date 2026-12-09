//! Linux: which kind of desktop session this is, from the environment. Pure (the environment is passed in), so
//! the tests need no session. It decides what is possible: on X11 Kun can capture any window and send input
//! through `XTest`; on Wayland the compositor forbids both to ordinary apps, and only the accessibility bus
//! (AT-SPI) still works.
#![cfg_attr(not(target_os = "linux"), allow(dead_code, reason = "only the Linux backend reads the session; the tests run everywhere"))]

/// The kind of session.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Session {
    X11,
    Wayland,
    /// Neither `DISPLAY` nor `WAYLAND_DISPLAY` is set: a terminal-only or headless login.
    None,
}

/// What a Wayland session is told when it asks for something only X11 allows.
pub(super) const WAYLAND_LIMIT: &str = "Wayland does not allow apps to capture other windows or send input; log in to an X11 session";
/// What a session with no display is told.
pub(super) const NO_DISPLAY: &str = "there is no graphical session here (neither DISPLAY nor WAYLAND_DISPLAY is set)";
/// What AT-SPI being off is told (the permission of Linux).
pub(super) const NEEDS_A11Y: &str = "turn on accessibility (gsettings set org.gnome.desktop.interface toolkit-accessibility true), then log out and in again";

/// The session of an environment. `XDG_SESSION_TYPE` says it when it can; otherwise the display variables do.
/// A Wayland session that also has `DISPLAY` (`XWayland`) is Wayland: the X server there shows only the legacy
/// windows, so treating it as X11 would capture a black screen.
#[must_use]
pub(super) fn detect(var: impl Fn(&str) -> Option<String>) -> Session {
    let set = |k: &str| var(k).is_some_and(|v| !v.trim().is_empty());
    match var("XDG_SESSION_TYPE").map(|v| v.trim().to_lowercase()).as_deref() {
        Some("wayland") => return Session::Wayland,
        Some("x11") if set("DISPLAY") => return Session::X11,
        _ => {}
    }
    if set("WAYLAND_DISPLAY") {
        Session::Wayland
    } else if set("DISPLAY") {
        Session::X11
    } else {
        Session::None
    }
}
