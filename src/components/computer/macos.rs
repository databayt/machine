//! The macOS backend: `ScreenCaptureKit` for pictures, `CGEvent` for the real pointer and keyboard,
//! `CGEventPostToPid` and Accessibility for one app in the background, `NSWorkspace` for apps and
//! `NSPasteboard` for the clipboard. Public APIs only.
//!
//! This file only routes: the work is in `macos_capture` (displays, pictures), `macos_input` (events),
//! `macos_act` (the background tier), `macos_ax` (Accessibility), `macos_apps` (apps, windows, clipboard) and
//! `macos_keys` (key names, pure). Every call runs in its own autorelease pool, because the executor calls from
//! threads that have none.

use std::sync::{Mutex, PoisonError};

use image::RgbaImage;
use objc2::rc::autoreleasepool;

use super::{
    backend::{AppInfo, BResult, Backend, Button, Capture, DisplayInfo, Element, Permissions, Target, WindowInfo},
    macos_act, macos_apps, macos_ax, macos_capture,
    macos_input::{self, Sink},
    macos_keys::{parse_chord, parse_modifiers},
    scale::Pt,
};

/// The backend of a Mac.
#[derive(Default)]
pub(super) struct MacBackend {
    /// The latest accessibility tree of each window, so an element index means what it meant when listed.
    cache: macos_ax::Cache,
    /// The button held down by `pointer_button`, so a move while it is down is a drag.
    held: Mutex<Option<Button>>,
}

fn pool<T>(f: impl FnOnce() -> T) -> T {
    autoreleasepool(|_| f())
}

impl MacBackend {
    fn held(&self) -> Option<Button> {
        *self.held.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn hold_button(&self, b: Option<Button>) {
        *self.held.lock().unwrap_or_else(PoisonError::into_inner) = b;
    }
}

impl Backend for MacBackend {
    fn permissions(&self) -> Permissions {
        pool(|| macos_capture::permissions(macos_ax::trusted()))
    }
    fn displays(&self) -> BResult<Vec<DisplayInfo>> {
        pool(macos_capture::displays)
    }
    fn capture_display(&self, display: u32, exclude: &[String]) -> BResult<Capture> {
        pool(|| macos_capture::capture_display(display, exclude))
    }
    fn list_apps(&self) -> BResult<Vec<AppInfo>> {
        Ok(pool(macos_apps::list_apps))
    }
    fn resolve_app(&self, query: &str) -> BResult<AppInfo> {
        pool(|| macos_apps::resolve(query))
    }
    fn frontmost_app(&self) -> BResult<Option<AppInfo>> {
        Ok(pool(macos_apps::frontmost))
    }
    fn open_app(&self, app: &AppInfo) -> BResult<()> {
        pool(|| macos_apps::open(app))
    }
    fn focus_app(&self, app: &AppInfo) -> BResult<()> {
        pool(|| macos_act::focus_app(&app.id))
    }
    fn list_windows(&self, app: &str) -> BResult<Vec<WindowInfo>> {
        Ok(pool(|| macos_apps::app_windows(app)))
    }
    fn capture_window(&self, window: u64) -> BResult<(RgbaImage, WindowInfo)> {
        pool(|| macos_capture::capture_window(window))
    }
    fn ax_tree(&self, window: u64) -> BResult<Vec<Element>> {
        pool(|| self.cache.tree(window))
    }
    fn focused_element(&self, app: &str) -> BResult<Option<Element>> {
        pool(|| macos_act::focused(app))
    }
    fn look(&self, app: &str, window: Option<u64>, target: Target) -> BResult<Option<Element>> {
        pool(|| macos_act::look(&self.cache, app, window, target))
    }
    fn pointer_position(&self) -> BResult<Pt> {
        pool(macos_input::pointer_position)
    }
    fn pointer_move(&self, to: Pt) -> BResult<()> {
        pool(|| macos_input::pointer_move(to, self.held()))
    }
    fn pointer_button(&self, button: Button, down: bool) -> BResult<()> {
        pool(|| {
            macos_input::pointer_button(button, down)?;
            self.hold_button(down.then_some(button));
            Ok(())
        })
    }
    fn click(&self, at: Pt, button: Button, count: u8, modifiers: &[String]) -> BResult<()> {
        pool(|| macos_input::click(Sink::Hid, None, at, button, count, parse_modifiers(modifiers)?))
    }
    fn drag(&self, from: Pt, to: Pt) -> BResult<()> {
        pool(|| macos_input::drag(Sink::Hid, None, from, to))
    }
    fn scroll(&self, at: Pt, dx: i32, dy: i32) -> BResult<()> {
        pool(|| macos_input::scroll(Sink::Hid, at, dx, dy))
    }
    fn key_chord(&self, chord: &str, repeat: u32) -> BResult<()> {
        pool(|| macos_input::chord(Sink::Hid, parse_chord(chord)?, repeat))
    }
    fn hold_key(&self, chord: &str, millis: u64) -> BResult<()> {
        pool(|| macos_input::hold(Sink::Hid, parse_chord(chord)?, millis))
    }
    fn type_text(&self, text: &str) -> BResult<()> {
        pool(|| macos_input::type_text(Sink::Hid, text))
    }
    fn app_click(&self, window: u64, target: Target, button: Button, count: u8) -> BResult<()> {
        pool(|| macos_act::click(&self.cache, window, target, button, count))
    }
    fn app_type(&self, window: u64, target: Target, text: &str) -> BResult<()> {
        pool(|| macos_act::type_text(&self.cache, window, target, text))
    }
    fn app_key(&self, app: &str, chord: &str) -> BResult<()> {
        pool(|| macos_act::key(app, chord))
    }
    fn app_scroll(&self, window: u64, target: Target, dx: i32, dy: i32) -> BResult<()> {
        pool(|| macos_act::scroll(&self.cache, window, target, dx, dy))
    }
    fn app_drag(&self, window: u64, from: Pt, to: Pt) -> BResult<()> {
        pool(|| macos_act::drag(window, from, to))
    }
    fn press_menu(&self, app: &str, path: &[String]) -> BResult<()> {
        pool(|| macos_act::menu(app, path))
    }
    fn clipboard_read(&self) -> BResult<String> {
        Ok(pool(macos_apps::clipboard_read))
    }
    fn clipboard_write(&self, text: &str) -> BResult<()> {
        pool(|| macos_apps::clipboard_write(text))
    }
    fn secure_input_active(&self) -> bool {
        macos_apps::secure_input_active()
    }
}
