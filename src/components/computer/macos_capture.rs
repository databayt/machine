//! macOS: displays and pictures. A display is read through `ScreenCaptureKit` with the apps the person has not
//! allowed left out at the compositor (`SCContentFilter`), and one window through the desktop-independent window
//! filter, so a covered window is still seen. `ScreenCaptureKit` needs macOS 14 (`SCScreenshotManager`).
#![allow(unsafe_code, reason = "ScreenCaptureKit, CoreGraphics and CoreFoundation calls through the objc2 bindings; every block is one call")]

use std::{
    sync::mpsc::{self, RecvTimeoutError},
    time::Duration,
};

use block2::RcBlock;
use image::RgbaImage;
use objc2::{AnyThread as _, rc::Retained};
use objc2_core_graphics::{CGDataProvider, CGDisplayBounds, CGDisplayCopyDisplayMode, CGDisplayIsBuiltin, CGDisplayMode, CGError, CGGetActiveDisplayList, CGImage, CGMainDisplayID, CGPreflightScreenCaptureAccess};
use objc2_foundation::{NSArray, NSError, NSProcessInfo};
use objc2_screen_capture_kit::{SCContentFilter, SCRunningApplication, SCScreenshotManager, SCShareableContent, SCStreamConfiguration, SCWindow};

use super::{
    backend::{BResult, BackendError, Capture, DisplayInfo, Permissions, WindowInfo},
    macos_apps,
    scale::{Pt, f, px},
};

/// What a Mac older than 14 is told.
pub(super) const NEEDS_14: &str = "computer use needs macOS 14 or later; this Mac is older";
const NEEDS_SCREEN: &str = "Kun needs Screen Recording turned on in System Settings > Privacy & Security > Screen & System Audio Recording";
pub(super) const NEEDS_AX: &str = "Kun needs Accessibility turned on in System Settings > Privacy & Security > Accessibility";
const WAIT: Duration = Duration::from_secs(15);
/// `SCStreamError.userDeclined`: the person has not allowed screen capture.
const USER_DECLINED: isize = -3801;

/// Whether this macOS major version can capture (the gate the tests exercise).
///
/// # Errors
/// `Unsupported` below macOS 14.
pub(super) fn capture_gate(major: isize) -> BResult<()> {
    if major >= 14 { Ok(()) } else { Err(BackendError::Unsupported(NEEDS_14.to_owned())) }
}

fn os_major() -> isize {
    NSProcessInfo::processInfo().operatingSystemVersion().majorVersion
}

/// The two grants, as the app sees them now. Asks for nothing: no prompt appears.
#[must_use]
pub(super) fn permissions(accessibility: bool) -> Permissions {
    let version_ok = capture_gate(os_major()).is_ok();
    let screen = CGPreflightScreenCaptureAccess() && version_ok;
    let mut notes = Vec::new();
    if !accessibility {
        notes.push(format!("{NEEDS_AX}."));
    }
    if !version_ok {
        notes.push(format!("{NEEDS_14}."));
    } else if !screen {
        notes.push(format!("{NEEDS_SCREEN}."));
    }
    Permissions { accessibility, screen_recording: screen, notes }
}

fn require_capture() -> BResult<()> {
    capture_gate(os_major())?;
    if CGPreflightScreenCaptureAccess() { Ok(()) } else { Err(BackendError::PermissionDenied(format!("{NEEDS_SCREEN}."))) }
}

/// The screens that are on, with their place in global points. Needs no grant.
///
/// # Errors
/// `Failed` when the system cannot list them.
pub(super) fn displays() -> BResult<Vec<DisplayInfo>> {
    let mut ids = [0_u32; 16];
    let mut n = 0_u32;
    // SAFETY: `ids` holds 16 slots and `n` is a valid out pointer.
    let err = unsafe { CGGetActiveDisplayList(16, ids.as_mut_ptr(), &raw mut n) };
    if err != CGError::Success {
        return Err(BackendError::Failed("the displays could not be listed".to_owned()));
    }
    if n == 0 {
        return Err(BackendError::Failed("no screen is on: it may be asleep, locked or not attached".to_owned()));
    }
    let main = CGMainDisplayID();
    Ok(ids
        .iter()
        .take(usize::try_from(n).unwrap_or(0))
        .map(|&id| {
            let b = CGDisplayBounds(id);
            let scale = CGDisplayCopyDisplayMode(id).map_or(1.0, |m| {
                let (w, px_w) = (CGDisplayMode::width(Some(&m)), CGDisplayMode::pixel_width(Some(&m)));
                if w == 0 { 1.0 } else { super::macos_keys::count_f(px_w) / super::macos_keys::count_f(w) }
            });
            let name = if CGDisplayIsBuiltin(id) { "Built-in display".to_owned() } else if id == main { "Main display".to_owned() } else { format!("Display {id}") };
            DisplayInfo { id, name, origin: Pt { x: b.origin.x, y: b.origin.y }, size: (b.size.width, b.size.height), scale, primary: id == main }
        })
        .collect())
}

