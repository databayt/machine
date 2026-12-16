//! The per-OS half. `Backend` is everything the executor needs from the operating system and nothing else.
//!
//! It is **synchronous**: the OS calls (`CGEvent`, Accessibility, UI Automation, `AT-SPI`, `SendInput`) block, and
//! several are thread-affine, so an async trait would only wrap them in `spawn_blocking` anyway. It stays
//! `dyn`-safe with no extra crate; the executor calls it through `tokio::task::spawn_blocking` and never
//! holds a session lock across a call.
//!
//! Points are **global logical points** (the OS's own unit); pictures are RGBA in physical pixels.
//! The real backends are `macos.rs`, `windows.rs` and `linux.rs`, each under its `#[cfg(target_os)]` in
//! `mod.rs`; until they exist `Unsupported` answers every call with a clear sentence.

use image::RgbaImage;
use serde::Serialize;
use ts_rs::TS;

use super::{
    protocol::{ErrorCode, Fail},
    scale::Pt,
};

/// A resolved application: the OS's stable id (bundle id, executable path, desktop-file id) and a name.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, TS)]
#[ts(export, export_to = "computer/types.ts")]
pub(super) struct AppInfo {
    pub(super) id: String,
    pub(super) name: String,
    pub(super) pid: u32,
    /// Kun itself. Never granted, never targeted.
    pub(super) is_self: bool,
}

/// A screen.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct DisplayInfo {
    pub(super) id: u32,
    pub(super) name: String,
    /// Top-left in global logical points.
    pub(super) origin: Pt,
    /// Size in logical points.
    pub(super) size: (f64, f64),
    /// Physical pixels per logical point.
    pub(super) scale: f64,
    pub(super) primary: bool,
}

/// A capture of one display, in physical pixels, and the display it came from.
#[derive(Debug, Clone)]
pub(super) struct Capture {
    pub(super) image: RgbaImage,
    pub(super) display: DisplayInfo,
}

/// A window of an app.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "computer/types.ts")]
pub(super) struct WindowInfo {
    #[ts(type = "number")]
    pub(super) id: u64,
    pub(super) app: String,
    pub(super) title: String,
    /// x, y, width, height in global logical points.
    pub(super) frame: [f64; 4],
    pub(super) on_screen: bool,
    pub(super) main: bool,
}

/// One node of a window's accessibility tree. `index` is what the agent passes back as `element_index`.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "computer/types.ts")]
pub(super) struct Element {
    pub(super) index: u32,
    pub(super) role: String,
    pub(super) subrole: Option<String>,
    pub(super) title: String,
    /// x, y, width, height in global logical points.
    pub(super) frame: [f64; 4],
    /// A password field: AX `AXSecureTextField`, UIA `IsPassword`, AT-SPI `PASSWORD_TEXT`.
    pub(super) is_password: bool,
    pub(super) actions: Vec<String>,
}

/// What the app may do on this computer right now, and what the person must still turn on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "computer/types.ts")]
pub struct Permissions {
    pub accessibility: bool,
    pub screen_recording: bool,
    pub notes: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Button {
    Left,
    Right,
    Middle,
}

/// Where a background action lands inside a window.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) enum Target {
    /// An element of the last snapshot (`ax_tree` index).
    Element(u32),
    /// A point, in global logical points (already inside the window).
    Point(Pt),
    /// Whatever has the app's keyboard focus.
    Focused,
}

/// Why a call failed; each maps to one wire code.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[allow(dead_code, reason = "the OS backends construct the variants the fake and the stub do not")]
pub(super) enum BackendError {
    #[error("{0}")]
    PermissionDenied(String),
    #[error("macOS Secure Input is on (a password field somewhere has the keyboard); typing is refused")]
    SecureInput,
    #[error("{0}")]
    AxWindowUnresolvable(String),
    #[error("{0}")]
    Unsupported(String),
    /// A name or id that matches nothing.
    #[error("{0}")]
    NotFound(String),
    #[error("{0}")]
    Failed(String),
    #[error("stopped")]
    Stopped,
}

