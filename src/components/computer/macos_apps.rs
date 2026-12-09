//! macOS: running apps (`NSWorkspace`), windows (`CGWindowListCopyWindowInfo`), the clipboard (`NSPasteboard`)
//! and Secure Input (Carbon). Public APIs only.
#![allow(unsafe_code, reason = "calls into AppKit and CoreGraphics through the objc2 bindings; every block is one call")]

use std::{
    path::PathBuf,
    sync::mpsc::{self, RecvTimeoutError},
    time::Duration,
};

use block2::RcBlock;
use objc2_app_kit::{NSApplicationActivationOptions, NSApplicationActivationPolicy, NSPasteboard, NSPasteboardTypeString, NSRunningApplication, NSWorkspace, NSWorkspaceOpenConfiguration};
use objc2_core_foundation::{CFArray, CFDictionary, CFNumber, CFRetained, CFString, CFType};
use objc2_core_graphics::{CGWindowListCopyWindowInfo, CGWindowListOption, kCGWindowAlpha, kCGWindowBounds, kCGWindowIsOnscreen, kCGWindowLayer, kCGWindowName, kCGWindowNumber, kCGWindowOwnerPID};
use objc2_foundation::{NSBundle, NSError, NSString, NSURL};

use super::backend::{AppInfo, BResult, BackendError, WindowInfo};

/// System UI the person never grants, and that a screenshot should keep: the Dock and the menu bar.
const SYSTEM_UI: [&str; 3] = ["com.apple.dock", "com.apple.systemuiserver", "com.apple.controlcenter"];

/// Carbon's Secure Input switch, the only public way to ask whether a password field holds the keyboard.
mod carbon {
    #[link(name = "Carbon", kind = "framework")]
    unsafe extern "C" {
        pub(super) safe fn IsSecureEventInputEnabled() -> u8;
    }
}

/// Whether Secure Input is on: typing is refused while a password field somewhere has the keyboard.
#[must_use]
pub(super) fn secure_input_active() -> bool {
    carbon::IsSecureEventInputEnabled() != 0
}

/// The apps the person can name: regular apps and menu-bar helpers, not the Dock or the menu bar itself.
/// Everything listed here is left out of a screenshot until it is allowed.
#[must_use]
pub(super) fn list_apps() -> Vec<AppInfo> {
    NSWorkspace::sharedWorkspace().runningApplications().iter().filter(|a| !a.isTerminated()).filter(|a| matches!(a.activationPolicy(), NSApplicationActivationPolicy::Regular | NSApplicationActivationPolicy::Accessory)).filter_map(|a| info_of(&a)).filter(|i| !SYSTEM_UI.contains(&i.id.as_str())).collect()
}

fn own_bundle_id() -> Option<String> {
    NSRunningApplication::currentApplication().bundleIdentifier().map(|s| s.to_string()).filter(|s| !s.is_empty())
}

fn info_of(app: &NSRunningApplication) -> Option<AppInfo> {
    let pid = u32::try_from(app.processIdentifier()).ok()?;
    let bundle = app.bundleIdentifier().map(|s| s.to_string()).filter(|s| !s.is_empty());
    let name = app.localizedName().map(|s| s.to_string()).filter(|s| !s.is_empty());
    let id = bundle.clone().or_else(|| name.clone())?;
    let is_self = pid == std::process::id() || (bundle.is_some() && bundle == own_bundle_id());
    Some(AppInfo { name: name.unwrap_or_else(|| id.clone()), id, pid, is_self })
}

/// The pids of the running processes of an app id.
#[must_use]
pub(super) fn pids_for(app: &str) -> Vec<i32> {
    list_apps().into_iter().filter(|a| a.id == app).filter_map(|a| i32::try_from(a.pid).ok()).collect()
}

/// The pid of the app's first process, or `NotFound` when it is not running.
///
/// # Errors
/// `NotFound` when the app has no running process.
pub(super) fn pid_of(app: &str) -> BResult<i32> {
    pids_for(app).first().copied().ok_or_else(|| BackendError::NotFound(format!("{app} is not running")))
}

/// The app in front.
#[must_use]
pub(super) fn frontmost() -> Option<AppInfo> {
    NSWorkspace::sharedWorkspace().frontmostApplication().and_then(|a| info_of(&a))
}

/// An app by id or name: running ones first, then installed ones (so `open_application` can start it).
///
/// # Errors
/// `NotFound` when nothing running or installed matches.
pub(super) fn resolve(query: &str) -> BResult<AppInfo> {
    let running = list_apps();
    let q = query.trim().to_lowercase();
    if let Some(a) = running.iter().find(|a| a.id == query.trim()).or_else(|| running.iter().find(|a| a.name.to_lowercase() == q)) {
        return Ok(a.clone());
    }
    installed(query.trim()).ok_or_else(|| BackendError::NotFound(format!("no app called \"{query}\" is running or installed")))
}

