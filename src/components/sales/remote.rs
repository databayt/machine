//! sales — the same screen on a computer with no hogwarts files (a teammate's Windows laptop). The Mac pushes its sales
//! state to kun (`scripts/machine/sales-sync.mjs`); this reads it from `GET /api/machine/sales/state`, and the few hands go
//! through kun routes that write to Twenty with a key only the kun Worker holds: `touch`, `paid`, `approve`, `names`,
//! `pipeline` and `company/<id>/phone`. Every call is the network feature's bearer client; nothing here is stored or logged.
//! A Mac that has `<hogwarts>/scripts/crm/.data` never comes here.

use std::path::Path;

use serde_json::{Value, json};

use super::{
    Approval, Approved, Company, Logged, MAX_TEXT, SalesError, SalesState, Wave, is_open_stage, parse_companies, parse_metrics, parse_previews, parse_today, parse_wave, text_of,
    valid_company_id, valid_wave, wa_url_text, bad, list, opt_text,
};
use crate::network::api::{Api, ApiError};

/// Names go to kun this many at a time (its limit per request).
const NAMES_PER_CALL: usize = 400;

/// Whether this computer has no sales files of its own: no `<hogwarts>/scripts/crm/.data`.
#[must_use]
pub fn is_remote(hogwarts: &Path) -> bool {
    !hogwarts.join("scripts/crm/.data").is_dir()
}

