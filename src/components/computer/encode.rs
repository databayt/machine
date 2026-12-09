//! Pictures out: cut, shrink, and encode as PNG, or JPEG when the PNG is large.

use base64::{Engine as _, engine::general_purpose::STANDARD};
use image::{ExtendedColorType, ImageEncoder as _, RgbaImage, codecs::jpeg::JpegEncoder, codecs::png::PngEncoder, imageops};

use super::{
    config::{JPEG_QUALITY, PNG_MAX_BYTES},
    protocol::{ErrorCode, Content, Fail},
};

fn failed(e: impl std::fmt::Display) -> Fail {
    Fail::new(ErrorCode::Failed, format!("could not encode the picture: {e}"))
}

/// The picture at `size`, when it is not that size already.
pub(super) fn resized(img: RgbaImage, size: (u32, u32)) -> RgbaImage {
    if img.dimensions() == size { img } else { imageops::resize(&img, size.0, size.1, imageops::FilterType::Triangle) }
}

/// A rectangle (x, y, w, h) of the picture.
pub(super) fn cropped(img: &RgbaImage, (x, y, w, h): (u32, u32, u32, u32)) -> RgbaImage {
    imageops::crop_imm(img, x, y, w, h).to_image()
}

/// PNG, unless it comes to more than 1.5 MB: then JPEG at quality 80 (flattened to RGB first, JPEG has no alpha).
pub(super) fn encode(img: &RgbaImage) -> Result<Content, Fail> {
    let (w, h) = img.dimensions();
    let mut png = Vec::new();
    PngEncoder::new(&mut png).write_image(img.as_raw(), w, h, ExtendedColorType::Rgba8).map_err(failed)?;
    if png.len() <= PNG_MAX_BYTES {
        return Ok(Content::Image { data: STANDARD.encode(&png), mime: "image/png".to_owned() });
    }
    let rgb = image::DynamicImage::ImageRgba8(img.clone()).to_rgb8();
    let mut jpeg = Vec::new();
    JpegEncoder::new_with_quality(&mut jpeg, JPEG_QUALITY).write_image(rgb.as_raw(), w, h, ExtendedColorType::Rgb8).map_err(failed)?;
    Ok(Content::Image { data: STANDARD.encode(&jpeg), mime: "image/jpeg".to_owned() })
}
