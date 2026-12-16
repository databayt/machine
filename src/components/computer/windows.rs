//! The Windows backend: GDI for pictures (non-granted apps masked), `SendInput` for the real pointer and
//! keyboard, UI Automation and posted window messages for one app in the background, the process and window
//! lists for apps, `CF_UNICODETEXT` for the clipboard. Win32 only, through the `windows` crate.
//!
//! This file only routes: the work is in `windows_capture` (displays, pictures), `windows_input` (events),
//! `windows_act` (the background tier), `windows_uia` (UI Automation), `windows_apps` (apps, windows),
//! `windows_clip` (clipboard), `windows_proc` (processes, elevation) and `windows_keys`, `windows_geom`,
//! `windows_roles` (pure). Every call runs with COM started on its thread and per-monitor DPI awareness, because
//! the executor calls from pool threads that have neither.
//!
//! Limits that are the system's, not ours: an app that runs as administrator cannot be driven by a normal one
//! (UIPI) and is refused with that reason; a Store app is listed as the shell that hosts it; there is no
//! Secure Input on Windows, so `secure_input_active` is false and password fields are refused in the gate.
#![allow(unsafe_code, reason = "starts COM and sets DPI awareness on the calling thread")]

use image::RgbaImage;
use windows::Win32::{
    System::Com::{COINIT_MULTITHREADED, CoInitializeEx},
    UI::HiDpi::{DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, SetThreadDpiAwarenessContext},
};

use super::{
    backend::{AppInfo, BResult, Backend, Button, Capture, DisplayInfo, Element, Permissions, Target, WindowInfo},
    scale::Pt,
    windows_act, windows_apps, windows_capture, windows_clip, windows_input,
    windows_uia::Cache,
};

/// The backend of a Windows PC.
#[derive(Default)]
pub(super) struct WinBackend {
    /// The latest UI Automation tree of each window, so an element index means what it meant when listed.
    cache: Cache,
    /// The button held down by `pointer_button`, so a move while it is down is a drag (the system does it).
    held: std::sync::Mutex<Option<Button>>,
}

thread_local! {
    static READY: () = {
        // SAFETY: starts COM in the multi-threaded apartment on this thread, once. `RPC_E_CHANGED_MODE` (a
        // different apartment already) and `S_FALSE` (already started) are fine: the objects used are free-threaded.
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let _ = SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        }
    };
}

/// Prepares the calling thread and runs `f`.
fn on_thread<T>(f: impl FnOnce() -> T) -> T {
    READY.with(|()| ());
    f()
}

impl Backend for WinBackend {
    fn permissions(&self) -> Permissions {
        Permissions {
            accessibility: true,
            screen_recording: true,
            notes: vec!["Windows asks for no grant. An app that runs as administrator cannot be driven by Kun unless Kun runs as administrator too (UIPI).".to_owned()],
        }
    }
    fn displays(&self) -> BResult<Vec<DisplayInfo>> {
        on_thread(windows_capture::displays)
    }
    fn capture_display(&self, display: u32, exclude: &[String]) -> BResult<Capture> {
        on_thread(|| windows_capture::capture_display(display, exclude))
    }
    fn list_apps(&self) -> BResult<Vec<AppInfo>> {
        Ok(on_thread(windows_apps::list_apps))
    }
    fn resolve_app(&self, query: &str) -> BResult<AppInfo> {
        on_thread(|| windows_apps::resolve(query))
    }
    fn frontmost_app(&self) -> BResult<Option<AppInfo>> {
        Ok(on_thread(windows_apps::frontmost))
    }
    fn open_app(&self, app: &AppInfo) -> BResult<()> {
        on_thread(|| windows_apps::open(app))
    }
    fn focus_app(&self, app: &AppInfo) -> BResult<()> {
        on_thread(|| windows_apps::focus(&app.id))
    }
    fn list_windows(&self, app: &str) -> BResult<Vec<WindowInfo>> {
        Ok(on_thread(|| windows_apps::app_windows(app)))
    }
    fn capture_window(&self, window: u64) -> BResult<(RgbaImage, WindowInfo)> {
        on_thread(|| windows_capture::capture_window(window))
    }
    fn ax_tree(&self, window: u64) -> BResult<Vec<Element>> {
        on_thread(|| self.cache.tree(window))
    }
    fn focused_element(&self, app: &str) -> BResult<Option<Element>> {
        on_thread(|| windows_act::focused(app))
    }
    fn look(&self, app: &str, window: Option<u64>, target: Target) -> BResult<Option<Element>> {
        on_thread(|| windows_act::look(&self.cache, app, window, target))
    }
    fn pointer_position(&self) -> BResult<Pt> {
        on_thread(windows_input::pointer_position)
    }
    fn pointer_move(&self, to: Pt) -> BResult<()> {
        on_thread(|| windows_input::pointer_move(to))
    }
    fn pointer_button(&self, button: Button, down: bool) -> BResult<()> {
        on_thread(|| {
            windows_input::pointer_button(button, down)?;
            *self.held.lock().unwrap_or_else(std::sync::PoisonError::into_inner) = down.then_some(button);
            Ok(())
        })
    }
    fn click(&self, at: Pt, button: Button, count: u8, modifiers: &[String]) -> BResult<()> {
        on_thread(|| windows_input::click(at, button, count, modifiers))
    }
    fn drag(&self, from: Pt, to: Pt) -> BResult<()> {
        on_thread(|| windows_input::drag(from, to))
    }
    fn scroll(&self, at: Pt, dx: i32, dy: i32) -> BResult<()> {
        on_thread(|| windows_input::scroll(at, dx, dy))
    }
    fn key_chord(&self, chord: &str, repeat: u32) -> BResult<()> {
        on_thread(|| windows_input::chord(chord, repeat))
    }
    fn hold_key(&self, chord: &str, millis: u64) -> BResult<()> {
        on_thread(|| windows_input::hold(chord, millis))
    }
    fn type_text(&self, text: &str) -> BResult<()> {
        on_thread(|| windows_input::type_text(text))
    }
    fn app_click(&self, window: u64, target: Target, button: Button, count: u8) -> BResult<()> {
        on_thread(|| windows_act::click(&self.cache, window, target, button, count))
    }
    fn app_type(&self, window: u64, target: Target, text: &str) -> BResult<()> {
        on_thread(|| windows_act::type_text(&self.cache, window, target, text))
    }
    fn app_key(&self, app: &str, chord: &str) -> BResult<()> {
        on_thread(|| windows_act::key(app, chord))
    }
    fn app_scroll(&self, window: u64, target: Target, dx: i32, dy: i32) -> BResult<()> {
        on_thread(|| windows_act::scroll(&self.cache, window, target, dx, dy))
    }
    fn app_drag(&self, window: u64, from: Pt, to: Pt) -> BResult<()> {
        on_thread(|| windows_act::drag(window, from, to))
    }
    fn press_menu(&self, app: &str, path: &[String]) -> BResult<()> {
        on_thread(|| windows_act::menu(app, path))
    }
    fn clipboard_read(&self) -> BResult<String> {
        on_thread(windows_clip::read)
    }
    fn clipboard_write(&self, text: &str) -> BResult<()> {
        on_thread(|| windows_clip::write(text))
    }
    fn secure_input_active(&self) -> bool {
        false
    }
}
