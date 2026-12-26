//! One picture from kun (`POST /api/machine/image`): the key, the model and the money cap are the server's
//! (D-20261226-openrouter-image-cap). Mirrors `src/lib/contract-image.ts`.

use std::time::Duration;

use base64::Engine as _;
use serde::{Deserialize, Serialize};

use super::api::{ApiError, HttpApi};

/// Longer than the server's own 150 s, so its answer is the one the person reads.
const LIMIT: Duration = Duration::from_mins(3);
/// The longest prompt the route takes, counted as the server counts it (UTF-16 units).
const PROMPT_MAX: usize = 8000;
/// Room for everything in the answer that is not the picture.
const ENVELOPE: u64 = 64 * 1024;
const NOT_UNDERSTOOD: &str = "Kun's answer was not understood, so there is no picture";
const TOO_LARGE: &str = "the picture is too large to keep (over 12 MB)";

#[derive(Serialize)]
struct Request<'a> {
    prompt: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    ratio: Option<&'a str>,
}

#[derive(Deserialize)]
struct Answer {
    ok: bool,
    b64: String,
    #[serde(rename = "mediaType")]
    media_type: String,
}

/// Whether this computer is signed in to kun. Blocking (it may read the credential store).
#[must_use]
pub fn signed_in() -> bool {
    matches!(super::token::load(), Ok(Some(_)))
}

/// What a non-2xx answer means for the person. The body's `error` decides: `cap` and `daily` share a status.
#[must_use]
pub fn refusal(status: u16, body: &str) -> String {
    let code = serde_json::from_str::<serde_json::Value>(body).ok().and_then(|v| v["error"].as_str().map(str::to_owned));
    let why = match (status, code.as_deref()) {
        (401 | 403, _) => "Kun did not accept this computer's sign-in: sign in again in Settings",
        (_, Some("bad_request")) => "OpenRouter could not take that description: try shorter, simpler words",
        (_, Some("cap")) => "the team's picture money for this month is used up",
        (_, Some("daily")) => "you have made all of today's pictures: try again tomorrow",
        (_, Some("refused")) => "the picture model refused that description: change the words",
        (_, Some("unavailable")) => "OpenRouter pictures are not available on Kun right now",
        (_, Some("failed")) => "OpenRouter did not make the picture: try again",
        _ => return format!("Kun could not make the picture (it answered {status}): try again later"),
    };
    why.to_owned()
}

fn explain(e: ApiError) -> String {
    match e {
        ApiError::NoToken => "sign in to Kun in Settings to make pictures with OpenRouter".to_owned(),
        ApiError::Status { status, body } => refusal(status, &body),
        ApiError::Timeout(_) => format!("the picture took longer than {} minutes", LIMIT.as_secs() / 60),
        ApiError::Transport(_) | ApiError::Decode(_) => "could not reach Kun: check the connection and try again".to_owned(),
    }
}

/// The picture in a 200 answer and its file extension, at most `max` bytes.
///
/// # Errors
/// A sentence when the answer is not a picture or the picture is too large.
pub fn read_answer(body: &[u8], max: u64) -> Result<(Vec<u8>, &'static str), String> {
    let answer: Answer = serde_json::from_slice(body).map_err(|_| NOT_UNDERSTOOD.to_owned())?;
    let ext = match answer.media_type.as_str() {
        "image/png" => "png",
        "image/jpeg" => "jpg",
        "image/webp" => "webp",
        _ => return Err(NOT_UNDERSTOOD.to_owned()),
    };
    let bytes = base64::engine::general_purpose::STANDARD.decode(answer.b64).map_err(|_| NOT_UNDERSTOOD.to_owned())?;
    if !answer.ok || bytes.is_empty() {
        return Err(NOT_UNDERSTOOD.to_owned());
    }
    if bytes.len() as u64 > max {
        return Err(TOO_LARGE.to_owned());
    }
    Ok((bytes, ext))
}

/// Asks kun for one picture of at most `max` bytes. Dropping the future cancels the request.
///
/// # Errors
/// A short sentence for the person.
pub async fn draw(prompt: &str, ratio: Option<&str>, max: u64) -> Result<(Vec<u8>, &'static str), String> {
    if prompt.encode_utf16().count() > PROMPT_MAX {
        return Err(format!("the description is too long for OpenRouter (at most {PROMPT_MAX} characters)"));
    }
    let body = serde_json::to_string(&Request { prompt, ratio }).map_err(|e| e.to_string())?;
    let api = HttpApi::from_process().map_err(explain)?;
    let mut res = api.post_stream("/api/machine/image", body, LIMIT).await.map_err(explain)?;
    // Base64 is four characters for three bytes; a longer body is not read to its end.
    let bound = max.div_ceil(3) * 4 + ENVELOPE;
    if res.content_length().is_some_and(|n| n > bound) {
        return Err(TOO_LARGE.to_owned());
    }
    let mut got = Vec::new();
    loop {
        let chunk = res.chunk().await.map_err(|e| explain(if e.is_timeout() { ApiError::Timeout(String::new()) } else { ApiError::Transport(String::new()) }))?;
        let Some(chunk) = chunk else { break };
        if (got.len() + chunk.len()) as u64 > bound {
            return Err(TOO_LARGE.to_owned());
        }
        got.extend_from_slice(&chunk);
    }
    read_answer(&got, max)
}

#[cfg(test)]
#[path = "picture_test.rs"]
mod tests;
