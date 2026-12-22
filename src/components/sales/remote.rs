//! sales — the same screen on a computer with no hogwarts files (a teammate's Windows laptop). The Mac pushes its sales
//! state to kun (`scripts/machine/sales-sync.mjs`); this reads it from `GET /api/machine/sales/state`, and the few hands go
//! through kun routes that write to Twenty with a key only the kun Worker holds: `touch`, `paid`, `approve`, `names`,
//! `pipeline` and `company/<id>/phone`. Every call is the network feature's bearer client; nothing here is stored or logged.
//! A Mac that has `<hogwarts>/scripts/crm/.data` never comes here.

use std::path::Path;

use serde_json::{Value, json};

use super::{
    Approval,
    Approved,
    Company,
    Logged,
    MAX_TEXT,
    SalesError,
    SalesState,
    Wave,
    is_open_stage,
    parse::{bad, list, opt_text, text_of},
    parse_companies,
    parse_metrics,
    parse_today,
    parse_wave,
    valid_company_id,
    valid_wave,
    wa_url_text,
    waves::tally,
    with_previews,
};
use crate::network::api::{Api, ApiError};

pub use super::remote_crm::{crm_add, crm_list, crm_note, crm_phone, crm_update, mkan_feed, team_job_ask, team_jobs};

/// Names go to kun this many at a time (its limit per request).
const NAMES_PER_CALL: usize = 400;

/// Whether this computer has no sales files of its own: no `<hogwarts>/scripts/crm/.data`. A Windows computer never has: a
/// `.data` there is the copy the runner shares with kun (see `runner.rs`), and the screen keeps reading kun.
#[must_use]
pub fn is_remote(hogwarts: &Path) -> bool {
    cfg!(windows) || !hogwarts.join("scripts/crm/.data").is_dir()
}

/// What an `ApiError` says to a person; kun's `{"error": code}` answers become plain sentences.
#[must_use]
pub fn api_message(e: &ApiError) -> String {
    let ApiError::Status { status, body } = e else { return e.to_string() };
    let code = serde_json::from_str::<Value>(body).ok().and_then(|v| v.get("error").and_then(Value::as_str).map(str::to_owned)).unwrap_or_default();
    match code.as_str() {
        "crm_not_configured" => "the CRM is not set up on kun yet (ask Abdout to add its key)".to_owned(),
        "crm_unreachable" => "kun could not reach the CRM".to_owned(),
        "mkan_not_configured" => "kun is not connected to Mkan yet (ask Abdout to add the shared token)".to_owned(),
        "mkan_unreachable" | "mkan_bad_answer" => "kun could not read Mkan just now".to_owned(),
        "line_not_configured" => "the sales line is not set up on kun yet (ask Abdout to add its secret)".to_owned(),
        "line_unreachable" => "kun could not reach the sales line".to_owned(),
        "line_refused" => "the sales line refused it".to_owned(),
        "crm_refused" => "the CRM refused the change".to_owned(),
        "not_found" => "that school is not in the CRM".to_owned(),
        "forbidden" => "your account does not have the sales department".to_owned(),
        "no_state" => "the Mac has not shared the sales state yet".to_owned(),
        "store_not_configured" => "kun's store is not set up".to_owned(),
        "rate_limited" => "too many requests, try again in a minute".to_owned(),
        "unauthorized" => "kun did not accept this computer's token".to_owned(),
        _ => format!("kun answered {status}"),
    }
}

pub(super) fn run(e: &ApiError) -> SalesError {
    SalesError::Run(api_message(e))
}

/// The state kun holds: its four documents and the approvals still waiting for the Mac (shown as approved, by whom).
#[must_use]
pub fn parse_remote_state(text: &str) -> SalesState {
    let Some(v) = serde_json::from_str::<Value>(text).ok().filter(Value::is_object) else { return SalesState::default() };
    let doc = |k: &str| v.get(k).filter(|d| d.is_object()).map(Value::to_string);
    let variants = doc("variants");
    // `waves.list` holds every open wave; an older Mac pushes only the newest one, as `wave`.
    let mut waves: Vec<Wave> = v.get("waves").map(|w| list(w, "list").iter().filter_map(|x| parse_wave(&x.to_string())).collect()).unwrap_or_default();
    if waves.is_empty() {
        waves.extend(doc("wave").and_then(|t| parse_wave(&t)));
    }
    let waves = waves
        .into_iter()
        .map(|w| {
            let mut w = with_previews(w, variants.as_deref());
            if w.approved.is_none() {
                // The Mac has not applied it yet, but a person already said yes: show it as theirs.
                w.approved = list(&v, "pending").iter().find(|p| text_of(p, "wave") == w.wave && !text_of(p, "by").is_empty()).map(|p| Approval { by: text_of(p, "by"), at: text_of(p, "at") });
                tally(&mut w);
            }
            w
        })
        .collect();
    SalesState {
        today: doc("today").map(|t| parse_today(&t)).unwrap_or_default(),
        waves,
        metrics: doc("metrics").map(|t| parse_metrics(&t)).unwrap_or_default(),
        out: v.get("out").and_then(super::out::parse_out),
    }
}

/// # Errors
/// When kun cannot be reached or has nothing yet.
pub async fn state(api: &impl Api) -> Result<SalesState, SalesError> {
    api.get("/api/machine/sales/state").await.map(|t| parse_remote_state(&t)).map_err(|e| run(&e))
}

