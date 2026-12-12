//! network — the loop config of the Social and Outreach lines: `GET`/`PUT /api/machine/loops/{social|outreach}/config`.
//! One command, `loop_config`, with the verb in `method`. A refusal reaches the page as an object, not a sentence: `status`
//! (400, 403 or 409), a short `message` and kun's own `body`, so a 409 carries the `current` document the page re-reads.

use serde::Serialize;
use serde_json::Value;

use super::api::{Api, ApiError};

/// What the page gets when a loop call does not succeed.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct LoopError {
    /// The HTTP status when kun answered, else absent (no token, no network, a bad request of ours).
    pub status: Option<u16>,
    pub message: String,
    /// kun's answer body as JSON when it was one (`{error, details}` or `{error:"version_conflict", current}`).
    pub body: Option<Value>,
}

impl LoopError {
    fn local(message: &str) -> Self {
        Self { status: None, message: message.to_owned(), body: None }
    }
}

impl From<ApiError> for LoopError {
    fn from(e: ApiError) -> Self {
        match e {
            ApiError::Status { status, body } => Self {
                status: Some(status),
                message: match status {
                    400 => "bad_request",
                    403 => "forbidden",
                    409 => "version_conflict",
                    _ => "refused",
                }
                .to_owned(),
                body: serde_json::from_str(&body).ok(),
            },
            other => Self { status: None, message: other.to_string(), body: None },
        }
    }
}

/// The route of one loop; only the two loops exist.
fn path_of(lp: &str) -> Result<String, LoopError> {
    match lp {
        "social" | "outreach" => Ok(format!("/api/machine/loops/{lp}/config")),
        _ => Err(LoopError::local("not a loop")),
    }
}

/// GET (`body` None) or PUT (`body` an object with `baseVersion` and `config`) one loop's config; the document as JSON.
///
/// # Errors
/// An unknown loop or verb, a PUT body that is not `{baseVersion, config}`, or kun's refusal ([`LoopError`]).
pub async fn loop_config_with(api: &impl Api, lp: &str, method: &str, body: Option<Value>) -> Result<Value, LoopError> {
    let path = path_of(lp)?;
    let text = match method {
        "GET" => api.get(&path).await?,
        "PUT" => {
            let b = body
                .filter(|b| b.get("baseVersion").is_some_and(Value::is_u64) && b.get("config").is_some_and(Value::is_object))
                .ok_or_else(|| LoopError::local("a PUT needs baseVersion and config"))?;
            api.put(&path, b.to_string()).await?
        }
        _ => return Err(LoopError::local("method is GET or PUT")),
    };
    serde_json::from_str(&text).map_err(|e| LoopError::local(&format!("kun's answer was not understood: {e}")))
}

#[cfg(test)]
#[path = "loops_test.rs"]
mod tests;
