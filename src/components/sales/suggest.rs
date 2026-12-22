//! sales — suggested rewordings of the messages we send. A teammate proposes new words for an opener or for a part of a funnel stage
//! (`/api/machine/sales/suggestions` on kun, which keeps the list); only the owner's Mac accepts or declines. Nothing here changes what is
//! sent: accepting an opener first runs the same local edit as `sales_edit_message`, and only then tells kun.

use std::future::Future;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use ts_rs::TS;

use super::{
    config::MAX_NOTE,
    new_today::NOT_YET,
    parse::{bad, list, opt_text, parse_json, text_of},
    remote::{api_message, run},
    types::SalesError,
};
use crate::network::api::{Api, ApiError};

const PATH: &str = "/api/machine/sales/suggestions";
/// The longest suggested text, in characters.
pub(super) const MAX_BODY: usize = 4000;
const MAX_KEPT: usize = 200;
const BRANDS: [&str; 4] = ["hogwarts", "mkan", "kun", "databayt"];
const BLANKS: [&str; 5] = ["school", "video", "deck", "price", "line"];

/// What a suggestion is about: an opener (`email-ar@4`) or a part of a funnel stage of one brand (`<stage>.<ar|en>`,
/// `<stage>.silence.<i>.<ar|en>`, `<stage>.branch.<i>.<ar|en>`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum SuggestTarget {
    Opener { id: String },
    Funnel { brand: String, path: String },
}

/// One suggestion as kun keeps it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Suggestion {
    pub id: String,
    pub target: SuggestTarget,
    /// The words when it was suggested.
    pub before: String,
    pub body: String,
    pub note: Option<String>,
    /// The login of who suggested it.
    pub by: String,
    pub at: String,
    /// `waiting`, `accepted` or `declined`.
    pub state: String,
    pub decided_by: Option<String>,
    pub decided_at: Option<String>,
    pub reason: Option<String>,
}

fn plain(s: &str) -> bool {
    !s.chars().any(|c| c.is_control() && c != '\n')
}

/// A suggestion id: a UUID.
#[must_use]
pub(super) fn valid_uuid(s: &str) -> bool {
    s.len() == 36 && s.char_indices().all(|(i, c)| if matches!(i, 8 | 13 | 18 | 23) { c == '-' } else { c.is_ascii_hexdigit() })
}

/// An opener id: `email-ar@4`.
fn valid_opener_id(s: &str) -> bool {
    !s.is_empty() && s.len() <= 64 && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '@'))
}

/// A funnel path: dotted words, no empty part.
fn valid_path(s: &str) -> bool {
    !s.is_empty() && s.len() <= 120 && s.split('.').all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_')))
}

/// A brand name kun's sales files use.
#[must_use]
pub(super) fn valid_brand(s: &str) -> bool {
    BRANDS.contains(&s)
}

/// The `{blank}` words of a text.
fn blanks(text: &str) -> Vec<&str> {
    text.split('{').skip(1).filter_map(|rest| rest.split_once('}').map(|(w, _)| w)).collect()
}

/// A target the app will send: plain words, a known brand, and nothing that could name a path outside kun's own data.
fn check_target(t: &SuggestTarget) -> Result<(), SalesError> {
    match t {
        SuggestTarget::Opener { id } if valid_opener_id(id) => Ok(()),
        SuggestTarget::Opener { .. } => Err(bad("not an opener id")),
        SuggestTarget::Funnel { brand, path } if valid_brand(brand) && valid_path(path) => Ok(()),
        SuggestTarget::Funnel { .. } => Err(bad("not a funnel part")),
    }
}

/// A suggestion the app may send: the target, the words (1 to 4000 characters, an opener only with its own blanks) and a short note.
///
/// # Errors
/// A plain sentence for each thing that is not acceptable.
pub(super) fn check_new(target: &SuggestTarget, before: &str, body: &str, note: Option<&str>) -> Result<(), SalesError> {
    check_target(target)?;
    let n = body.trim().chars().count();
    if n == 0 || body.chars().count() > MAX_BODY {
        return Err(bad("the new words must be 1 to 4000 characters"));
    }
    if before.chars().count() > MAX_BODY || !plain(before) || !plain(body) {
        return Err(bad("the text has a character that cannot be sent"));
    }
    if let (SuggestTarget::Opener { .. }, Some(b)) = (target, blanks(body).into_iter().find(|b| !BLANKS.contains(b))) {
        return Err(bad(&format!("an opener may only use {{school}}, {{video}}, {{deck}}, {{price}} and {{line}}, not {{{b}}}")));
    }
    if note.is_some_and(|n| n.chars().count() > MAX_NOTE || !plain(n)) {
        return Err(bad("the note is too long (500 characters at most)"));
    }
    Ok(())
}

