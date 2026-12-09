use serde_json::{Value, json};

use super::{
    SalesError,
    crm::{self, Change, CrmAdded, CrmChanged, CrmList, TeamJobs},
    parse::{bad, text_of},
    remote::{answer, run},
};
use crate::network::api::Api;

/// One board: the sub's stages and records, or with `q` a search of the name over every stage.
///
/// # Errors
/// When the repo, sub or search is not acceptable, or kun refuses.
pub async fn crm_list(api: &impl Api, repo: &str, sub: &str, q: Option<&str>) -> Result<CrmList, SalesError> {
    crm::check_scope(repo, sub)?;
    let q = crm::clean_query(q)?;
    let mut path = format!("/api/machine/sales/crm?repo={repo}&sub={sub}");
    if !q.is_empty() {
        path.push_str("&q=");
        path.push_str(&super::pct_encode(&q));
    }
    api.get(&path).await.map(|t| crm::parse_list(&t)).map_err(|e| run(&e))
}

/// Adds a record. The same phone (`duplicate`) or a similar name (`similar`) comes back as data with its matches and nothing is
/// created; `confirm` passes a similar name only.
///
/// # Errors
/// When the repo, sub, name, phone or city is not acceptable, or kun refuses.
pub async fn crm_add(api: &impl Api, repo: &str, sub: &str, name: &str, phone: Option<&str>, city: Option<&str>, confirm: bool) -> Result<CrmAdded, SalesError> {
    crm::check_scope(repo, sub)?;
    let name = crm::clean_name(name)?;
    let phone = crm::clean_phone(phone)?;
    let city = crm::clean_city(city)?;
    let mut body = json!({ "repo": repo, "sub": sub, "name": name });
    if let Some(p) = phone {
        body["phone"] = json!(p);
    }
    if let Some(c) = city {
        body["city"] = json!(c);
    }
    if confirm {
        body["confirm"] = json!(true);
    }
    answer(api.post("/api/machine/sales/crm/add", body.to_string()).await).map(|t| crm::parse_added(&t))
}

/// Changes one thing on a record (its stage, owner or phone). A guarded stage answers `confirm` with its why until it is
/// sent again with `confirm`; a paid move on hogwarts answers `use_paid`. Both are data.
///
/// # Errors
/// When the repo, sub, id or change is not acceptable, or kun refuses.
pub async fn crm_update(api: &impl Api, repo: &str, sub: &str, id: &str, change: &Change, confirm: bool) -> Result<CrmChanged, SalesError> {
    crm::check_scope(repo, sub)?;
    crm::check_id(id)?;
    let mut body = json!({ "repo": repo, "sub": sub, "id": id });
    body[change.field()] = json!(change.value());
    if confirm {
        body["confirm"] = json!(true);
    }
    answer(api.post("/api/machine/sales/crm/update", body.to_string()).await).map(|t| crm::parse_changed(&t))
}

/// Leaves a note on a record (kun adds the person's login).
///
/// # Errors
/// When the repo, sub, id or note is not acceptable, or kun refuses.
pub async fn crm_note(api: &impl Api, repo: &str, sub: &str, id: &str, note: &str) -> Result<(), SalesError> {
    crm::check_scope(repo, sub)?;
    crm::check_id(id)?;
    let note = crm::clean_note(note)?;
    api.post("/api/machine/sales/crm/note", json!({ "repo": repo, "sub": sub, "id": id, "note": note }).to_string()).await.map(|_| ()).map_err(|e| run(&e))
}

/// The digits of one record's phone, for the one click of the `WhatsApp` button.
///
/// # Errors
/// When the repo, sub or id is not acceptable, or kun refuses.
pub async fn crm_phone(api: &impl Api, repo: &str, sub: &str, id: &str) -> Result<String, SalesError> {
    crm::check_scope(repo, sub)?;
    crm::check_id(id)?;
    let text = api.get(&format!("/api/machine/sales/crm/phone?repo={repo}&sub={sub}&id={id}")).await.map_err(|e| run(&e))?;
    Ok(serde_json::from_str::<Value>(&text).ok().map(|v| text_of(&v, "digits")).unwrap_or_default())
}

/// The team's jobs as the Mac last pushed them, and the requests still waiting for it.
///
/// # Errors
/// When kun cannot be reached or refuses.
pub async fn team_jobs(api: &impl Api) -> Result<TeamJobs, SalesError> {
    api.get("/api/machine/sales/jobs").await.map(|t| crm::parse_team_jobs(&t)).map_err(|e| run(&e))
}

/// Asks the Mac to run, pause or resume a job; a job that wants a yes answers `confirm` with its why. Data, not an error.
///
/// # Errors
/// When the key or verb is not acceptable, or kun refuses.
pub async fn team_job_ask(api: &impl Api, key: &str, verb: &str, confirm: bool) -> Result<CrmChanged, SalesError> {
    if !crm::valid_job_key(key) {
        return Err(bad("not a job"));
    }
    if !crm::VERBS.contains(&verb) {
        return Err(bad("not something a job can do"));
    }
    let mut body = json!({ "key": key, "verb": verb });
    if confirm {
        body["confirm"] = json!(true);
    }
    answer(api.post("/api/machine/sales/jobs", body.to_string()).await).map(|t| crm::parse_changed(&t))
}

/// The three views of the Mkan tabs, each one read-only feed of kun's `/api/machine/sales/mkan/<view>`.
const MKAN_VIEWS: [&str; 3] = ["funnel", "viewings", "brokers"];

/// One Mkan feed (already masked by mkan: phones are three digits, brokers a first name). An answer that is not JSON is an error;
/// the screen reads the fields it knows and ignores the rest.
///
/// # Errors
/// When the view is not one of the three, or kun cannot be reached, refuses or answers something that is not JSON.
pub async fn mkan_feed(api: &impl Api, view: &str) -> Result<Value, SalesError> {
    if !MKAN_VIEWS.contains(&view) {
        return Err(bad("not a Mkan view"));
    }
    let text = api.get(&format!("/api/machine/sales/mkan/{view}")).await.map_err(|e| run(&e))?;
    serde_json::from_str::<Value>(&text).map_err(|_| bad("kun's answer was not readable"))
}
