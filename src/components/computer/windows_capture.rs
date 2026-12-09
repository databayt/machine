//! Windows: displays and pictures through GDI. A display is copied from the screen device context
//! (`BitBlt` with `CAPTUREBLT`, so layered windows are in it), one window is drawn by the window itself
//! (`PrintWindow` with `PW_RENDERFULLCONTENT`, so a covered window and a hardware-drawn one are seen).
//!
//! This is not the compositor-level exclusion of macOS: the non-granted apps are **masked** after the copy
//! (`windows_geom::apply_masks`), so nothing they draw is in the picture that leaves the machine, but the
//! shape is their window rectangle. Windows.Graphics.Capture would add a Direct3D device and a frame pool for
//! the same result here; GDI covers both monitor and window capture with no extra grant.
//!
//! Points are physical pixels of the virtual desktop (the thread is per-monitor DPI aware), so every display's
//! scale is 1: a picture's pixel is a point, whatever the monitor's own scaling.
#![allow(unsafe_code, reason = "GDI calls through the windows crate; every block is one call, and every handle is released")]
#![allow(clippy::cast_possible_truncation, clippy::cast_sign_loss, clippy::cast_possible_wrap, reason = "pixel sizes are small plain numbers")]

use image::RgbaImage;
use windows::{
    Win32::{
        Foundation::{HWND, LPARAM, RECT},
        Graphics::Gdi::{
            BI_RGB, BITMAPINFO, BITMAPINFOHEADER, BitBlt, CAPTUREBLT, CreateCompatibleBitmap, CreateCompatibleDC, DIB_RGB_COLORS, DeleteDC, DeleteObject, EnumDisplayMonitors, GetDC, GetDIBits, GetMonitorInfoW, HBITMAP, HDC, HGDIOBJ,
            HMONITOR, MONITORINFO, MONITORINFOEXW, ReleaseDC, SRCCOPY, SelectObject,
        },
        UI::WindowsAndMessaging::{IsIconic, MONITORINFOF_PRIMARY, PW_RENDERFULLCONTENT},
    },
    core::BOOL,
};

use super::{
    backend::{BResult, BackendError, Capture, DisplayInfo, WindowInfo},
    scale::Pt,
    windows_apps::{self, top_windows},
    windows_geom::{Layer, PxRect, apply_masks},
    windows_proc::{from_wide, hwnd, id_of_pid},
};

struct Dc {
    mem: HDC,
    bmp: HBITMAP,
    old: HGDIOBJ,
}

impl Dc {
    /// A memory device context with a bitmap of `w` x `h` pixels selected into it.
    fn new(screen: HDC, w: i32, h: i32) -> BResult<Self> {
        // SAFETY: plain GDI calls; failures are checked and what was made is released.
        unsafe {
            let mem = CreateCompatibleDC(Some(screen));
            if mem.is_invalid() {
                return Err(BackendError::Failed("the screen could not be copied (no device context)".to_owned()));
            }
            let bmp = CreateCompatibleBitmap(screen, w, h);
            if bmp.is_invalid() {
                let _ = DeleteDC(mem);
                return Err(BackendError::Failed("the screen could not be copied (no bitmap of that size)".to_owned()));
            }
            Ok(Self { mem, bmp, old: SelectObject(mem, HGDIOBJ(bmp.0)) })
        }
    }

