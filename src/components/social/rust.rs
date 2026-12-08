//! social — the Marketing department's gear tabs (Calendar, Draft, Media, Publish, Measure), read and written through kun.
//!
//! Every call goes to kun's `/api/machine/social/*` routes with the machine's bearer token (the network feature's client);
//! kun holds the page tokens and writes the ledger, so nothing here touches a channel directly. Bodies and answers pass through
//! as JSON values: kun's zod schemas are the source of truth, and this side only refuses what is plainly wrong before a request
//! leaves (a bad id, an empty or over-long text, too many media). Nothing is stored or logged: a draft, a post and its links
//! live in the one answer asked for.

use serde::Serialize;
use serde_json::Value;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

use crate::network::api::HttpApi;

#[path = "remote.rs"]
pub mod remote;

/// The longest post text, in characters (kun's limit).
pub const MAX_TEXT: usize = 4000;
/// The longest draft brief, in characters.
pub const MAX_BRIEF: usize = 2000;
/// The longest refinement instruction, in characters.
pub const MAX_INSTRUCTION: usize = 1000;
/// The most media one post or draft carries.
pub const MAX_MEDIA: usize = 10;
/// The longest media URL, in characters.
pub const MAX_URL: usize = 2048;
/// The most channels one post is sent to.
pub const MAX_CHANNELS: usize = 12;
/// The longest note on a rejected draft, in characters.
pub const MAX_NOTE: usize = 500;
/// The reasons a draft can be rejected for (kun's list).
pub const DISMISS_REASONS: [&str; 7] = ["hook", "two-posts", "untrue", "register", "cta", "length", "other"];

#[derive(Debug, thiserror::Error)]
pub enum SocialError {
    #[error("{0}")]
    Bad(String),
    #[error("{0}")]
    Run(String),
}

impl Serialize for SocialError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

fn bad(m: &str) -> SocialError {
    SocialError::Bad(m.to_owned())
}

fn plain(s: &str, max: usize, extra: &[char]) -> bool {
    !s.is_empty() && s.chars().count() <= max && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || extra.contains(&c))
}

/// A draft id as kun writes it (a cuid): letters, digits, `-`, `_`; 1 to 64 characters.
#[must_use]
pub fn valid_id(s: &str) -> bool {
    plain(s, 64, &[])
}

/// A product, channel or feature id: letters, digits, `-`, `_` and `.`; 1 to 60 characters.
#[must_use]
pub fn valid_name(s: &str) -> bool {
    plain(s, 60, &['.'])
}

/// A calendar slot key: `<brand>#NNN`.
#[must_use]
pub fn valid_slot(s: &str) -> bool {
    s.split_once('#').is_some_and(|(b, n)| !b.is_empty() && b.chars().all(|c| c.is_ascii_lowercase()) && n.len() == 3 && n.chars().all(|c| c.is_ascii_digit()))
}

fn text_len(v: &Value, key: &str) -> usize {
    v.get(key).and_then(Value::as_str).map_or(0, |t| t.trim().chars().count())
}

fn object(body: &Value) -> Result<&serde_json::Map<String, Value>, SocialError> {
    body.as_object().ok_or_else(|| bad("the request is not an object"))
}

fn check_media(body: &Value) -> Result<(), SocialError> {
    let Some(media) = body.get("mediaUrls").filter(|m| !m.is_null()) else { return Ok(()) };
    let list = media.as_array().ok_or_else(|| bad("the media is not a list"))?;
    if list.len() > MAX_MEDIA {
        return Err(bad("at most 10 media items per post"));
    }
    for u in list {
        let u = u.as_str().ok_or_else(|| bad("a media entry is not a link"))?;
        if u.chars().count() > MAX_URL || !(u.starts_with("https://") || u.starts_with("http://")) {
            return Err(bad("media must be a full http(s) link"));
        }
    }
    Ok(())
}

fn check_optional_name(body: &Value, key: &str, what: &str) -> Result<(), SocialError> {
    match body.get(key) {
        None | Some(Value::Null) => Ok(()),
        Some(Value::String(s)) if valid_name(s) => Ok(()),
        Some(_) => Err(SocialError::Bad(format!("not a {what}"))),
    }
}

fn check_product(body: &Value) -> Result<(), SocialError> {
    match body.get("product").and_then(Value::as_str) {
        Some(p) if valid_name(p) => Ok(()),
        _ => Err(bad("choose a product")),
    }
}

/// A draft request: a product, a brief of 3 to 2000 characters, at most 10 media, a slot and a feature when given.
///
/// # Errors
/// When something is plainly wrong, before any request leaves.
pub fn check_draft(body: &Value) -> Result<(), SocialError> {
    object(body)?;
    check_product(body)?;
    if !(3..=MAX_BRIEF).contains(&text_len(body, "brief")) {
        return Err(bad("the brief is 3 to 2000 characters"));
    }
    check_media(body)?;
    check_optional_name(body, "feature", "feature")?;
    match body.get("slot") {
        None | Some(Value::Null) => Ok(()),
        Some(Value::String(s)) if valid_slot(s) => Ok(()),
        Some(_) => Err(bad("not a calendar slot")),
    }
}

/// A refinement: the draft's id and an instruction of 3 to 1000 characters.
///
/// # Errors
/// When something is plainly wrong, before any request leaves.
pub fn check_refine(body: &Value) -> Result<(), SocialError> {
    object(body)?;
    if !body.get("parentId").and_then(Value::as_str).is_some_and(valid_id) {
        return Err(bad("not a draft id"));
    }
    if !(3..=MAX_INSTRUCTION).contains(&text_len(body, "instruction")) {
        return Err(bad("the change is 3 to 1000 characters"));
    }
    Ok(())
}

