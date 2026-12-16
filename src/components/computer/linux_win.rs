//! Linux: apps and windows as the accessibility bus and the X server give them. On X11 a window is an X window
//! and its accessibility twin is found by process, title and place; on Wayland a window is an accessibility
//! frame, given an id of its own.

use atspi::ObjectRefOwned;

use super::{
    backend::{AppInfo, BResult, BackendError, WindowInfo},
    linux_apps,
    linux_atspi::Atspi,
    linux_desktop::Entry,
    linux_roles::match_window,
    linux_x11::{X11, Xw},
    scale::Pt,
};

/// The apps on the accessibility bus that have a window, as the rest of the backend names apps.
///
/// # Errors
/// `PermissionDenied` when the bus is off.
pub(super) fn bus_apps(at: &Atspi, entries: &[Entry]) -> BResult<Vec<AppInfo>> {
    let mut out: Vec<AppInfo> = Vec::new();
    for a in at.apps()?.into_iter().filter(|a| a.pid != 0) {
        if at.windows_of(&a.obj).map_or(true, |w| w.is_empty()) {
            continue;
        }
        let mut info = linux_apps::info_of(a.pid, entries);
        if info.name.starts_with("Process ") && !a.name.is_empty() {
            info.name.clone_from(&a.name);
        }
        if !out.iter().any(|o| o.id == info.id) {
            out.push(info);
        }
    }
    Ok(out)
}

/// The windows of an app on the accessibility bus, each given an id.
///
/// # Errors
/// `PermissionDenied` when the bus is off.
pub(super) fn bus_windows(at: &Atspi, entries: &[Entry], app: &str) -> BResult<Vec<WindowInfo>> {
    let mut first = true;
    let mut out = Vec::new();
    for a in at.apps()?.into_iter().filter(|a| a.pid != 0 && linux_apps::info_of(a.pid, entries).id == app) {
        for w in at.windows_of(&a.obj)? {
            let on = w.frame[2] > 0.0;
            out.push(WindowInfo { id: at.register(&w.obj), app: app.to_owned(), title: w.title, frame: w.frame, on_screen: on, main: on && std::mem::take(&mut first) });
        }
    }
    Ok(out)
}

/// The window that shows at a point of the screen.
pub(super) fn top_at(x: &X11, p: Pt) -> Option<Xw> {
    x.stacking().into_iter().rev().find(|w| w.mapped && !w.minimized && within(w.rect.frame(), p))
}

fn within(f: [f64; 4], p: Pt) -> bool {
    p.x >= f[0] && p.y >= f[1] && p.x < f[0] + f[2] && p.y < f[1] + f[3]
}

/// The accessibility window of an X11 window: same process, then the frame that matches its title and place.
///
/// # Errors
/// `AxWindowUnresolvable` when the window is gone or has no accessibility twin.
pub(super) fn x_root(at: &Atspi, x: &X11, window: u64) -> BResult<ObjectRefOwned> {
    let w = x.window(u32::try_from(window).unwrap_or(0)).ok_or_else(|| BackendError::AxWindowUnresolvable(format!("window {window} is gone")))?;
    let app = at.apps()?.into_iter().find(|a| a.pid == w.pid).ok_or_else(|| BackendError::AxWindowUnresolvable(format!("window {window} has no accessibility application (the app may not expose one, or accessibility is off)")))?;
    let frames = at.windows_of(&app.obj)?;
    let keyed: Vec<(String, [f64; 4])> = frames.iter().map(|f| (f.title.clone(), f.frame)).collect();
    match_window(&keyed, &w.title, w.rect.frame()).and_then(|i| frames.get(i)).map(|f| f.obj.clone()).ok_or_else(|| BackendError::AxWindowUnresolvable(format!("window {window} has no matching accessibility window")))
}
