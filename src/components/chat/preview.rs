//! `attach_preview` — the picture of an image the person attached, for its tile above the box and its full view.
//! The file is decoded and encoded again, so the page can only get pixels back, never a file's own bytes.

use std::{io::Cursor, path::Path};

use base64::Engine as _;
use image::{DynamicImage, ImageDecoder, ImageFormat, ImageReader, Limits};

const MAX_BYTES: u64 = 25 * 1024 * 1024;
const MAX_SIDE_IN: u32 = 12_000;

/// A `data:` URL of the png or jpeg at `path`, no side longer than `side` (64 to 2048). `None` for anything else.
pub(super) fn preview_url(path: &Path, side: u32) -> Option<String> {
    let meta = std::fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() > MAX_BYTES {
        return None;
    }
    let mut reader = ImageReader::open(path).ok()?.with_guessed_format().ok()?;
    if !matches!(reader.format(), Some(ImageFormat::Png | ImageFormat::Jpeg)) {
        return None;
    }
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_SIDE_IN);
    limits.max_image_height = Some(MAX_SIDE_IN);
    reader.limits(limits);
    let mut decoder = reader.into_decoder().ok()?;
    // A phone photo says which way up it goes in its EXIF data.
    let turned = decoder.orientation().ok();
    let mut picture = DynamicImage::from_decoder(decoder).ok()?;
    if let Some(o) = turned {
        picture.apply_orientation(o);
    }
    let side = side.clamp(64, 2048);
    if picture.width() > side || picture.height() > side {
        picture = picture.thumbnail(side, side);
    }
    let mut out = Cursor::new(Vec::new());
    let mime = if picture.color().has_alpha() {
        picture.write_to(&mut out, ImageFormat::Png).ok()?;
        "image/png"
    } else {
        DynamicImage::ImageRgb8(picture.to_rgb8()).write_to(&mut out, ImageFormat::Jpeg).ok()?;
        "image/jpeg"
    };
    let data = base64::engine::general_purpose::STANDARD.encode(out.into_inner());
    Some(format!("data:{mime};base64,{data}"))
}

#[tauri::command]
pub(super) async fn attach_preview(path: String, side: u32) -> Option<String> {
    tokio::task::spawn_blocking(move || preview_url(Path::new(&path), side))
        .await
        .ok()
        .flatten()
}

#[cfg(test)]
#[path = "preview_test.rs"]
mod tests;