/// A post: product, text of 1 to 4000 characters, 1 to 12 channels, at most 10 media; `scheduled` also needs `scheduledFor`.
///
/// # Errors
/// When something is plainly wrong, before any request leaves.
pub fn check_post(body: &Value, scheduled: bool) -> Result<(), SocialError> {
    object(body)?;
    check_product(body)?;
    if !(1..=MAX_TEXT).contains(&text_len(body, "text")) {
        return Err(bad("the post is 1 to 4000 characters"));
    }
    let channels = body.get("channels").and_then(Value::as_array).ok_or_else(|| bad("select at least one channel"))?;
    if channels.is_empty() || channels.len() > MAX_CHANNELS || !channels.iter().all(|c| c.as_str().is_some_and(valid_name)) {
        return Err(bad("select at least one channel"));
    }
    check_media(body)?;
    if scheduled && !body.get("scheduledFor").and_then(Value::as_str).is_some_and(|t| (10..=40).contains(&t.len())) {
        return Err(bad("choose when to send it"));
    }
    Ok(())
}

/// An approval: a post (see [`check_post`]) that claims the draft `draftId`, in mode `now` or `schedule` (which needs `scheduledFor`).
///
/// # Errors
/// When something is plainly wrong, before any request leaves.
pub fn check_approve(body: &Value) -> Result<(), SocialError> {
    object(body)?;
    if !body.get("draftId").and_then(Value::as_str).is_some_and(valid_id) {
        return Err(bad("not a draft id"));
    }
    let scheduled = match body.get("mode").and_then(Value::as_str) {
        Some("now") => false,
        Some("schedule") => true,
        _ => return Err(bad("choose now or schedule")),
    };
    check_post(body, scheduled)
}

/// A rejection: the draft's id, a reason from [`DISMISS_REASONS`] when given, a note of at most 500 characters when given.
///
/// # Errors
/// When something is plainly wrong, before any request leaves.
pub fn check_dismiss(body: &Value) -> Result<(), SocialError> {
    object(body)?;
    if !body.get("draftId").and_then(Value::as_str).is_some_and(valid_id) {
        return Err(bad("not a draft id"));
    }
    match body.get("reason") {
        None | Some(Value::Null) => {}
        Some(Value::String(r)) if DISMISS_REASONS.contains(&r.as_str()) => {}
        Some(_) => return Err(bad("not a reason")),
    }
    match body.get("note") {
        None | Some(Value::Null) => Ok(()),
        Some(Value::String(n)) if n.chars().count() <= MAX_NOTE => Ok(()),
        Some(_) => Err(bad("the note is 500 characters at most")),
    }
}

fn kun() -> Result<HttpApi, SocialError> {
    HttpApi::from_process().map_err(|e| SocialError::Run(remote::api_message(&e)))
}

// ---------------------------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------------------------

/// `social_config` — the products and channels, with which channel is wired for which product.
#[tauri::command]
async fn social_config() -> Result<Value, SocialError> {
    remote::config(&kun()?).await
}

/// `social_calendar` — the plan's slots with their state, for one brand or all.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_calendar(brand: Option<String>) -> Result<Value, SocialError> {
    remote::calendar(&kun()?, brand.as_deref()).await
}

/// `social_drafts` — the answered drafts.
#[tauri::command]
async fn social_drafts() -> Result<Value, SocialError> {
    remote::drafts(&kun()?).await
}

/// `social_draft_read` — one draft by id: its status, and its copy once answered.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_draft_read(id: String) -> Result<Value, SocialError> {
    remote::draft_read(&kun()?, &id).await
}

/// `social_draft_request` — files a draft request.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_draft_request(body: Value) -> Result<Value, SocialError> {
    remote::draft_request(&kun()?, &body).await
}

/// `social_draft_refine` — files the next turn of a draft.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_draft_refine(body: Value) -> Result<Value, SocialError> {
    remote::draft_refine(&kun()?, &body).await
}

/// `social_media` — the brand's media library.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_media(brand: Option<String>, feature: Option<String>) -> Result<Value, SocialError> {
    remote::media(&kun()?, brand.as_deref(), feature.as_deref()).await
}

/// `social_queue` — the scheduled and the published variants.
#[tauri::command]
async fn social_queue() -> Result<Value, SocialError> {
    remote::queue(&kun()?).await
}

/// `social_publish` — sends the post now.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_publish(body: Value) -> Result<Value, SocialError> {
    remote::publish(&kun()?, &body).await
}

/// `social_schedule` — queues the post for a moment (scheduling is the approval).
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_schedule(body: Value) -> Result<Value, SocialError> {
    remote::schedule(&kun()?, &body).await
}

/// `social_review` — stages the post for someone else to approve; the answer holds the signed links.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_review(body: Value) -> Result<Value, SocialError> {
    remote::review(&kun()?, &body).await
}

/// `social_approve` — claims the draft on kun, then sends or schedules it (a partial send is an answer, not an error).
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_approve(body: Value) -> Result<Value, SocialError> {
    remote::approve(&kun()?, &body).await
}

/// `social_dismiss` — rejects a draft with a reason, so it leaves the list.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_dismiss(body: Value) -> Result<Value, SocialError> {
    remote::dismiss(&kun()?, &body).await
}

/// `social_measure` — the ledger rows: brand, channel, text, status, when, reach.
#[tauri::command]
async fn social_measure() -> Result<Value, SocialError> {
    remote::measure(&kun()?).await
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("social")
        .invoke_handler(tauri::generate_handler![
            social_config,
            social_calendar,
            social_drafts,
            social_draft_read,
            social_draft_request,
            social_draft_refine,
            social_media,
            social_queue,
            social_publish,
            social_schedule,
            social_review,
            social_approve,
            social_dismiss,
            social_measure
        ])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
