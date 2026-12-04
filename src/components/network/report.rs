//! Report an issue (kun `POST/GET /api/machine/report`): the report block's three calls. The payload is the
//! one the web dialog builds, so it stays a JSON value here (kun owns its schema); this file is the size and
//! shape checks and the voice-note upload. Every input is re-validated: the TypeScript side is a convenience,
//! not a gate. The three commands are in `rust.rs`.

use serde::Deserialize;

use super::api::{self, Api};
use super::NetError;

const PATH: &str = "/api/machine/report";

/// The largest report body kun reads (the dialog's text, steps and console lines fit in a few KB).
pub const MAX_BODY: usize = 64 * 1024;
/// The largest voice note kun stores.
pub const MAX_UPLOAD: usize = 3 * 1024 * 1024;
/// What kun accepts as an attachment.
pub const MIMES: [&str; 5] = ["image/jpeg", "image/png", "audio/webm", "audio/mp4", "audio/ogg"];

#[derive(Debug, Deserialize)]
struct Uploaded {
    key: String,
}

/// A file name kun will store: letters, digits, `.`, `_` and `-`, 1 to 64.
#[must_use]
pub fn valid_filename(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

/// Files a report. Answers kun's `{ref, status, issue?}` as is.
///
/// # Errors
/// A payload that is not an object or is over 64 KB, or a failed call (a 422 is kun refusing the text).
pub async fn submit(api: &impl Api, payload: serde_json::Value) -> Result<serde_json::Value, NetError> {
    if !payload.is_object() {
        return Err(NetError::Invalid("report is not an object"));
    }
    let body = serde_json::to_string(&payload).map_err(|_| NetError::Invalid("report cannot be written"))?;
    if body.len() > MAX_BODY {
        return Err(NetError::Invalid("report is too large"));
    }
    let text = api.post(PATH, body).await?;
    serde_json::from_str(&text).map_err(|e| api::ApiError::Decode(e.to_string()).into())
}

/// This login's own reports, newest first (`{reports: [...]}` as kun sends it).
///
/// # Errors
/// From the transport.
pub async fn mine(api: &impl Api) -> Result<serde_json::Value, NetError> {
    Ok(api::get_json(api, PATH).await?)
}

/// Uploads one attachment and returns its key.
///
/// # Errors
/// An empty or oversized file (over 3 MB), a mime kun does not take, a bad file name, or a failed call.
pub async fn upload(api: &impl Api, bytes: Vec<u8>, filename: &str, mime: &str) -> Result<String, NetError> {
    if bytes.is_empty() {
        return Err(NetError::Invalid("report file is empty"));
    }
    if bytes.len() > MAX_UPLOAD {
        return Err(NetError::Invalid("report file is too large"));
    }
    if !MIMES.contains(&mime) {
        return Err(NetError::Invalid("report file type is not accepted"));
    }
    if !valid_filename(filename) {
        return Err(NetError::Invalid("report file name is invalid"));
    }
    let text = api.post_multipart(PATH, "file", filename, mime, bytes).await?;
    let got: Uploaded = serde_json::from_str(&text).map_err(|e| api::ApiError::Decode(e.to_string()))?;
    Ok(got.key)
}

#[cfg(test)]
#[path = "report_test.rs"]
mod tests;
