//! Coordinates. The agent sees a downscaled screenshot and speaks in its pixels; the OS wants logical points
//! (what a Mac or a scaled Windows desktop calls a pixel); the capture is in physical pixels. Everything
//! here is pure, so the maths is tested without a screen.
//!
//! ```text
//! image px  --(logical / image)-->  display-relative points  --(+ origin)-->  global points
//! physical px = display-relative points * scale
//! ```

use super::{
    config::{LONG_EDGE, MAX_PIXELS},
    protocol::Fail,
};

/// A point in whichever space the function says.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) struct Pt {
    pub(super) x: f64,
    pub(super) y: f64,
}

/// A whole number of pixels as a float (images are far below 2^52).
#[allow(clippy::cast_lossless)]
pub(super) fn f(v: u32) -> f64 {
    f64::from(v)
}

/// A non-negative float as whole pixels, rounded and clamped to `u32`.
#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
pub(super) fn px(v: f64) -> u32 {
    if v.is_finite() { v.round().clamp(0.0, f64::from(u32::MAX)) as u32 } else { 0 }
}

/// The size a capture of `physical` pixels is sent at: long edge at most 1568, at most about 1.15 MP, never
/// larger than the capture, aspect kept, at least 1 px each way.
#[must_use]
pub(super) fn fit(physical: (u32, u32)) -> (u32, u32) {
    let (w, h) = (f(physical.0.max(1)), f(physical.1.max(1)));
    let by_edge = f(LONG_EDGE) / w.max(h);
    let by_area = (MAX_PIXELS / (w * h)).sqrt();
    let k = 1.0_f64.min(by_edge).min(by_area);
    (px(w * k).max(1), px(h * k).max(1))
}

/// Where a picture sits: the area (a display, or a window) it shows, in global points, and the size it was
/// sent at. One of these is kept per screenshot, because the next click is in that picture's pixels.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) struct Geometry {
    /// Top-left of the shown area, in global logical points.
    pub(super) origin: Pt,
    /// Size of the shown area, in logical points.
    pub(super) logical: (f64, f64),
    /// Physical pixels per logical point of the area.
    pub(super) scale: f64,
    /// The size the picture was sent at, in pixels.
    pub(super) image: (u32, u32),
}

#[allow(dead_code, reason = "the OS backends convert to and from the capture's own physical pixels")]
impl Geometry {
    /// The geometry of a capture of `area` taken at `scale`, sent at `fit(physical)`.
    #[must_use]
    pub(super) fn of_capture(origin: Pt, logical: (f64, f64), scale: f64) -> Self {
        let physical = (px(logical.0 * scale), px(logical.1 * scale));
        Self { origin, logical, scale, image: fit(physical) }
    }

    /// The same picture where its window is now; `None` when the window has another size.
    #[must_use]
    pub(super) fn follow(self, frame: [f64; 4]) -> Option<Self> {
        let same = (self.logical.0 - frame[2]).abs() <= 1.0 && (self.logical.1 - frame[3]).abs() <= 1.0;
        same.then_some(Self { origin: Pt { x: frame[0], y: frame[1] }, ..self })
    }

    /// A picture pixel, as global logical points.
    ///
    /// # Errors
    /// `bad_args` when the pixel is outside the picture.
    pub(super) fn image_to_global(&self, p: Pt) -> Result<Pt, Fail> {
        if !(p.x >= 0.0 && p.y >= 0.0 && p.x <= f(self.image.0) && p.y <= f(self.image.1)) {
            return Err(Fail::bad(format!(
                "coordinate ({}, {}) is outside the last screenshot ({} x {})",
                p.x, p.y, self.image.0, self.image.1
            )));
        }
        Ok(Pt { x: self.origin.x + p.x * self.logical.0 / f(self.image.0), y: self.origin.y + p.y * self.logical.1 / f(self.image.1) })
    }

    /// Global logical points as a picture pixel (what `cursor_position` reports); `None` outside the area.
    #[must_use]
    pub(super) fn global_to_image(&self, p: Pt) -> Option<Pt> {
        let (dx, dy) = (p.x - self.origin.x, p.y - self.origin.y);
        if dx < 0.0 || dy < 0.0 || dx > self.logical.0 || dy > self.logical.1 {
            return None;
        }
        Some(Pt { x: dx * f(self.image.0) / self.logical.0, y: dy * f(self.image.1) / self.logical.1 })
    }

    /// Global logical points as physical pixels of the area's own capture.
    #[must_use]
    pub(super) fn global_to_physical(&self, p: Pt) -> Pt {
        Pt { x: (p.x - self.origin.x) * self.scale, y: (p.y - self.origin.y) * self.scale }
    }

    /// Physical pixels of the area's capture as global logical points.
    #[must_use]
    pub(super) fn physical_to_global(&self, p: Pt) -> Pt {
        Pt { x: self.origin.x + p.x / self.scale, y: self.origin.y + p.y / self.scale }
    }

    /// A `[x0, y0, x1, y1]` region of the picture, as the rectangle to cut out of a fresh capture of the same
    /// area, in physical pixels of that capture (`capture` is its size).
    ///
    /// # Errors
    /// `bad_args` for an empty, reversed or out-of-picture region.
    pub(super) fn region_to_crop(&self, r: [f64; 4], capture: (u32, u32)) -> Result<(u32, u32, u32, u32), Fail> {
        let [x0, y0, x1, y1] = r;
        if !(x1 > x0 && y1 > y0) {
            return Err(Fail::bad("region must be [x0, y0, x1, y1] with x1 > x0 and y1 > y0"));
        }
        if x0 < 0.0 || y0 < 0.0 || x1 > f(self.image.0) || y1 > f(self.image.1) {
            return Err(Fail::bad(format!("region is outside the last screenshot ({} x {})", self.image.0, self.image.1)));
        }
        let (kx, ky) = (f(capture.0) / f(self.image.0), f(capture.1) / f(self.image.1));
        let cx0 = px(x0 * kx).min(capture.0.saturating_sub(1));
        let cy0 = px(y0 * ky).min(capture.1.saturating_sub(1));
        let cx1 = px(x1 * kx).clamp(cx0 + 1, capture.0);
        let cy1 = px(y1 * ky).clamp(cy0 + 1, capture.1);
        Ok((cx0, cy0, cx1 - cx0, cy1 - cy0))
    }
}

/// A whole non-negative float as an integer (already checked by the caller).
#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
pub(super) fn whole(v: f64) -> u64 {
    v as u64
}
