//! social — the calls to kun's `/api/machine/social/*` routes, one function per route. Reads are GET, every write is a POST
//! (the `Api` trait has no other verbs). Answers pass through as JSON; a `{"ok":false,"error":"…"}` body is kun's own sentence
//! and is shown as it is. Nothing here is stored or logged.

use serde_json::Value;

use super::{SocialError, bad, check_ads_op, check_approve, check_dismiss, check_draft, check_post, check_queue_op, check_refine, valid_id, valid_name};
use crate::network::api::{Api, ApiError};

const BASE: &str = "/api/machine/social";

/// What an `ApiError` says to a person; kun's `{"error": code}` answers become plain sentences, and the free text of a 400
/// (`{"ok":false,"error":"Post content cannot be empty."}`) is shown as kun wrote it.
#[must_use]
pub fn api_message(e: &ApiError) -> String {
    let ApiError::Status { status, body } = e else { return e.to_string() };
    let error = serde_json::from_str::<Value>(body).ok().and_then(|v| v.get("error").and_then(Value::as_str).map(str::to_owned)).unwrap_or_default();
    match error.as_str() {
        "forbidden" => "your account does not have the marketing department".to_owned(),
        "unauthorized" => "kun did not accept this computer's token".to_owned(),
        "rate_limited" => "too many requests, try again in a minute".to_owned(),
        "" => format!("kun answered {status}"),
        text => text.chars().take(300).collect(),
    }
}

fn run(e: &ApiError) -> SocialError {
    SocialError::Run(api_message(e))
}

/// The answer as JSON; an `ok: false` answer (kun sends it with a 400, but be safe on a 200) is its own `error`.
fn parse(text: &str) -> Result<Value, SocialError> {
    let v: Value = serde_json::from_str(text).map_err(|_| SocialError::Run("kun's answer was not understood".to_owned()))?;
    if v.get("ok").and_then(Value::as_bool) == Some(false) {
        let why = v.get("error").and_then(Value::as_str).filter(|e| !e.is_empty()).unwrap_or("kun could not do that");
        return Err(SocialError::Run(why.chars().take(300).collect()));
    }
    Ok(v)
}

async fn get(api: &impl Api, path: &str) -> Result<Value, SocialError> {
    parse(&api.get(path).await.map_err(|e| run(&e))?)
}

async fn post(api: &impl Api, path: &str, body: &Value) -> Result<Value, SocialError> {
    parse(&api.post(path, body.to_string()).await.map_err(|e| run(&e))?)
}

/// `?brand=…&feature=…` from the ones given; each is checked as a plain name first, so nothing needs escaping.
fn query(pairs: &[(&str, Option<&str>)]) -> Result<String, SocialError> {
    let mut parts = Vec::new();
    for (k, v) in pairs {
        if let Some(v) = v.filter(|v| !v.is_empty()) {
            if !valid_name(v) {
                return Err(SocialError::Bad(format!("not a {k}")));
            }
            parts.push(format!("{k}={v}"));
        }
    }
    Ok(if parts.is_empty() { String::new() } else { format!("?{}", parts.join("&")) })
}

/// # Errors
/// When kun cannot be reached or refuses.
pub async fn config(api: &impl Api) -> Result<Value, SocialError> {
    get(api, &format!("{BASE}/config")).await
}

/// # Errors
/// When the brand is not a plain name, or kun cannot be reached or refuses.
pub async fn calendar(api: &impl Api, brand: Option<&str>) -> Result<Value, SocialError> {
    get(api, &format!("{BASE}/calendar{}", query(&[("brand", brand)])?)).await
}

/// # Errors
/// When kun cannot be reached or refuses.
pub async fn drafts(api: &impl Api) -> Result<Value, SocialError> {
    get(api, &format!("{BASE}/drafts")).await
}

/// # Errors
/// When the id is not a draft id, or kun cannot be reached or refuses.
pub async fn draft_read(api: &impl Api, id: &str) -> Result<Value, SocialError> {
    if !valid_id(id) {
        return Err(bad("not a draft id"));
    }
    get(api, &format!("{BASE}/draft?id={id}")).await
}

/// # Errors
/// When the request is plainly wrong, or kun cannot be reached or refuses.
pub async fn draft_request(api: &impl Api, body: &Value) -> Result<Value, SocialError> {
    check_draft(body)?;
    post(api, &format!("{BASE}/draft"), body).await
}

/// # Errors
/// When the request is plainly wrong, or kun cannot be reached or refuses.
pub async fn draft_refine(api: &impl Api, body: &Value) -> Result<Value, SocialError> {
    check_refine(body)?;
    post(api, &format!("{BASE}/draft/refine"), body).await
}