    /// The pixels as RGBA (GDI hands over BGRA with a zero alpha).
    fn read(&self, w: i32, h: i32) -> BResult<RgbaImage> {
        let mut bmi = BITMAPINFO { bmiHeader: BITMAPINFOHEADER { biSize: u32::try_from(size_of::<BITMAPINFOHEADER>()).unwrap_or(40), biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, biCompression: BI_RGB.0, ..Default::default() }, ..Default::default() };
        let mut data = vec![0_u8; (w as usize) * (h as usize) * 4];
        // SAFETY: `data` holds `w * h` 32-bit pixels, the size `GetDIBits` is told; the bitmap is not selected elsewhere.
        let lines = unsafe {
            SelectObject(self.mem, self.old);
            let n = GetDIBits(self.mem, self.bmp, 0, h as u32, Some(data.as_mut_ptr().cast()), &raw mut bmi, DIB_RGB_COLORS);
            SelectObject(self.mem, HGDIOBJ(self.bmp.0));
            n
        };
        if lines == 0 {
            return Err(BackendError::Failed("the screen copy could not be read".to_owned()));
        }
        for px in data.as_chunks_mut::<4>().0 {
            px.swap(0, 2);
            px[3] = 255;
        }
        RgbaImage::from_raw(w as u32, h as u32, data).ok_or_else(|| BackendError::Failed("the screen copy has the wrong size".to_owned()))
    }
}

impl Drop for Dc {
    fn drop(&mut self) {
        // SAFETY: releases what `new` made, once.
        unsafe {
            SelectObject(self.mem, self.old);
            let _ = DeleteObject(HGDIOBJ(self.bmp.0));
            let _ = DeleteDC(self.mem);
        }
    }
}

