//! Windows (and the X11 backend, which shares it): rectangles in whole pixels, the absolute coordinates
//! `SendInput` wants, and the masks that hide the apps the person has not allowed. Pure, so the maths is tested
//! without a screen.
//!
//! Masking is not compositor exclusion. The backend captures the whole display, then paints every window of a
//! non-granted app solid black, from the bottom of the stacking order to the top, putting the original pixels
//! back over each granted window so a granted window in front of a hidden one stays visible. The result is right
//! at the level of window rectangles (a round or shaped window loses its corners), and what a non-granted app
//! draws is never in the picture that leaves the machine.
#![allow(dead_code, reason = "shared by the Windows and Linux backends, each uses part of it; the tests run everywhere")]

use image::{Rgba, RgbaImage};

/// A rectangle in pixels: left, top inclusive; right, bottom exclusive.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct PxRect {
    pub(super) l: i32,
    pub(super) t: i32,
    pub(super) r: i32,
    pub(super) b: i32,
}

impl PxRect {
    #[must_use]
    pub(super) fn new(x: i32, y: i32, w: i32, h: i32) -> Self {
        Self { l: x, t: y, r: x.saturating_add(w), b: y.saturating_add(h) }
    }

    #[must_use]
    pub(super) fn width(&self) -> i32 {
        (self.r - self.l).max(0)
    }

    #[must_use]
    pub(super) fn height(&self) -> i32 {
        (self.b - self.t).max(0)
    }

    #[must_use]
    pub(super) fn is_empty(&self) -> bool {
        self.width() == 0 || self.height() == 0
    }

    /// The part both rectangles cover, `None` when they do not touch.
    #[must_use]
    pub(super) fn intersect(&self, o: &Self) -> Option<Self> {
        let i = Self { l: self.l.max(o.l), t: self.t.max(o.t), r: self.r.min(o.r), b: self.b.min(o.b) };
        (!i.is_empty()).then_some(i)
    }

    /// As `[x, y, w, h]` floats (the trait's frames).
    #[must_use]
    pub(super) fn frame(&self) -> [f64; 4] {
        [f64::from(self.l), f64::from(self.t), f64::from(self.width()), f64::from(self.height())]
    }
}

/// A screen point as the 0..=65535 range `SendInput` takes with `MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK`,
/// measured on the virtual desktop (every monitor together). A point outside the desktop is pulled onto it.
#[must_use]
pub(super) fn normalize(p: (i32, i32), desktop: PxRect) -> (i32, i32) {
    let axis = |v: i32, lo: i32, size: i32| -> i32 {
        let span = i64::from((size - 1).max(1));
        let off = i64::from(v.clamp(lo, lo + (size - 1).max(0)) - lo);
        i32::try_from((off * 65535 + span / 2) / span).unwrap_or(65535)
    };
    (axis(p.0, desktop.l, desktop.width()), axis(p.1, desktop.t, desktop.height()))
}

/// A window in the stacking order, for masking: where it is, and whether its app is hidden.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Layer {
    pub(super) rect: PxRect,
    pub(super) hidden: bool,
}

/// Hides the `hidden` layers of a capture whose top-left pixel is `origin` on the desktop. `layers` run from the
/// bottom of the stacking order to the top.
pub(super) fn apply_masks(img: &mut RgbaImage, origin: (i32, i32), layers: &[Layer]) {
    if !layers.iter().any(|l| l.hidden) {
        return;
    }
    let original = img.clone();
    let area = PxRect::new(0, 0, i32::try_from(img.width()).unwrap_or(i32::MAX), i32::try_from(img.height()).unwrap_or(i32::MAX));
    for layer in layers {
        let local = PxRect { l: layer.rect.l - origin.0, t: layer.rect.t - origin.1, r: layer.rect.r - origin.0, b: layer.rect.b - origin.1 };
        let Some(cut) = local.intersect(&area) else { continue };
        for y in cut.t..cut.b {
            for x in cut.l..cut.r {
                let (Ok(ux), Ok(uy)) = (u32::try_from(x), u32::try_from(y)) else { continue };
                let px = if layer.hidden { Rgba([0, 0, 0, 255]) } else { *original.get_pixel(ux, uy) };
                img.put_pixel(ux, uy, px);
            }
        }
    }
}

/// Wheel delta for `lines` of scroll (`WHEEL_DELTA` is 120 a notch). The executor says `dy > 0` is down and
/// `dx > 0` is right; the wheel's own sign has up and right positive, so down is negative.
#[must_use]
pub(super) fn wheel_delta(lines: i32, vertical: bool) -> i32 {
    let notches = lines.clamp(-1000, 1000) * 120;
    if vertical { -notches } else { notches }
}

/// The stable id of an app from an executable path: the path, lower-cased, with `/` for `\`.
#[must_use]
pub(super) fn app_id(exe: &str) -> String {
    exe.trim().replace('\\', "/").to_lowercase()
}

/// A readable name from an id when the file carries none: the file name without its extension, in title case.
#[must_use]
pub(super) fn name_from_path(path: &str) -> String {
    let stem = path.replace('\\', "/");
    let stem = stem.rsplit('/').next().unwrap_or(&stem);
    let stem = stem.rsplit_once('.').map_or(stem, |(s, _)| s);
    let mut c = stem.chars();
    c.next().map_or_else(String::new, |f| f.to_uppercase().collect::<String>() + c.as_str())
}

/// Whether two menu or element titles are the same: case, `&` accelerators and a trailing ellipsis are ignored.
#[must_use]
pub(super) fn same_title(a: &str, b: &str) -> bool {
    fn norm(s: &str) -> String {
        s.replace('&', "").trim().trim_end_matches(['\u{2026}', '.']).trim().to_lowercase()
    }
    norm(a) == norm(b)
}