struct SckError {
    code: isize,
    text: String,
}

fn describe(err: *mut NSError) -> SckError {
    // SAFETY: `ScreenCaptureKit` passes either null or an error that is valid for the call.
    match unsafe { err.as_ref() } {
        Some(e) => SckError { code: e.code(), text: e.localizedDescription().to_string() },
        None => SckError { code: 0, text: "no reason given".to_owned() },
    }
}

fn failure(e: &SckError) -> BackendError {
    if e.code == USER_DECLINED { BackendError::PermissionDenied(format!("{NEEDS_SCREEN}.")) } else { BackendError::Failed(format!("the screen could not be read: {}", e.text)) }
}

fn wait<T>(rx: &mpsc::Receiver<Result<T, SckError>>) -> BResult<T> {
    match rx.recv_timeout(WAIT) {
        Ok(Ok(v)) => Ok(v),
        Ok(Err(e)) => Err(failure(&e)),
        Err(RecvTimeoutError::Timeout | RecvTimeoutError::Disconnected) => Err(BackendError::Failed("the screen did not answer in time".to_owned())),
    }
}

/// What can be captured now. The call is async; this blocks on a channel until its handler answers.
fn shareable(all_windows: bool) -> BResult<Retained<SCShareableContent>> {
    let (tx, rx) = mpsc::channel::<Result<Retained<SCShareableContent>, SckError>>();
    let handler = RcBlock::new(move |content: *mut SCShareableContent, err: *mut NSError| {
        // SAFETY: a non-null content is valid for the call; `retain` takes our own reference.
        let result = unsafe { Retained::retain(content) }.ok_or_else(|| describe(err));
        let _ = tx.send(result);
    });
    // SAFETY: the handler is a valid block; `ScreenCaptureKit` calls it once.
    unsafe { SCShareableContent::getShareableContentExcludingDesktopWindows_onScreenWindowsOnly_completionHandler(false, !all_windows, &handler) };
    wait(&rx)
}

/// How the four colour bytes of a captured pixel are laid out: the offset of red, green, blue and alpha.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Layout {
    pub(super) r: usize,
    pub(super) g: usize,
    pub(super) b: usize,
    /// `None` when the pixel carries no alpha (it is opaque).
    pub(super) a: Option<usize>,
}

/// The pixel layout a `CGBitmapInfo` describes, for 32-bit pixels. `None` for anything else.
#[must_use]
pub(super) fn layout(bitmap_info: u32) -> Option<Layout> {
    let (alpha, order) = (bitmap_info & 0x1F, bitmap_info & 0x7000);
    let little = order == 0x2000;
    if !(little || order == 0 || order == 0x4000) {
        return None;
    }
    // Alpha kinds: 1..=4 carry alpha (premultiplied or not), 5 and 6 skip a byte; 1, 3 and 5 put it last.
    let (has_alpha, last) = match alpha {
        1 | 3 => (true, true),
        2 | 4 => (true, false),
        5 => (false, true),
        6 => (false, false),
        _ => return None,
    };
    let (r, g, b, a) = match (little, last) {
        (true, false) => (2, 1, 0, 3),
        (true, true) => (3, 2, 1, 0),
        (false, false) => (1, 2, 3, 0),
        (false, true) => (0, 1, 2, 3),
    };
    Some(Layout { r, g, b, a: has_alpha.then_some(a) })
}

/// A picture as RGBA, reading every row at its own stride.
fn to_rgba(img: &CGImage) -> Result<RgbaImage, String> {
    let (w, h, stride) = (CGImage::width(Some(img)), CGImage::height(Some(img)), CGImage::bytes_per_row(Some(img)));
    if CGImage::bits_per_pixel(Some(img)) != 32 {
        return Err("the screen came back in a pixel format Kun does not read".to_owned());
    }
    let lay = layout(CGImage::bitmap_info(Some(img)).0).ok_or("the screen came back in a pixel layout Kun does not read")?;
    let provider = CGImage::data_provider(Some(img)).ok_or("the picture has no pixels")?;
    let data = CGDataProvider::data(Some(&provider)).ok_or("the picture has no pixels")?.to_vec();
    let mut out = RgbaImage::new(u32::try_from(w).map_err(|_| "picture too wide")?, u32::try_from(h).map_err(|_| "picture too tall")?);
    for (y, row) in out.rows_mut().enumerate() {
        let line = data.get(y * stride..y * stride + w * 4).ok_or("the picture is shorter than it says")?;
        for (dst, src) in row.zip(line.as_chunks::<4>().0) {
            dst.0 = [src[lay.r], src[lay.g], src[lay.b], lay.a.map_or(255, |i| src[i])];
        }
    }
    Ok(out)
}