fn app_dirs() -> Vec<PathBuf> {
    let mut dirs = vec![PathBuf::from("/Applications"), PathBuf::from("/System/Applications"), PathBuf::from("/Applications/Utilities"), PathBuf::from("/System/Applications/Utilities")];
    if let Some(home) = dirs::home_dir() {
        dirs.push(home.join("Applications"));
    }
    dirs
}

fn installed(query: &str) -> Option<AppInfo> {
    let url = if query.contains('.') { NSWorkspace::sharedWorkspace().URLForApplicationWithBundleIdentifier(&NSString::from_str(query)) } else { None };
    let url = url.or_else(|| {
        let want = query.to_lowercase();
        app_dirs().into_iter().filter_map(|d| std::fs::read_dir(d).ok()).flatten().flatten().map(|e| e.path()).find(|p| p.extension().is_some_and(|e| e == "app") && p.file_stem().is_some_and(|s| s.to_string_lossy().to_lowercase() == want)).and_then(|p| p.to_str().map(|s| NSURL::fileURLWithPath(&NSString::from_str(s))))
    })?;
    let bundle = NSBundle::bundleWithURL(&url)?;
    let id = bundle.bundleIdentifier()?.to_string();
    let name = ["CFBundleDisplayName", "CFBundleName"].iter().find_map(|k| bundle.objectForInfoDictionaryKey(&NSString::from_str(k)).and_then(|v| v.downcast::<NSString>().ok()).map(|s| s.to_string())).or_else(|| url.path().map(|p| p.to_string()).and_then(|p| PathBuf::from(p).file_stem().map(|s| s.to_string_lossy().into_owned()))).unwrap_or_else(|| id.clone());
    Some(AppInfo { is_self: Some(&id) == own_bundle_id().as_ref(), id, name, pid: 0 })
}

/// Starts the app without bringing it forward (a background app stays in the background).
///
/// # Errors
/// `NotFound` when it is not installed, `Failed` with the system's reason when the launch fails.
pub(super) fn open(app: &AppInfo) -> BResult<()> {
    let ws = NSWorkspace::sharedWorkspace();
    let url = ws.URLForApplicationWithBundleIdentifier(&NSString::from_str(&app.id)).or_else(|| NSRunningApplication::runningApplicationWithProcessIdentifier(i32::try_from(app.pid).ok()?).and_then(|r| r.bundleURL())).ok_or_else(|| BackendError::NotFound(format!("{} is not installed", app.name)))?;
    let config = NSWorkspaceOpenConfiguration::configuration();
    config.setActivates(false);
    let (tx, rx) = mpsc::channel::<Result<(), String>>();
    let done = RcBlock::new(move |_app: *mut NSRunningApplication, err: *mut NSError| {
        let result = if err.is_null() { Ok(()) } else { Err(unsafe { &*err }.localizedDescription().to_string()) };
        let _ = tx.send(result);
    });
    ws.openApplicationAtURL_configuration_completionHandler(&url, &config, Some(&done));
    match rx.recv_timeout(Duration::from_secs(20)) {
        Ok(Ok(())) => Ok(()),
        Ok(Err(why)) => Err(BackendError::Failed(format!("{} did not open: {why}", app.name))),
        Err(RecvTimeoutError::Timeout | RecvTimeoutError::Disconnected) => Err(BackendError::Failed(format!("{} did not open in time", app.name))),
    }
}

/// Asks the system to bring an app forward (the Accessibility raise happens in `macos_ax`).
#[must_use]
pub(super) fn activate(pid: i32) -> bool {
    NSRunningApplication::runningApplicationWithProcessIdentifier(pid).is_some_and(|a| a.activateWithOptions(NSApplicationActivationOptions::ActivateAllWindows))
}

/// The bundle id of the app that owns a process, for a window's `app` field.
#[must_use]
pub(super) fn app_id_of(pid: i32) -> String {
    NSRunningApplication::runningApplicationWithProcessIdentifier(pid).and_then(|a| info_of(&a)).map_or_else(|| format!("pid:{pid}"), |i| i.id)
}

/// A row of the window list, before it becomes a `WindowInfo`.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Rec {
    pub(super) id: u64,
    pub(super) pid: i32,
    pub(super) title: String,
    /// x, y, width, height in global logical points.
    pub(super) frame: [f64; 4],
    pub(super) layer: i64,
    pub(super) alpha: f64,
    pub(super) on_screen: bool,
}

fn text(d: &CFDictionary<CFString, CFType>, key: &CFString) -> Option<String> {
    d.get(key)?.downcast::<CFString>().ok().map(|s| s.to_string())
}