fn target_of(v: &Value) -> Option<SuggestTarget> {
    let t = v.get("target")?;
    let target = match text_of(t, "kind").as_str() {
        "opener" => SuggestTarget::Opener { id: text_of(t, "id") },
        "funnel" => SuggestTarget::Funnel { brand: text_of(t, "brand"), path: text_of(t, "path") },
        _ => return None,
    };
    check_target(&target).ok().map(|()| target)
}

fn suggestion_of(v: &Value) -> Option<Suggestion> {
    let (id, state) = (text_of(v, "id"), text_of(v, "state"));
    if !valid_uuid(&id) || !matches!(state.as_str(), "waiting" | "accepted" | "declined") {
        return None;
    }
    let cut = |k: &str, max: usize| opt_text(v, k).map(|s| s.chars().take(max).collect::<String>());
    Some(Suggestion {
        id,
        target: target_of(v)?,
        before: text_of(v, "before").chars().take(MAX_BODY).collect(),
        body: text_of(v, "body").chars().take(MAX_BODY).collect(),
        note: cut("note", MAX_NOTE),
        by: text_of(v, "by").chars().take(64).collect(),
        at: text_of(v, "at").chars().take(64).collect(),
        state,
        decided_by: cut("decidedBy", 64),
        decided_at: cut("decidedAt", 64),
        reason: cut("reason", MAX_NOTE),
    })
}

/// kun's list, newest first (`at`, then id), bad entries dropped.
#[must_use]
pub(super) fn parse_list(text: &str) -> Vec<Suggestion> {
    let Some(v) = parse_json(text) else { return Vec::new() };
    let mut all: Vec<Suggestion> = list(&v, "suggestions").iter().filter_map(suggestion_of).take(MAX_KEPT).collect();
    all.sort_by(|a, b| b.at.cmp(&a.at).then_with(|| a.id.cmp(&b.id)));
    all
}

/// One suggestion out of kun's answer to a write: `{ok, suggestion}`, or the suggestion itself.
fn one(text: &str) -> Result<Suggestion, SalesError> {
    let v = parse_json(text).ok_or_else(|| SalesError::Run("kun's answer could not be read".to_owned()))?;
    suggestion_of(v.get("suggestion").unwrap_or(&v)).ok_or_else(|| SalesError::Run("kun's answer could not be read".to_owned()))
}

/// What a refused write says to a person; kun's codes are `stale_before`, `bad_blank`, `bad_target`, `not_waiting`, `not_found`,
/// `forbidden` and `busy`. A 404 with no code is a kun without the route.
fn refused(e: &ApiError) -> SalesError {
    let ApiError::Status { status, body } = e else { return run(e) };
    let doc = serde_json::from_str::<Value>(body).unwrap_or(Value::Null);
    let (code, blank) = (text_of(&doc, "error"), text_of(&doc, "blank"));
    SalesError::Run(match (*status, code.as_str()) {
        (_, "stale_before") => "the words changed since this was suggested; read them again".to_owned(),
        (_, "bad_blank") => format!("the blank {{{blank}}} is not allowed in this text"),
        (_, "bad_target") => "kun does not know that message".to_owned(),
        (_, "not_waiting") | (409, _) => "that suggestion is not waiting any more".to_owned(),
        (_, "not_found") => "that suggestion is not in the list any more".to_owned(),
        (_, "busy") | (503, _) => "kun is busy, try again in a moment".to_owned(),
        (403, _) => "only the owner's Mac may decide a suggestion".to_owned(),
        (404, _) => NOT_YET.to_owned(),
        (400, c) if !c.is_empty() => format!("kun refused the words ({c})"),
        _ => api_message(e),
    })
}