/// # Errors
/// When the brand or feature is not a plain name, or kun cannot be reached or refuses.
pub async fn media(api: &impl Api, brand: Option<&str>, feature: Option<&str>) -> Result<Value, SocialError> {
    get(api, &format!("{BASE}/media{}", query(&[("brand", brand), ("feature", feature)])?)).await
}

/// The queue. `all` asks for the sending and failed variants too, with their reason and link (`?all=1`); an older kun ignores it.
///
/// # Errors
/// When kun cannot be reached or refuses.
pub async fn queue(api: &impl Api, all: bool) -> Result<Value, SocialError> {
    get(api, &format!("{BASE}/queue{}", if all { "?all=1" } else { "" })).await
}

/// One change to the queue: `move`, `edit`, `unschedule` or `remove` (see [`check_queue_op`]). kun answers `{ok}` or its own sentence.
///
/// # Errors
/// When the change is plainly wrong, or kun cannot be reached or refuses (a stale `from` shows kun's sentence).
pub async fn queue_op(api: &impl Api, body: &Value) -> Result<Value, SocialError> {
    check_queue_op(body)?;
    post(api, &format!("{BASE}/queue"), body).await
}

/// A send that reached some channels and not others answers `ok: false` with each channel's outcome: that is a result to
/// show, not a failure to hide, so an answer that carries `results` is returned as it is.
fn keep_outcomes(text: &str) -> Option<Value> {
    serde_json::from_str::<Value>(text).ok().filter(|v| v.get("results").is_some_and(Value::is_array))
}

/// Posts a send and keeps a partial outcome (shared by publish and approve).
async fn send(api: &impl Api, path: &str, body: &Value) -> Result<Value, SocialError> {
    match api.post(path, body.to_string()).await {
        Ok(text) => keep_outcomes(&text).map_or_else(|| parse(&text), Ok),
        Err(ApiError::Status { body: text, .. }) if keep_outcomes(&text).is_some() => Ok(keep_outcomes(&text).unwrap_or(Value::Null)),
        Err(e) => Err(run(&e)),
    }
}

/// # Errors
/// When the post is plainly wrong, or kun cannot be reached or refuses (a partial send is an answer, not an error).
pub async fn publish(api: &impl Api, body: &Value) -> Result<Value, SocialError> {
    check_post(body, false)?;
    send(api, &format!("{BASE}/publish"), body).await
}

/// # Errors
/// When the approval is plainly wrong, or kun cannot be reached or refuses (a partial send is an answer, not an error; the draft stays used).
pub async fn approve(api: &impl Api, body: &Value) -> Result<Value, SocialError> {
    check_approve(body)?;
    send(api, &format!("{BASE}/approve"), body).await
}

/// # Errors
/// When the rejection is plainly wrong, or kun cannot be reached or refuses (a draft already handled shows kun's own sentence).
pub async fn dismiss(api: &impl Api, body: &Value) -> Result<Value, SocialError> {
    check_dismiss(body)?;
    post(api, &format!("{BASE}/dismiss"), body).await
}

/// # Errors
/// When the post or its time is plainly wrong, or kun cannot be reached or refuses.
pub async fn schedule(api: &impl Api, body: &Value) -> Result<Value, SocialError> {
    check_post(body, true)?;
    post(api, &format!("{BASE}/schedule"), body).await
}

/// # Errors
/// When the post is plainly wrong, or kun cannot be reached or refuses.
pub async fn review(api: &impl Api, body: &Value) -> Result<Value, SocialError> {
    check_post(body, false)?;
    post(api, &format!("{BASE}/review"), body).await
}

/// # Errors
/// When kun cannot be reached or refuses.
pub async fn measure(api: &impl Api) -> Result<Value, SocialError> {
    get(api, &format!("{BASE}/measure")).await
}

/// The paid ads, one row each with its numbers; one brand when given.
///
/// # Errors
/// When the brand is not a plain name, or kun cannot be reached or refuses.
pub async fn ads(api: &impl Api, brand: Option<&str>) -> Result<Value, SocialError> {
    get(api, &format!("{BASE}/ads{}", query(&[("brand", brand)])?)).await
}

/// One change to an ad: `add`, `enable`, `disable`, `budget` or `remove` (see [`check_ads_op`]). kun answers `{ok}` or its own sentence.
///
/// # Errors
/// When the change is plainly wrong, or kun cannot be reached or refuses (its sentence is shown as it is).
pub async fn ads_op(api: &impl Api, body: &Value) -> Result<Value, SocialError> {
    check_ads_op(body)?;
    post(api, &format!("{BASE}/ads"), body).await
}