fn number(d: &CFDictionary<CFString, CFType>, key: &CFString) -> Option<CFRetained<CFNumber>> {
    d.get(key)?.downcast::<CFNumber>().ok()
}

fn record(d: &CFDictionary<CFString, CFType>) -> Option<Rec> {
    // SAFETY: statics the system defines.
    let (k_bounds, k_number, k_pid, k_name, k_layer, k_alpha, k_screen) = unsafe { (kCGWindowBounds, kCGWindowNumber, kCGWindowOwnerPID, kCGWindowName, kCGWindowLayer, kCGWindowAlpha, kCGWindowIsOnscreen) };
    let b = d.get(k_bounds)?.downcast::<CFDictionary>().ok()?;
    // SAFETY: a window's bounds is a dictionary of four numbers keyed by strings.
    let b: CFRetained<CFDictionary<CFString, CFType>> = unsafe { CFRetained::cast_unchecked(b) };
    let side = |k: &'static str| number(&b, &CFString::from_static_str(k)).and_then(|n| n.as_f64());
    Some(Rec {
        id: u64::try_from(number(d, k_number)?.as_i64()?).ok()?,
        pid: i32::try_from(number(d, k_pid)?.as_i64()?).ok()?,
        title: text(d, k_name).unwrap_or_default(),
        frame: [side("X")?, side("Y")?, side("Width")?, side("Height")?],
        layer: number(d, k_layer).and_then(|n| n.as_i64()).unwrap_or(0),
        alpha: number(d, k_alpha).and_then(|n| n.as_f64()).unwrap_or(1.0),
        on_screen: d.get(k_screen).and_then(|v| v.downcast::<objc2_core_foundation::CFBoolean>().ok()).is_some_and(|b| b.as_bool()),
    })
}

fn records(option: CGWindowListOption, relative_to: u32) -> Vec<Rec> {
    let Some(list) = CGWindowListCopyWindowInfo(option, relative_to) else { return Vec::new() };
    // SAFETY: the window list is an array of dictionaries keyed by strings.
    let list: CFRetained<CFArray<CFDictionary<CFString, CFType>>> = unsafe { CFRetained::cast_unchecked(list) };
    list.iter().filter_map(|d| record(&d)).collect()
}

/// Every window, front to back.
#[must_use]
pub(super) fn all_windows() -> Vec<Rec> {
    records(CGWindowListOption::OptionAll | CGWindowListOption::ExcludeDesktopElements, 0)
}

/// One window by id.
///
/// # Errors
/// `AxWindowUnresolvable` when the window is gone.
pub(super) fn window(id: u64) -> BResult<Rec> {
    let wid = u32::try_from(id).map_err(|_| BackendError::AxWindowUnresolvable(format!("window {id} is not a window id")))?;
    records(CGWindowListOption::OptionIncludingWindow, wid).into_iter().find(|r| r.id == id).ok_or_else(|| BackendError::AxWindowUnresolvable(format!("window {id} is gone")))
}

/// The windows of an app that a person would call windows: normal layer, visible, with a size. Off-screen
/// ones (other desktop, minimized) are listed only when they have a title.
#[must_use]
pub(super) fn app_windows(app: &str) -> Vec<WindowInfo> {
    let pids = pids_for(app);
    let mut first = true;
    all_windows()
        .into_iter()
        .filter(|r| pids.contains(&r.pid) && r.layer == 0 && r.alpha > 0.0 && r.frame[2] >= 8.0 && r.frame[3] >= 8.0 && (r.on_screen || !r.title.is_empty()))
        .map(|r| {
            let main = r.on_screen && std::mem::take(&mut first);
            WindowInfo { id: r.id, app: app.to_owned(), title: r.title, frame: r.frame, on_screen: r.on_screen, main }
        })
        .collect()
}

/// The text on the general pasteboard (empty when it holds none).
#[must_use]
pub(super) fn clipboard_read() -> String {
    // SAFETY: a static the system defines.
    let kind = unsafe { NSPasteboardTypeString };
    NSPasteboard::generalPasteboard().stringForType(kind).map(|s| s.to_string()).unwrap_or_default()
}

/// Puts text on the general pasteboard.
///
/// # Errors
/// `Failed` when the pasteboard refuses it.
pub(super) fn clipboard_write(text: &str) -> BResult<()> {
    let pb = NSPasteboard::generalPasteboard();
    pb.clearContents();
    // SAFETY: a static the system defines.
    let kind = unsafe { NSPasteboardTypeString };
    if pb.setString_forType(&NSString::from_str(text), kind) { Ok(()) } else { Err(BackendError::Failed("the clipboard did not take the text".to_owned())) }
}