/// One picture of what a filter shows, at the filter's pixel size.
/// A window comes without its shadow (so its pixels are its frame times the scale) and without the cursor.
fn grab(filter: &SCContentFilter, window: bool) -> BResult<RgbaImage> {
    // SAFETY: plain property reads and setters on objects we own.
    let (cfg, w) = unsafe {
        let info = SCShareableContent::infoForFilter(filter);
        let (scale, rect) = (f64::from(info.pointPixelScale()), info.contentRect());
        let (w, h) = (px(rect.size.width * scale).max(1), px(rect.size.height * scale).max(1));
        let cfg = SCStreamConfiguration::new();
        cfg.setWidth(usize::try_from(w).unwrap_or(1));
        cfg.setHeight(usize::try_from(h).unwrap_or(1));
        cfg.setShowsCursor(!window);
        cfg.setIgnoreShadowsSingleWindow(window);
        (cfg, w)
    };
    let (tx, rx) = mpsc::channel::<Result<RgbaImage, SckError>>();
    let handler = RcBlock::new(move |image: *mut CGImage, err: *mut NSError| {
        // SAFETY: a non-null image is valid for the call.
        let result = match unsafe { image.as_ref() } {
            Some(img) => to_rgba(img).map_err(|text| SckError { code: 0, text }),
            None => Err(describe(err)),
        };
        let _ = tx.send(result);
    });
    // SAFETY: filter and configuration are valid; the handler is a valid block called once.
    unsafe { SCScreenshotManager::captureImageWithFilter_configuration_completionHandler(filter, &cfg, Some(&handler)) };
    let img = wait(&rx)?;
    if img.width() == 0 || img.height() == 0 || f(img.width()) < f(w) / 4.0 {
        return Err(BackendError::Failed("the screen came back empty".to_owned()));
    }
    Ok(img)
}

/// A capture of one display with every window of the `exclude`d apps (bundle ids) left out by the compositor.
///
/// # Errors
/// `Unsupported` below macOS 14, `PermissionDenied` without Screen Recording, `NotFound` for an unknown display.
pub(super) fn capture_display(display: u32, exclude: &[String]) -> BResult<Capture> {
    require_capture()?;
    let info = displays()?.into_iter().find(|d| d.id == display).ok_or_else(|| BackendError::NotFound(format!("no display {display}")))?;
    let content = shareable(false)?;
    // SAFETY: reading properties of objects `ScreenCaptureKit` just handed over.
    let image = unsafe {
        let target = content.displays().iter().find(|d| d.displayID() == display).ok_or_else(|| BackendError::NotFound(format!("no display {display}")))?;
        // By bundle id, and by process id too: an app that has no bundle id is listed under its name.
        let pids: Vec<i32> = macos_apps::list_apps().into_iter().filter(|a| exclude.contains(&a.id)).filter_map(|a| i32::try_from(a.pid).ok()).collect();
        let left_out: Vec<Retained<SCRunningApplication>> = content.applications().iter().filter(|a| exclude.contains(&a.bundleIdentifier().to_string()) || pids.contains(&a.processID())).collect();
        let filter = SCContentFilter::initWithDisplay_excludingApplications_exceptingWindows(SCContentFilter::alloc(), &target, &NSArray::from_retained_slice(&left_out), &NSArray::new());
        grab(&filter, false)?
    };
    Ok(Capture { image, display: info })
}

/// A capture of one window, whatever covers it, and the window's row.
///
/// # Errors
/// `Unsupported` below macOS 14, `PermissionDenied` without Screen Recording, `AxWindowUnresolvable` when the window is gone.
pub(super) fn capture_window(window: u64) -> BResult<(RgbaImage, WindowInfo)> {
    require_capture()?;
    let rec = macos_apps::window(window)?;
    let content = shareable(true)?;
    // SAFETY: reading properties of objects `ScreenCaptureKit` just handed over.
    let image = unsafe {
        let target: Retained<SCWindow> = content.windows().iter().find(|w| u64::from(w.windowID()) == window).ok_or_else(|| BackendError::AxWindowUnresolvable(format!("window {window} cannot be captured: it may be on another desktop or minimized")))?;
        let filter = SCContentFilter::initWithDesktopIndependentWindow(SCContentFilter::alloc(), &target);
        grab(&filter, true)?
    };
    let info = WindowInfo { id: rec.id, app: macos_apps::app_id_of(rec.pid), title: rec.title, frame: rec.frame, on_screen: rec.on_screen, main: false };
    Ok((image, info))
}