unsafe extern "system" fn on_monitor(m: HMONITOR, _: HDC, _: *mut RECT, l: LPARAM) -> BOOL {
    // SAFETY: `l` is the vector `displays` passed, alive for the whole enumeration.
    let list = unsafe { &mut *(l.0 as *mut Vec<DisplayInfo>) };
    let mut mi = MONITORINFOEXW::default();
    mi.monitorInfo.cbSize = u32::try_from(size_of::<MONITORINFOEXW>()).unwrap_or(104);
    // SAFETY: `mi` is a valid, sized out buffer.
    if unsafe { GetMonitorInfoW(m, (&raw mut mi).cast::<MONITORINFO>()) }.as_bool() {
        let r = mi.monitorInfo.rcMonitor;
        let id = u32::try_from(list.len() + 1).unwrap_or(1);
        list.push(DisplayInfo {
            id,
            name: from_wide(&mi.szDevice).trim_start_matches(r"\\.\").to_owned(),
            origin: Pt { x: f64::from(r.left), y: f64::from(r.top) },
            size: (f64::from(r.right - r.left), f64::from(r.bottom - r.top)),
            scale: 1.0,
            primary: mi.monitorInfo.dwFlags & MONITORINFOF_PRIMARY != 0,
        });
    }
    BOOL(1)
}

/// The monitors that are on, in physical pixels of the virtual desktop. Needs no grant.
///
/// # Errors
/// `Failed` when none is listed.
pub(super) fn displays() -> BResult<Vec<DisplayInfo>> {
    let mut list: Vec<DisplayInfo> = Vec::new();
    // SAFETY: the callback only pushes onto the vector for the duration of the call.
    let _ = unsafe { EnumDisplayMonitors(None, None, Some(on_monitor), LPARAM((&raw mut list) as isize)) };
    if list.is_empty() {
        return Err(BackendError::Failed("no screen is on: it may be asleep, locked or not attached".to_owned()));
    }
    Ok(list)
}

/// A copy of a rectangle of the screen.
fn grab_screen(r: PxRect) -> BResult<RgbaImage> {
    let (w, h) = (r.width(), r.height());
    if w == 0 || h == 0 {
        return Err(BackendError::Failed("that part of the screen has no size".to_owned()));
    }
    // SAFETY: the screen context is released on every path; `Dc` frees its own objects.
    unsafe {
        let screen = GetDC(None);
        if screen.is_invalid() {
            return Err(BackendError::Failed("the screen could not be opened (the desktop may be locked)".to_owned()));
        }
        let result = Dc::new(screen, w, h).and_then(|dc| {
            BitBlt(dc.mem, 0, 0, w, h, Some(screen), r.l, r.t, SRCCOPY | CAPTUREBLT).map_err(|e| BackendError::Failed(format!("the screen could not be copied: {e}")))?;
            dc.read(w, h)
        });
        ReleaseDC(None, screen);
        result
    }
}

/// The windows of a capture, bottom of the stacking order first, each marked hidden when its app is left out.
fn layers(exclude: &[String]) -> Vec<Layer> {
    let mut wins = top_windows();
    wins.reverse();
    wins.into_iter().map(|w| Layer { rect: w.rect, hidden: exclude.contains(&id_of_pid(w.pid)) }).collect()
}

/// A capture of one display with every window of the `exclude`d apps (executable ids) masked.
///
/// # Errors
/// `NotFound` for an unknown display, `Failed` when the screen cannot be copied.
pub(super) fn capture_display(display: u32, exclude: &[String]) -> BResult<Capture> {
    let info = displays()?.into_iter().find(|d| d.id == display).ok_or_else(|| BackendError::NotFound(format!("no display {display}")))?;
    let rect = PxRect::new(info.origin.x as i32, info.origin.y as i32, info.size.0 as i32, info.size.1 as i32);
    let mut image = grab_screen(rect)?;
    apply_masks(&mut image, (rect.l, rect.t), &layers(exclude));
    Ok(Capture { image, display: info })
}

/// A capture of one window, whatever covers it: its visible frame, without the invisible resize border.
///
/// # Errors
/// `AxWindowUnresolvable` when the window is gone or minimized, `Failed` when it will not draw.
pub(super) fn capture_window(window: u64) -> BResult<(RgbaImage, WindowInfo)> {
    let win = windows_apps::window(window)?;
    let h: HWND = hwnd(window);
    // SAFETY: a plain query.
    if win.minimized || unsafe { IsIconic(h) }.as_bool() {
        return Err(BackendError::AxWindowUnresolvable(format!("window {window} is minimized and cannot be captured: bring it forward first")));
    }
    let mut outer = RECT::default();
    // SAFETY: `outer` is a valid out buffer.
    unsafe { windows::Win32::UI::WindowsAndMessaging::GetWindowRect(h, &raw mut outer) }.map_err(|_| BackendError::AxWindowUnresolvable(format!("window {window} is gone")))?;
    let (w, ht) = (outer.right - outer.left, outer.bottom - outer.top);
    if w <= 0 || ht <= 0 {
        return Err(BackendError::AxWindowUnresolvable(format!("window {window} has no size")));
    }
    // SAFETY: the screen context is released on every path; `Dc` frees its own objects.
    let full = unsafe {
        let screen = GetDC(None);
        let result = Dc::new(screen, w, ht).and_then(|dc| {
            if !windows::Win32::Storage::Xps::PrintWindow(h, dc.mem, windows::Win32::Storage::Xps::PRINT_WINDOW_FLAGS(PW_RENDERFULLCONTENT)).as_bool() {
                return Err(BackendError::Failed("the window would not draw itself (it may be protected)".to_owned()));
            }
            dc.read(w, ht)
        });
        ReleaseDC(None, screen);
        result?
    };
    // Crop to the visible frame, so the picture is `frame` pixels and `app_click` coordinates line up.
    let (cx, cy) = (u32::try_from(win.rect.l - outer.left).unwrap_or(0), u32::try_from(win.rect.t - outer.top).unwrap_or(0));
    let (cw, ch) = (u32::try_from(win.rect.width()).unwrap_or(0).min(full.width().saturating_sub(cx)), u32::try_from(win.rect.height()).unwrap_or(0).min(full.height().saturating_sub(cy)));
    let image = if cw == 0 || ch == 0 { full } else { image::imageops::crop_imm(&full, cx, cy, cw, ch).to_image() };
    let info = WindowInfo { id: window, app: id_of_pid(win.pid), title: win.title, frame: win.rect.frame(), on_screen: true, main: false };
    Ok((image, info))
}