/// What an `ApiError` says to a person; kun's `{"error": code}` answers become plain sentences.
#[must_use]
pub fn api_message(e: &ApiError) -> String {
    let ApiError::Status { status, body } = e else { return e.to_string() };
    let code = serde_json::from_str::<Value>(body).ok().and_then(|v| v.get("error").and_then(Value::as_str).map(str::to_owned)).unwrap_or_default();
    match code.as_str() {
        "crm_not_configured" => "the CRM is not set up on kun yet (ask Abdout to add its key)".to_owned(),
        "crm_unreachable" => "kun could not reach the CRM".to_owned(),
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

fn run(e: &ApiError) -> SalesError {
    SalesError::Run(api_message(e))
}

/// The state kun holds: its four documents and the approvals still waiting for the Mac (shown as approved, by whom).
#[must_use]
pub fn parse_remote_state(text: &str) -> SalesState {
    let Some(v) = serde_json::from_str::<Value>(text).ok().filter(Value::is_object) else { return SalesState::default() };
    let doc = |k: &str| v.get(k).filter(|d| d.is_object()).map(Value::to_string);
    let mut wave: Option<Wave> = doc("wave").and_then(|t| parse_wave(&t));
    if let Some(w) = wave.as_mut() {
        let mut ids: Vec<String> = w.rows.iter().map(|r| r.variant_id.clone()).collect();
        ids.sort();
        ids.dedup();
        w.previews = doc("variants").map(|t| parse_previews(&t, &ids)).unwrap_or_default();
        if w.approved.is_none() {
            // The Mac has not applied it yet, but a person already said yes: show it as theirs.
            w.approved = list(&v, "pending").iter().find(|p| text_of(p, "wave") == w.wave && !text_of(p, "by").is_empty()).map(|p| Approval { by: text_of(p, "by"), at: text_of(p, "at") });
        }
    }
    SalesState {
        today: doc("today").map(|t| parse_today(&t)).unwrap_or_default(),
        wave,
        metrics: doc("metrics").map(|t| parse_metrics(&t)).unwrap_or_default(),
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

#[cfg(test)]
#[allow(clippy::assert_is_empty, clippy::unused_async_trait_impl)] // `is_empty` asserts read right; the `Api` mock implements async trait methods that never await
mod tests {
    use std::sync::Mutex;

    use super::*;

    const ID: &str = "123e4567-e89b-12d3-a456-426614174000";
    const OWNER: &str = "a6cb622b-3e50-43d6-b1d4-149360f20be4";

    /// A canned kun: answers by `METHOD path`, records every call with its body.
    struct Mock {
        answers: Vec<(String, Result<String, ApiError>)>,
        calls: Mutex<Vec<(String, String)>>,
    }

    impl Mock {
        fn new(answers: Vec<(&str, Result<&str, ApiError>)>) -> Self {
            Self { answers: answers.into_iter().map(|(k, v)| (k.to_owned(), v.map(str::to_owned))).collect(), calls: Mutex::new(Vec::new()) }
        }
        #[allow(clippy::needless_pass_by_value)]
        fn call(&self, key: String, body: String) -> Result<String, ApiError> {
            self.calls.lock().unwrap().push((key.clone(), body));
            match self.answers.iter().find(|(k, _)| *k == key) {
                Some((_, Ok(t))) => Ok(t.clone()),
                Some((_, Err(ApiError::Status { status, body }))) => Err(ApiError::Status { status: *status, body: body.clone() }),
                Some((_, Err(e))) => Err(ApiError::Transport(e.to_string())),
                None => Err(ApiError::Status { status: 404, body: "{}".to_owned() }),
            }
        }
        fn calls(&self) -> Vec<(String, String)> {
            self.calls.lock().unwrap().clone()
        }
    }

    impl Api for Mock {
        async fn get(&self, path: &str) -> Result<String, ApiError> {
            self.call(format!("GET {path}"), String::new())
        }
        async fn post(&self, path: &str, body: String) -> Result<String, ApiError> {
            self.call(format!("POST {path}"), body)
        }
    }

    fn status(code: u16, error: &str) -> ApiError {
        ApiError::Status { status: code, body: format!(r#"{{"error":"{error}"}}"#) }
    }

    fn block_on<F: std::future::Future>(f: F) -> F::Output {
        tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(f)
    }

    #[test]
    fn remote_only_without_the_data_folder() {
        let dir = tempfile::tempdir().unwrap();
        assert!(is_remote(dir.path()));
        std::fs::create_dir_all(dir.path().join("scripts/crm/.data")).unwrap();
        assert!(!is_remote(dir.path()));
    }

    #[test]
    fn crm_not_configured_is_a_plain_message() {
        assert_eq!(api_message(&status(503, "crm_not_configured")), "the CRM is not set up on kun yet (ask Abdout to add its key)");
        assert_eq!(api_message(&status(403, "forbidden")), "your account does not have the sales department");
        assert_eq!(api_message(&ApiError::Status { status: 500, body: "<html>".to_owned() }), "kun answered 500");
        assert_eq!(api_message(&ApiError::NoToken), ApiError::NoToken.to_string());
    }

    #[test]
    fn state_is_read_and_a_waiting_approval_shows_as_approved() {
        let text = format!(
            r#"{{"pushedAt":"t","pushedBy":"abdout","today":{{"asOf":"d","rows":[{{"kind":"reply","companyId":"{ID}","stage":"WARM","why_en":"asked","why_ar":"","priority":9}}]}},
            "wave":{{"wave":"w2","lane":"whatsapp","rows":[{{"companyId":"{ID}","lane":"whatsapp","segment":"s","variantId":"v1"}}]}},
            "metrics":{{"asOf":"m","stages":[{{"id":"WARM","count":4}}]}},
            "variants":{{"variants":[{{"id":"v1","lane":"whatsapp","lang":"ar","body":["a","b"]}},{{"id":"v9","body":"x"}}]}},
            "pending":[{{"wave":"w2","by":"ali-aseil","at":"2026-12-03T10:00:00Z"}}]}}"#
        );
        let s = parse_remote_state(&text);
        assert_eq!(s.today.rows.len(), 1);
        assert_eq!(s.metrics.stages.len(), 1);
        let w = s.wave.unwrap();
        assert_eq!(w.previews.len(), 1, "only the variants the rows use");
        assert_eq!(w.previews[0].body, "a\nb");
        assert_eq!(w.approved, Some(Approval { by: "ali-aseil".to_owned(), at: "2026-12-03T10:00:00Z".to_owned() }));
        // Nulls (a file the Mac does not have) are empty, never a panic.
        let none = parse_remote_state(r#"{"today":null,"wave":null,"metrics":null,"variants":null}"#);
        assert!(none.today.rows.is_empty() && none.wave.is_none());
        assert_eq!(parse_remote_state("nope"), SalesState::default());
    }

    #[test]
    fn state_failure_names_the_reason() {
        let api = Mock::new(vec![("GET /api/machine/sales/state", Err(status(404, "no_state")))]);
        let e = block_on(state(&api)).unwrap_err();
        assert_eq!(e.to_string(), "the Mac has not shared the sales state yet");
    }

    #[test]
    fn names_and_pipeline_read_through_kun() {
        let body = format!(r#"{{"companies":[{{"id":"{ID}","name":"School","stage":"warm","ownerId":"{OWNER}","owner":"Aseel"}},{{"id":"bad","name":"x"}}]}}"#);
        let api = Mock::new(vec![("POST /api/machine/sales/names", Ok(&body)), ("GET /api/machine/sales/pipeline", Ok(&body))]);
        let got = block_on(names(&api, &[ID.to_owned(), "bad".to_owned()])).unwrap();
        assert_eq!(got, vec![Company { id: ID.to_owned(), name: "School".to_owned(), stage: "WARM".to_owned(), owner_id: OWNER.to_owned(), owner: "Aseel".to_owned() }]);
        let sent = &api.calls()[0].1;
        assert!(sent.contains(ID) && !sent.contains("bad"), "invalid ids are never sent");
        assert_eq!(block_on(pipeline(&api)).unwrap().len(), 1);
    }

    #[test]
    fn phone_comes_from_one_kun_call_and_opens_a_bare_chat() {
        let api = Mock::new(vec![(&format!("GET /api/machine/sales/company/{ID}/phone"), Ok(r#"{"digits":"249912345678"}"#))]);
        let d = block_on(phone(&api, ID)).unwrap();
        assert_eq!(whatsapp_url(&d).unwrap(), "https://wa.me/249912345678");
        assert!(whatsapp_url("").is_err());
        assert!(block_on(phone(&api, "../x")).is_err());
    }

    #[test]
    fn touch_and_paid_use_their_own_routes() {
        let api = Mock::new(vec![
            ("POST /api/machine/sales/touch", Ok(r#"{"ok":true,"event":"note","stage":null}"#)),
            ("POST /api/machine/sales/paid", Ok(r#"{"ok":true,"event":"paid","stage":"PAID"}"#)),
        ]);
        let n = block_on(log(&api, ID, "note", Some("  called  "), None)).unwrap();
        assert_eq!((n.event.as_str(), n.stage), ("note", None));
        let p = block_on(log(&api, ID, "paid", Some("ignored"), None)).unwrap();
        assert_eq!(p.stage.as_deref(), Some("PAID"));
        let calls = api.calls();
        assert_eq!(calls[0].0, "POST /api/machine/sales/touch");
        assert_eq!(serde_json::from_str::<Value>(&calls[0].1).unwrap(), json!({"companyId": ID, "kind": "note", "note": "called"}));
        assert_eq!(calls[1].0, "POST /api/machine/sales/paid");
        assert_eq!(serde_json::from_str::<Value>(&calls[1].1).unwrap(), json!({"companyId": ID}));
    }

    #[test]
    fn touch_is_checked_before_anything_is_sent() {
        let api = Mock::new(vec![]);
        assert!(block_on(log(&api, "x", "sent", None, None)).is_err());
        assert!(block_on(log(&api, ID, "wave", None, None)).is_err());
        assert!(block_on(log(&api, ID, "note", Some(&"x".repeat(501)), None)).is_err());
        assert!(block_on(log(&api, ID, "sent", None, Some(100))).is_err());
        assert!(api.calls().is_empty());
    }

    #[test]
    fn a_crm_that_is_not_set_up_reads_plainly_on_a_touch() {
        let api = Mock::new(vec![("POST /api/machine/sales/touch", Err(status(503, "crm_not_configured")))]);
        let e = block_on(log(&api, ID, "replied", None, None)).unwrap_err();
        assert!(matches!(e, SalesError::Run(m) if m.starts_with("the CRM is not set up")));
    }

    #[test]
    fn approve_records_the_wave_on_kun() {
        let api = Mock::new(vec![("POST /api/machine/sales/approve", Ok(r#"{"ok":true}"#))]);
        assert!(block_on(approve(&api, "w2")).unwrap().stdout.starts_with("w2 approved"));
        assert_eq!(api.calls()[0].1, r#"{"wave":"w2"}"#);
        assert!(block_on(approve(&api, "../x")).is_err());
    }

    #[test]
    fn funding_is_read_sorted_and_a_status_goes_to_its_route() {
        let a = "123e4567-e89b-12d3-a456-426614174001";
        let b = "123e4567-e89b-12d3-a456-426614174002";
        let body = format!(r#"{{"asOf":"t","wave":{{"id":"f1","approved":null,"programIds":["{b}"]}},"programs":[{{"id":"{a}","name":"a","type":"GRANT","status":"ELIGIBLE","inWave":false,"deadline":null}},{{"id":"{b}","name":"b","type":"VC","status":"ELIGIBLE","inWave":true,"deadline":null}}]}}"#);
        let api = Mock::new(vec![("GET /api/machine/sales/funding", Ok(&body)), ("POST /api/machine/sales/funding/status", Ok(r#"{"ok":true}"#))]);
        let s = block_on(funding(&api)).unwrap();
        assert_eq!(s.programs[0].id, b, "wave programs first");
        assert_eq!(s.wave.unwrap().program_ids, vec![b.to_owned()]);
        block_on(funding_status(&api, a, "SUBMITTED", Some(" sent "))).unwrap();
        let sent = api.calls().pop().unwrap();
        assert_eq!(sent.0, "POST /api/machine/sales/funding/status");
        assert_eq!(serde_json::from_str::<Value>(&sent.1).unwrap(), json!({"id": a, "status": "SUBMITTED", "note": "sent"}));
    }

    #[test]
    fn a_funding_status_is_checked_before_anything_is_sent() {
        let api = Mock::new(vec![]);
        let a = "123e4567-e89b-12d3-a456-426614174001";
        assert!(block_on(funding_status(&api, a, "ELIGIBLE", None)).is_err());
        assert!(block_on(funding_status(&api, "x", "SUBMITTED", None)).is_err());
        assert!(api.calls().is_empty());
        let down = Mock::new(vec![("GET /api/machine/sales/funding", Err(status(403, "forbidden")))]);
        assert_eq!(block_on(funding(&down)).unwrap_err().to_string(), "your account does not have the sales department");
    }
}
