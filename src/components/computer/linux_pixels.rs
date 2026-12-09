//! Linux: X11 pictures to RGBA. An X server answers `GetImage` with the pixels in the screen's own format: how
//! many bits a pixel takes, which bits are red, green and blue, and which end of a pixel comes first. Pure, so
//! the tests need no server.
#![cfg_attr(not(target_os = "linux"), allow(dead_code, reason = "only the Linux backend reads pictures; the tests run everywhere"))]

use image::RgbaImage;

/// The pixel format of a screen.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Format {
    /// Bits a pixel takes in the picture (16, 24 or 32).
    pub(super) bits: u8,
    pub(super) red: u32,
    pub(super) green: u32,
    pub(super) blue: u32,
    /// The most significant byte of a pixel comes first (`ImageOrder::MSB_FIRST`).
    pub(super) msb_first: bool,
}

/// The 8-bit value of the channel a mask selects.
fn channel(pixel: u32, mask: u32) -> u8 {
    if mask == 0 {
        return 0;
    }
    let shift = mask.trailing_zeros();
    let max = mask >> shift;
    let v = (pixel & mask) >> shift;
    if max == 255 { u8::try_from(v).unwrap_or(255) } else { u8::try_from(v * 255 / max.max(1)).unwrap_or(255) }
}

/// The bytes a row of `width` pixels takes: padded to 32 bits, as X does.
#[must_use]
pub(super) fn stride(width: u32, bits: u8) -> usize {
    ((width as usize * usize::from(bits)).div_ceil(32)) * 4
}

/// A picture from the bytes of a `ZPixmap` reply. `None` when the format is not one of 16, 24 or 32 bits or the
/// data is shorter than the size says.
#[must_use]
pub(super) fn to_rgba(data: &[u8], width: u32, height: u32, f: &Format) -> Option<RgbaImage> {
    if !matches!(f.bits, 16 | 24 | 32) || width == 0 || height == 0 {
        return None;
    }
    let bytes = usize::from(f.bits / 8);
    let row = stride(width, f.bits);
    if data.len() < row * height as usize {
        return None;
    }
    let mut out = RgbaImage::new(width, height);
    for (y, dst_row) in out.rows_mut().enumerate() {
        let line = data.get(y * row..y * row + width as usize * bytes)?;
        for (dst, src) in dst_row.zip(line.chunks_exact(bytes)) {
            let p = if f.msb_first { src.iter().fold(0_u32, |a, b| (a << 8) | u32::from(*b)) } else { src.iter().rev().fold(0_u32, |a, b| (a << 8) | u32::from(*b)) };
            dst.0 = [channel(p, f.red), channel(p, f.green), channel(p, f.blue), 255];
        }
    }
    Some(out)
}
