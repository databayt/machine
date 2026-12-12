use serde_json::Value;

use super::{
    config::{DISMISS_REASONS, MAX_BRIEF, MAX_CHANNELS, MAX_INSTRUCTION, MAX_MEDIA, MAX_NOTE, MAX_TEXT, MAX_URL},
    types::SocialError,
};

pub(super) fn bad(m: &str) -> SocialError {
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

/// The most posts one `move` carries (kun's limit).
const MAX_MOVES: usize = 50;

fn instant(v: Option<&Value>) -> bool {
    v.and_then(Value::as_str).is_some_and(|t| (10..=40).contains(&t.len()))
}

fn queue_kind(body: &Value) -> Result<(), SocialError> {
    match body.get("kind").and_then(Value::as_str) {
        Some("scheduled" | "draft") => Ok(()),
        _ => Err(bad("not a kind of post")),
    }
}

/// A change to the queue. `move`: 1 to 50 items, each a kind (`scheduled` or `draft`), an id, the `from` instant it was read
/// at (null for none) and the `at` instant it moves to. `edit`: a kind, an id, a text of 1 to 4000 characters and a language
/// (`ar` or `en`) when given. `pause`, `resume`, `unschedule` and `remove`: an id; `date`: an id and the instant it moves to.
///
/// # Errors
/// When something is plainly wrong, before any request leaves.
pub fn check_queue_op(body: &Value) -> Result<(), SocialError> {
    object(body)?;
    let id_ok = |v: &Value| v.get("id").and_then(Value::as_str).is_some_and(valid_id);
    match body.get("op").and_then(Value::as_str) {
        Some("move") => {
            let items = body.get("items").and_then(Value::as_array).ok_or_else(|| bad("nothing to move"))?;
            if items.is_empty() || items.len() > MAX_MOVES {
                return Err(bad("move 1 to 50 posts at a time"));
            }
            for it in items {
                queue_kind(it)?;
                if !id_ok(it) {
                    return Err(bad("not a post id"));
                }
                if !(matches!(it.get("from"), None | Some(Value::Null)) || instant(it.get("from"))) || !instant(it.get("at")) {
                    return Err(bad("choose when to send it"));
                }
            }
            Ok(())
        }
        Some("edit") => {
            queue_kind(body)?;
            if !id_ok(body) {
                return Err(bad("not a post id"));
            }
            if !(1..=MAX_TEXT).contains(&text_len(body, "text")) {
                return Err(bad("the post is 1 to 4000 characters"));
            }
            match body.get("lang") {
                None | Some(Value::Null) => Ok(()),
                Some(Value::String(l)) if l == "ar" || l == "en" => Ok(()),
                Some(_) => Err(bad("the language is ar or en")),
            }
        }
        Some("date") if id_ok(body) && instant(body.get("at")) => Ok(()),
        Some("date") => Err(bad("choose when to send it")),
        Some("pause" | "resume" | "unschedule" | "remove") if id_ok(body) => Ok(()),
        Some("pause" | "resume" | "unschedule" | "remove") => Err(bad("not a post id")),
        _ => Err(bad("not a change to the queue")),
    }
}

/// The most one ad may spend in all, in dollars, and the longest it may run (kun's limits; kun's sentence still wins).
const MAX_AD_DOLLARS: u64 = 50;
const MAX_AD_DAYS: u64 = 30;

fn whole(body: &Value, key: &str) -> Option<u64> {
    body.get(key).and_then(Value::as_u64)
}

fn check_budget(body: &Value) -> Result<(), SocialError> {
    let dollars = whole(body, "dollars").ok_or_else(|| bad("the dollars are a whole number"))?;
    let days = whole(body, "days").ok_or_else(|| bad("the days are a whole number"))?;
    if !(1..=MAX_AD_DAYS).contains(&days) {
        return Err(bad("an ad runs 1 to 30 days"));
    }
    if dollars > MAX_AD_DOLLARS {
        return Err(bad("an ad costs 50 dollars at most"));
    }
    if dollars < days {
        return Err(bad("an ad needs at least 1 dollar a day"));
    }
    Ok(())
}

/// A change to an ad. `add`: a `variantId`, whole `dollars` (at most 50) and `days` (1 to 30, with at least a dollar a day).
/// `budget`: an `id` and the same two numbers. `enable`, `disable`, `remove`: an `id`.
///
/// # Errors
/// When something is plainly wrong, before any request leaves.
pub fn check_ads_op(body: &Value) -> Result<(), SocialError> {
    object(body)?;
    let id_of = |key: &str| body.get(key).and_then(Value::as_str).is_some_and(valid_id);
    match body.get("op").and_then(Value::as_str) {
        Some("add") if id_of("variantId") => check_budget(body),
        Some("add") => Err(bad("not a post id")),
        Some("budget") if id_of("id") => check_budget(body),
        Some("enable" | "disable" | "remove") if id_of("id") => Ok(()),
        Some("budget" | "enable" | "disable" | "remove") => Err(bad("not an ad id")),
        _ => Err(bad("not a change to an ad")),
    }
}