/// # Errors
/// When kun or the CRM cannot answer.
pub async fn names(api: &impl Api, ids: &[String]) -> Result<Vec<Company>, SalesError> {
    let valid: Vec<&String> = ids.iter().filter(|i| valid_company_id(i)).collect();
    let mut out = Vec::new();
    for chunk in valid.chunks(NAMES_PER_CALL) {
        let text = api.post("/api/machine/sales/names", json!({ "ids": chunk }).to_string()).await.map_err(|e| run(&e))?;
        out.extend(parse_companies(&text).0);
    }
    Ok(out)
}

/// # Errors
/// When kun or the CRM cannot answer.
pub async fn pipeline(api: &impl Api) -> Result<Vec<Company>, SalesError> {
    let text = api.get("/api/machine/sales/pipeline").await.map_err(|e| run(&e))?;
    Ok(parse_companies(&text).0.into_iter().filter(|c| is_open_stage(&c.stage)).collect())
}

/// The phone digits of one company, for the one click of "Open `WhatsApp`".
///
/// # Errors
/// When the id is not a company id, or kun or the CRM cannot answer.
pub async fn phone(api: &impl Api, company_id: &str) -> Result<String, SalesError> {
    if !valid_company_id(company_id) {
        return Err(bad("not a company id"));
    }
    let text = api.get(&format!("/api/machine/sales/company/{company_id}/phone")).await.map_err(|e| run(&e))?;
    Ok(serde_json::from_str::<Value>(&text).ok().map(|v| text_of(&v, "digits")).unwrap_or_default())
}

/// The `wa.me` link for a school: no wave text here (the Mac renders it), so the chat opens bare.
///
/// # Errors
/// When the school has no usable phone.
pub fn whatsapp_url(digits: &str) -> Result<String, SalesError> {
    wa_url_text(digits, None::<&str>.filter(|t| t.len() <= MAX_TEXT)).ok_or_else(|| bad("this school has no phone in the CRM"))
}

/// A touch through kun: `paid` goes to its own route, every other kind to `touch`.
///
/// # Errors
/// When the ids or kind are not acceptable, or kun or the CRM refuses.
pub async fn log(api: &impl Api, company_id: &str, kind: &str, note: Option<&str>, touch: Option<u32>) -> Result<Logged, SalesError> {
    if !valid_company_id(company_id) {
        return Err(bad("not a company id"));
    }
    if !super::LOG_KINDS.contains(&kind) {
        return Err(bad("not a kind of touch"));
    }
    let note = note.map(str::trim).filter(|n| !n.is_empty());
    if note.is_some_and(|n| n.chars().count() > super::MAX_NOTE) {
        return Err(bad("the note is too long (500 characters at most)"));
    }
    if touch.is_some_and(|t| !(1..=super::MAX_TOUCH).contains(&t)) {
        return Err(bad("not a touch number"));
    }
    let text = if kind == "paid" {
        api.post("/api/machine/sales/paid", json!({ "companyId": company_id }).to_string()).await
    } else {
        let mut body = json!({ "companyId": company_id, "kind": kind });
        if let Some(n) = note {
            body["note"] = json!(n);
        }
        if let Some(t) = touch {
            body["touch"] = json!(t);
        }
        api.post("/api/machine/sales/touch", body.to_string()).await
    }
    .map_err(|e| run(&e))?;
    let v: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    Ok(Logged { wave: None, event: opt_text(&v, "event").unwrap_or_else(|| kind.to_owned()), stage: opt_text(&v, "stage") })
}

/// Records the approval on kun; the Mac applies it on its next sync.
///
/// # Errors
/// When the wave id is not a plain name, or kun refuses.
pub async fn approve(api: &impl Api, wave: &str) -> Result<Approved, SalesError> {
    if !valid_wave(wave) {
        return Err(bad("not a wave id"));
    }
    api.post("/api/machine/sales/approve", json!({ "wave": wave }).to_string()).await.map_err(|e| run(&e))?;
    Ok(Approved { stdout: format!("{wave} approved; the Mac applies it on its next sync") })
}

/// The funding board kun holds (the same shape the Mac builds), sorted again here.
///
/// # Errors
/// When kun cannot be reached or the route is missing.
pub async fn funding(api: &impl Api) -> Result<super::funding::FundingState, SalesError> {
    api.get("/api/machine/sales/funding").await.map(|t| super::funding::parse_state(&t)).map_err(|e| run(&e))
}

/// One program's status through kun, which writes to Twenty with its own key.
///
/// # Errors
/// When the id, status or note is not acceptable, or kun refuses.
pub async fn funding_status(api: &impl Api, id: &str, status: &str, note: Option<&str>) -> Result<(), SalesError> {
    let note = super::funding::check_change(id, status, note)?;
    let mut body = json!({ "id": id, "status": status });
    if let Some(n) = note {
        body["note"] = json!(n);
    }
    api.post("/api/machine/sales/funding/status", body.to_string()).await.map(|_| ()).map_err(|e| run(&e))
}

// ---------------------------------------------------------------------------------------------
// The CRM board and the team's jobs: kun's one implementation, used by every machine (the owner's Mac too)
// ---------------------------------------------------------------------------------------------

/// An answer that is a refusal in kun's own words (`{"ok":false,"reason":…}`) is data, whatever status carried it;
/// anything else that failed is an error with a plain sentence.
pub(super) fn answer(r: Result<String, ApiError>) -> Result<String, SalesError> {
    match r {
        Ok(text) => Ok(text),
        Err(ApiError::Status { body, .. }) if refusal(&body) => Ok(body),
        Err(e) => Err(run(&e)),
    }
}

fn refusal(body: &str) -> bool {
    serde_json::from_str::<Value>(body).is_ok_and(|v| v.get("ok").and_then(Value::as_bool) == Some(false) && v.get("reason").is_some_and(Value::is_string))
}

#[cfg(test)]
#[path = "remote_test.rs"]
mod tests;
