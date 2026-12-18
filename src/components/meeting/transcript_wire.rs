//! The feed request of a transcript: raw samples in the body, who and how fast in the headers.

use tauri::http::HeaderMap;

use super::MeetError;
use crate::voice::audio;

/// The longest display name kept (characters).
const NAME_MAX: usize = 40;
/// The longest participant identity kept (characters).
const TRACK_MAX: usize = 128;

/// One chunk of one speaker's audio, at 16 kHz.
pub(super) struct Feed {
    pub id: u32,
    pub track: String,
    pub name: String,
    pub pcm: Vec<f32>,
}

/// Undoes `encodeURIComponent`. Header values must be plain ASCII, so the page sends names (Arabic too) percent-encoded.
#[must_use]
pub(super) fn percent_decode(raw: &str) -> String {
    let b = raw.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        let hex = |x: u8| {
            char::from(x)
                .to_digit(16)
                .and_then(|d| u8::try_from(d).ok())
        };
        match (
            b[i],
            b.get(i + 1).copied().and_then(hex),
            b.get(i + 2).copied().and_then(hex),
        ) {
            (b'%', Some(h), Some(l)) => {
                out.push(h * 16 + l);
                i += 3;
            }
            (c, ..) => {
                out.push(c);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn plain(raw: &str, max: usize) -> String {
    percent_decode(raw)
        .chars()
        .filter(|c| !c.is_control())
        .take(max)
        .collect::<String>()
        .trim()
        .to_owned()
}

fn header<'a>(h: &'a HeaderMap, name: &str) -> Option<&'a str> {
    h.get(name).and_then(|v| v.to_str().ok())
}

/// Reads a feed request: `x-transcript` (the id), `x-track`, `x-name` (both percent-encoded), `x-rate` (Hz of the samples).
///
/// # Errors
/// On a missing or bad header, or a body that is not whole samples.
pub(super) fn parse_feed(headers: &HeaderMap, body: &[u8]) -> Result<Feed, MeetError> {
    let id = header(headers, "x-transcript")
        .and_then(|v| v.parse().ok())
        .ok_or(MeetError::Invalid("x-transcript header"))?;
    let rate: u32 = header(headers, "x-rate")
        .and_then(|v| v.parse().ok())
        .ok_or(MeetError::Invalid("x-rate header"))?;
    let track = plain(
        header(headers, "x-track").ok_or(MeetError::Invalid("x-track header"))?,
        TRACK_MAX,
    );
    if track.is_empty() {
        return Err(MeetError::Invalid("x-track header"));
    }
    let name = plain(header(headers, "x-name").unwrap_or(""), NAME_MAX);
    let pcm = audio::resample_to_16k(&audio::decode_pcm(body)?, rate)?;
    Ok(Feed {
        id,
        track,
        name,
        pcm,
    })
}

#[cfg(test)]
#[path = "transcript_wire_test.rs"]
mod tests;