/// Whether the text of `variants.json` lists a variant with this id.
#[must_use]
pub(super) fn variant_listed(text: &str, id: &str) -> bool {
    parse_json(text).is_some_and(|v| list(&v, "variants").iter().any(|x| text_of(x, "id") == id))
}

/// Every suggestion, newest first.
///
/// # Errors
/// When kun does not have the route yet, cannot be reached or refuses.
pub(super) async fn suggestions(api: &impl Api) -> Result<Vec<Suggestion>, SalesError> {
    api.get(PATH).await.map(|t| parse_list(&t)).map_err(|e| refused(&e))
}

/// Proposes new words; a new one by the same person for the same target replaces their waiting one (kun does that).
///
/// # Errors
/// For words or a target that are not acceptable, or when kun refuses.
pub(super) async fn suggest(api: &impl Api, target: &SuggestTarget, before: &str, body: &str, note: Option<&str>) -> Result<Suggestion, SalesError> {
    check_new(target, before, body, note)?;
    let mut doc = json!({ "target": target, "before": before, "body": body });
    if let Some(n) = note.map(str::trim).filter(|n| !n.is_empty()) {
        doc["note"] = json!(n);
    }
    one(&api.post(PATH, doc.to_string()).await.map_err(|e| refused(&e))?)
}

/// Accepts or declines one suggestion. An accepted opener that is a hogwarts variant (`is_variant`, read from the Mac's own
/// `variants.json`) is first written there by `edit` (given the opener id and the new words) and only then recorded; a computer that is not
/// that Mac (`remote`) refuses before anything is sent. Any other opener (kun's own files) and every funnel part is only recorded: kun's
/// `scripts/sales/funnel-apply.mjs --pull` writes those files.
///
/// # Errors
/// For a bad id or reason, a suggestion kun does not have, one that is not waiting, an edit that failed, or a refusal from kun.
pub(super) async fn decide<F, Fut>(api: &impl Api, remote: bool, id: &str, accept: bool, reason: Option<&str>, is_variant: impl Fn(&str) -> bool, edit: F) -> Result<Suggestion, SalesError>
where
    F: FnOnce(String, String) -> Fut,
    Fut: Future<Output = Result<(), SalesError>> + Send,
{
    if !valid_uuid(id) {
        return Err(bad("not a suggestion id"));
    }
    let reason = reason.map(str::trim).filter(|r| !r.is_empty());
    if reason.is_some_and(|r| r.chars().count() > MAX_NOTE || !plain(r)) {
        return Err(bad("the reason is too long (500 characters at most)"));
    }
    if accept {
        let found = suggestions(api).await?.into_iter().find(|s| s.id == id).ok_or_else(|| SalesError::Run("that suggestion is not in the list any more".to_owned()))?;
        if found.state != "waiting" {
            return Err(SalesError::Run("that suggestion is not waiting any more".to_owned()));
        }
        if let SuggestTarget::Opener { id: variant } = found.target {
            if remote {
                return Err(SalesError::Run("an opener is accepted on the Mac that sends it".to_owned()));
            }
            if is_variant(&variant) {
                edit(variant, found.body).await?;
            }
        }
    }
    let mut doc = json!({ "id": id, "state": if accept { "accepted" } else { "declined" } });
    if let Some(r) = reason {
        doc["reason"] = json!(r);
    }
    let answer = api.patch(PATH, doc.to_string()).await.map_err(|e| refused(&e))?;
    // The change is made. An answer in a shape we do not know is not a failure: read the list again for the new state.
    match one(&answer) {
        Ok(s) => Ok(s),
        Err(e) => suggestions(api).await?.into_iter().find(|s| s.id == id).ok_or(e),
    }
}

/// Takes one suggestion back (its author while it waits, or the owner's Mac).
///
/// # Errors
/// For a bad id, or when kun refuses.
pub(super) async fn remove(api: &impl Api, id: &str) -> Result<(), SalesError> {
    if !valid_uuid(id) {
        return Err(bad("not a suggestion id"));
    }
    api.delete(PATH, json!({ "id": id }).to_string()).await.map(|_| ()).map_err(|e| refused(&e))
}