impl From<BackendError> for Fail {
    fn from(e: BackendError) -> Self {
        let code = match &e {
            BackendError::PermissionDenied(_) => ErrorCode::PermissionDenied,
            BackendError::SecureInput => ErrorCode::SecureInputActive,
            BackendError::AxWindowUnresolvable(_) => ErrorCode::AxWindowUnresolvable,
            BackendError::Unsupported(_) => ErrorCode::Unsupported,
            BackendError::NotFound(_) => ErrorCode::BadArgs,
            BackendError::Failed(_) => ErrorCode::Failed,
            BackendError::Stopped => ErrorCode::Stopped,
        };
        Fail::new(code, e.to_string())
    }
}

pub(super) type BResult<T> = Result<T, BackendError>;

/// Everything the executor asks of the OS. Chords are `+`-joined names (`cmd+shift+4`, `ctrl+a`, `Return`).
pub(super) trait Backend: Send + Sync {
    fn permissions(&self) -> Permissions;
    fn displays(&self) -> BResult<Vec<DisplayInfo>>;
    /// A capture of `display`, with every window of the `exclude`d apps left out (at the compositor where the
    /// OS allows it, masked otherwise).
    fn capture_display(&self, display: u32, exclude: &[String]) -> BResult<Capture>;

    fn list_apps(&self) -> BResult<Vec<AppInfo>>;
    /// An app by name or id (case-insensitive name, exact id).
    fn resolve_app(&self, query: &str) -> BResult<AppInfo>;
    fn frontmost_app(&self) -> BResult<Option<AppInfo>>;
    fn open_app(&self, app: &AppInfo) -> BResult<()>;
    /// Brings an app's window to the front.
    fn focus_app(&self, app: &AppInfo) -> BResult<()>;
    fn list_windows(&self, app: &str) -> BResult<Vec<WindowInfo>>;
    fn capture_window(&self, window: u64) -> BResult<(RgbaImage, WindowInfo)>;
    fn ax_tree(&self, window: u64) -> BResult<Vec<Element>>;
    /// The element with the keyboard focus in an app, when there is one.
    fn focused_element(&self, app: &str) -> BResult<Option<Element>>;

    /// What a target is right now, read from the app and not from the last snapshot: the element behind a listed
    /// index, the one under a point, or the one with the focus. `window` is needed for an index.
    fn look(&self, app: &str, window: Option<u64>, target: Target) -> BResult<Option<Element>>;

    // Full screen: the real pointer and keyboard.
    fn pointer_position(&self) -> BResult<Pt>;
    fn pointer_move(&self, to: Pt) -> BResult<()>;
    /// A button down or up at the pointer's place.
    fn pointer_button(&self, button: Button, down: bool) -> BResult<()>;
    /// `count` clicks at `at`, holding `modifiers` (names like `shift`, `cmd`).
    fn click(&self, at: Pt, button: Button, count: u8, modifiers: &[String]) -> BResult<()>;
    fn drag(&self, from: Pt, to: Pt) -> BResult<()>;
    fn scroll(&self, at: Pt, dx: i32, dy: i32) -> BResult<()>;
    fn key_chord(&self, chord: &str, repeat: u32) -> BResult<()>;
    fn hold_key(&self, chord: &str, millis: u64) -> BResult<()>;
    fn type_text(&self, text: &str) -> BResult<()>;

    // Background: one app, without taking the pointer or the focus.
    fn app_click(&self, window: u64, target: Target, button: Button, count: u8) -> BResult<()>;
    fn app_type(&self, window: u64, target: Target, text: &str) -> BResult<()>;
    fn app_key(&self, app: &str, chord: &str) -> BResult<()>;
    fn app_scroll(&self, window: u64, target: Target, dx: i32, dy: i32) -> BResult<()>;
    fn app_drag(&self, window: u64, from: Pt, to: Pt) -> BResult<()>;
    fn press_menu(&self, app: &str, path: &[String]) -> BResult<()>;

    fn clipboard_read(&self) -> BResult<String>;
    fn clipboard_write(&self, text: &str) -> BResult<()>;
    /// macOS Secure Input (a password field has grabbed the keyboard); false elsewhere.
    fn secure_input_active(&self) -> bool;
}
