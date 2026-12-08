use serde::Serialize;
use ts_rs::TS;

#[derive(Debug, thiserror::Error)]
pub enum MediaError {
    #[error("repository name is invalid")]
    BadRepo,
    #[error("could not find the repositories folder: {0}")]
    Root(String),
}

impl Serialize for MediaError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// One image or video the person can attach as a reference.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "media/types.ts")]
pub struct MediaItem {
    pub id: String,
    /// `image` or `video`.
    pub kind: String,
    pub title_ar: String,
    pub title_en: String,
    /// What the grid shows: a video's poster, an image's smallest rendition. Empty when there is none.
    pub thumb: String,
    /// What the message cites: the h264 mp4, or the largest image.
    pub url: String,
    pub width: u32,
    pub height: u32,
    /// Seconds; 0 for images.
    pub duration: f64,
    /// `ar`, `en`, or empty when the item serves both.
    pub lang: String,
}
