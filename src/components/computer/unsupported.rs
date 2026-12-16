//! The backend of an OS that has no real one: every call says so. `native()` is the one place the per-OS
//! files (`macos.rs`, `windows.rs`, `linux.rs`) slot in, each under its `#[cfg(target_os = ...)]`.

use image::RgbaImage;

use super::{
    backend::{AppInfo, BResult, Backend, BackendError, Button, Capture, DisplayInfo, Element, Permissions, Target, WindowInfo},
    scale::Pt,
};

/// The backend of an OS that has no real one: every call says so.
#[derive(Debug, Default)]
#[cfg_attr(any(target_os = "macos", windows, target_os = "linux"), allow(dead_code, reason = "macOS, Windows and Linux have their own backend; this one answers on the other systems"))]
pub(super) struct Unsupported;

#[cfg_attr(any(target_os = "macos", windows, target_os = "linux"), allow(dead_code, reason = "only `Unsupported` calls it"))]
fn no<T>() -> BResult<T> {
    Err(BackendError::Unsupported(format!(
        "computer use is not available on {} yet in this version of Kun",
        std::env::consts::OS
    )))
}

impl Backend for Unsupported {
    fn permissions(&self) -> Permissions {
        Permissions { accessibility: false, screen_recording: false, notes: vec![format!("not available on {} yet", std::env::consts::OS)] }
    }
    fn displays(&self) -> BResult<Vec<DisplayInfo>> {
        no()
    }
    fn capture_display(&self, _: u32, _: &[String]) -> BResult<Capture> {
        no()
    }
    fn list_apps(&self) -> BResult<Vec<AppInfo>> {
        no()
    }
    fn resolve_app(&self, _: &str) -> BResult<AppInfo> {
        no()
    }
    fn frontmost_app(&self) -> BResult<Option<AppInfo>> {
        no()
    }
    fn open_app(&self, _: &AppInfo) -> BResult<()> {
        no()
    }
    fn focus_app(&self, _: &AppInfo) -> BResult<()> {
        no()
    }
    fn list_windows(&self, _: &str) -> BResult<Vec<WindowInfo>> {
        no()
    }
    fn capture_window(&self, _: u64) -> BResult<(RgbaImage, WindowInfo)> {
        no()
    }
    fn ax_tree(&self, _: u64) -> BResult<Vec<Element>> {
        no()
    }
    fn focused_element(&self, _: &str) -> BResult<Option<Element>> {
        no()
    }
    fn pointer_position(&self) -> BResult<Pt> {
        no()
    }
    fn pointer_move(&self, _: Pt) -> BResult<()> {
        no()
    }
    fn pointer_button(&self, _: Button, _: bool) -> BResult<()> {
        no()
    }
    fn click(&self, _: Pt, _: Button, _: u8, _: &[String]) -> BResult<()> {
        no()
    }
    fn drag(&self, _: Pt, _: Pt) -> BResult<()> {
        no()
    }
    fn scroll(&self, _: Pt, _: i32, _: i32) -> BResult<()> {
        no()
    }
    fn key_chord(&self, _: &str, _: u32) -> BResult<()> {
        no()
    }
    fn hold_key(&self, _: &str, _: u64) -> BResult<()> {
        no()
    }
    fn type_text(&self, _: &str) -> BResult<()> {
        no()
    }
    fn app_click(&self, _: u64, _: Target, _: Button, _: u8) -> BResult<()> {
        no()
    }
    fn app_type(&self, _: u64, _: Target, _: &str) -> BResult<()> {
        no()
    }
    fn app_key(&self, _: &str, _: &str) -> BResult<()> {
        no()
    }
    fn app_scroll(&self, _: u64, _: Target, _: i32, _: i32) -> BResult<()> {
        no()
    }
    fn look(&self, _: &str, _: Option<u64>, _: Target) -> BResult<Option<Element>> {
        no()
    }
    fn app_drag(&self, _: u64, _: Pt, _: Pt) -> BResult<()> {
        no()
    }
    fn press_menu(&self, _: &str, _: &[String]) -> BResult<()> {
        no()
    }
    fn clipboard_read(&self) -> BResult<String> {
        no()
    }
    fn clipboard_write(&self, _: &str) -> BResult<()> {
        no()
    }
    fn secure_input_active(&self) -> bool {
        false
    }
}

/// The backend this build runs with: the Mac's own on macOS.
#[must_use]
#[cfg(target_os = "macos")]
pub(super) fn native() -> std::sync::Arc<dyn Backend> {
    std::sync::Arc::new(super::macos::MacBackend::default())
}

/// The backend this build runs with: the Windows one (GDI, `SendInput`, UI Automation).
#[must_use]
#[cfg(windows)]
pub(super) fn native() -> std::sync::Arc<dyn Backend> {
    std::sync::Arc::new(super::windows::WinBackend::default())
}

/// The backend this build runs with: the Linux one (X11 and `AT-SPI`; Wayland says what it cannot do).
#[must_use]
#[cfg(target_os = "linux")]
pub(super) fn native() -> std::sync::Arc<dyn Backend> {
    std::sync::Arc::new(super::linux::LinuxBackend::default())
}

/// The backend this build runs with: none on this OS, every call says so.
#[must_use]
#[cfg(not(any(target_os = "macos", windows, target_os = "linux")))]
pub(super) fn native() -> std::sync::Arc<dyn Backend> {
    std::sync::Arc::new(Unsupported)
}
