#![allow(clippy::assert_is_empty, clippy::unused_async_trait_impl)] // `is_empty` asserts read right; the `Api` mock implements async trait methods that never await

use std::sync::Mutex;

use serde_json::{Value, json};

use super::*;
use crate::{
    network::api::{Api, ApiError},
    sales::crm::Change,
};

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
    // Windows never holds the engine's data: a folder the outreach run made does not change that.
    assert_eq!(is_remote(dir.path()), cfg!(windows));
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
    let w = s.waves[0].clone();
    assert_eq!(w.previews.len(), 1, "only the variants the rows use");
    assert_eq!(w.previews[0].body, "a\nb");
    assert_eq!(w.approved, Some(Approval { by: "ali-aseil".to_owned(), at: "2026-12-03T10:00:00Z".to_owned() }));
    // Nulls (a file the Mac does not have) are empty, never a panic.
    let none = parse_remote_state(r#"{"today":null,"wave":null,"metrics":null,"variants":null}"#);
    assert!(none.today.rows.is_empty() && none.waves.is_empty());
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

// --- the CRM board and the team's jobs ---

const PATH: &str = "/api/machine/sales/crm";

#[test]
fn a_board_is_asked_by_repo_sub_and_an_encoded_search() {
    let body = format!(r#"{{"canAdd":true,"canOwn":true,"stages":[{{"id":"PROSPECT","inSub":true,"why":null}}],"members":[],"records":[{{"id":"{ID}","name":"School","stage":"PROSPECT","ownerId":"","owner":"","line":""}}],"more":false}}"#);
    let api = Mock::new(vec![(&format!("GET {PATH}?repo=hogwarts&sub=leads"), Ok(&body)), (&format!("GET {PATH}?repo=kun&sub=deals&q=%D9%86%D9%88%D8%B1"), Ok(&body))]);
    let l = block_on(crm_list(&api, "hogwarts", "leads", None)).unwrap();
    assert!(l.can_add && l.records.len() == 1);
    block_on(crm_list(&api, "kun", "deals", Some(" نور "))).unwrap();
    assert_eq!(api.calls().len(), 2);
}

#[test]
fn a_board_is_checked_before_anything_is_sent() {
    let api = Mock::new(vec![]);
    assert!(block_on(crm_list(&api, "souq", "leads", None)).is_err());
    assert!(block_on(crm_list(&api, "mkan", "../x", None)).is_err());
    assert!(block_on(crm_list(&api, "mkan", "leads", Some(&"x".repeat(81)))).is_err());
    assert!(api.calls().is_empty());
    let down = Mock::new(vec![(&format!("GET {PATH}?repo=mkan&sub=leads"), Err(status(403, "forbidden")))]);
    assert_eq!(block_on(crm_list(&down, "mkan", "leads", None)).unwrap_err().to_string(), "your account does not have the sales department");
}

#[test]
fn an_add_sends_what_was_typed_and_a_duplicate_is_data() {
    let api = Mock::new(vec![(&format!("POST {PATH}/add"), Ok(&format!(r#"{{"ok":false,"reason":"duplicate","matches":[{{"id":"{ID}","name":"School","stage":"WARM"}}]}}"#)))]);
    let r = block_on(crm_add(&api, "hogwarts", "leads", "  School ", Some("+249 91 234 5678"), Some(" Wad Madani "), false)).unwrap();
    assert!(!r.ok && r.reason.as_deref() == Some("duplicate") && r.matches.len() == 1);
    let sent = serde_json::from_str::<Value>(&api.calls()[0].1).unwrap();
    assert_eq!(sent, json!({"repo": "hogwarts", "sub": "leads", "name": "School", "phone": "+249912345678", "city": "Wad Madani"}));
    // Blank optional fields are not sent at all.
    let again = Mock::new(vec![(&format!("POST {PATH}/add"), Ok(&format!(r#"{{"ok":true,"id":"{ID}"}}"#)))]);
    assert_eq!(block_on(crm_add(&again, "kun", "leads", "Co", Some(" "), None, false)).unwrap().id.as_deref(), Some(ID));
    assert_eq!(serde_json::from_str::<Value>(&again.calls()[0].1).unwrap(), json!({"repo": "kun", "sub": "leads", "name": "Co"}));
    assert!(block_on(crm_add(&again, "kun", "leads", "Co", None, None, true)).unwrap().ok);
    assert_eq!(serde_json::from_str::<Value>(&again.calls()[1].1).unwrap()["confirm"], json!(true));
}

#[test]
fn an_add_is_checked_and_a_refusal_with_a_status_is_still_data() {
    let api = Mock::new(vec![]);
    assert!(block_on(crm_add(&api, "hogwarts", "leads", " ", None, None, false)).is_err());
    assert!(block_on(crm_add(&api, "hogwarts", "leads", "A", Some("0912345678"), None, false)).is_err());
    assert!(api.calls().is_empty());
    let conflict = Mock::new(vec![(&format!("POST {PATH}/add"), Err(ApiError::Status { status: 409, body: r#"{"ok":false,"reason":"duplicate","matches":[]}"#.to_owned() }))]);
    assert_eq!(block_on(crm_add(&conflict, "kun", "leads", "A", None, None, false)).unwrap().reason.as_deref(), Some("duplicate"));
    let broken = Mock::new(vec![(&format!("POST {PATH}/add"), Err(status(503, "crm_not_configured")))]);
    assert!(block_on(crm_add(&broken, "kun", "leads", "A", None, None, false)).unwrap_err().to_string().starts_with("the CRM is not set up"));
}

#[test]
fn an_update_carries_one_change_and_a_confirm_only_when_given() {
    let api = Mock::new(vec![(&format!("POST {PATH}/update"), Ok(r#"{"ok":false,"reason":"confirm","why":{"en":"Starts outreach","ar":"يبدأ"}}"#))]);
    let stage = Change::of(Some("SHORTLISTED"), None, None).unwrap();
    let r = block_on(crm_update(&api, "hogwarts", "leads", ID, &stage, false)).unwrap();
    assert!(!r.ok && r.reason.as_deref() == Some("confirm") && r.why.is_some());
    block_on(crm_update(&api, "hogwarts", "leads", ID, &stage, true)).unwrap();
    let calls = api.calls();
    assert_eq!(serde_json::from_str::<Value>(&calls[0].1).unwrap(), json!({"repo": "hogwarts", "sub": "leads", "id": ID, "stage": "SHORTLISTED"}));
    assert_eq!(serde_json::from_str::<Value>(&calls[1].1).unwrap(), json!({"repo": "hogwarts", "sub": "leads", "id": ID, "stage": "SHORTLISTED", "confirm": true}));
    let owner = Change::of(None, Some(OWNER), None).unwrap();
    block_on(crm_update(&api, "mkan", "deals", ID, &owner, false)).unwrap();
    assert_eq!(serde_json::from_str::<Value>(&api.calls()[2].1).unwrap()["ownerId"], OWNER);
    assert!(block_on(crm_update(&api, "mkan", "deals", "x", &owner, false)).is_err());
    assert_eq!(api.calls().len(), 3);
}

#[test]
fn a_paid_move_says_use_paid_as_data() {
    let api = Mock::new(vec![(&format!("POST {PATH}/update"), Ok(r#"{"ok":false,"reason":"use_paid"}"#))]);
    let paid = Change::of(Some("PAID"), None, None).unwrap();
    assert_eq!(block_on(crm_update(&api, "hogwarts", "payments", ID, &paid, false)).unwrap().reason.as_deref(), Some("use_paid"));
}

#[test]
fn a_note_and_a_phone_go_through_their_routes() {
    let api = Mock::new(vec![(&format!("POST {PATH}/note"), Ok(r#"{"ok":true}"#)), (&format!("GET {PATH}/phone?repo=kun&sub=leads&id={ID}"), Ok(r#"{"digits":"249912345678"}"#))]);
    block_on(crm_note(&api, "kun", "leads", ID, "  called  ")).unwrap();
    assert_eq!(serde_json::from_str::<Value>(&api.calls()[0].1).unwrap(), json!({"repo": "kun", "sub": "leads", "id": ID, "note": "called"}));
    assert!(block_on(crm_note(&api, "kun", "leads", ID, " ")).is_err());
    assert!(block_on(crm_note(&api, "kun", "leads", ID, &"x".repeat(501))).is_err());
    let d = block_on(crm_phone(&api, "kun", "leads", ID)).unwrap();
    assert_eq!(whatsapp_url(&d).unwrap(), "https://wa.me/249912345678");
    assert!(block_on(crm_phone(&api, "kun", "leads", "../x")).is_err());
    assert_eq!(api.calls().len(), 2);
}

#[test]
fn the_teams_jobs_are_read_and_asked_by_key_and_verb() {
    let api = Mock::new(vec![
        ("GET /api/machine/sales/jobs", Ok(r#"{"jobs":[{"key":"sales-sync","state":"ok","paused":false,"lastOk":null,"next":null,"actions":["run"]}],"pushedAt":null,"pending":[{"id":"r","key":"sales-sync","verb":"run","by":"ali","at":"t"}]}"#)),
        ("POST /api/machine/sales/jobs", Ok(r#"{"ok":false,"reason":"confirm","why":{"en":"Files a public issue","ar":"x"}}"#)),
    ]);
    let t = block_on(team_jobs(&api)).unwrap();
    assert_eq!((t.jobs.len(), t.pending.len()), (1, 1));
    let r = block_on(team_job_ask(&api, "hermes:mkan-demand-match", "run", false)).unwrap();
    assert_eq!(r.reason.as_deref(), Some("confirm"));
    block_on(team_job_ask(&api, "hermes:mkan-demand-match", "run", true)).unwrap();
    let calls = api.calls();
    assert_eq!(serde_json::from_str::<Value>(&calls[1].1).unwrap(), json!({"key": "hermes:mkan-demand-match", "verb": "run"}));
    assert_eq!(serde_json::from_str::<Value>(&calls[2].1).unwrap(), json!({"key": "hermes:mkan-demand-match", "verb": "run", "confirm": true}));
    assert!(block_on(team_job_ask(&api, "a b", "run", false)).is_err());
    assert!(block_on(team_job_ask(&api, "sales-sync", "delete", false)).is_err());
    assert_eq!(api.calls().len(), 3);
}

#[test]
fn a_mkan_feed_is_asked_by_view_and_an_unknown_view_is_not_sent() {
    let api = Mock::new(vec![("GET /api/machine/sales/mkan/brokers", Ok(r#"{"rows":[{"home":"H","broker":"Eric","askedAt":"2026-12-09T00:00:00Z","hours":30}]}"#))]);
    let v = block_on(mkan_feed(&api, "brokers")).unwrap();
    assert_eq!(v["rows"][0]["broker"], "Eric");
    assert!(block_on(mkan_feed(&api, "../crm")).is_err());
    assert_eq!(api.calls().len(), 1);
    let down = Mock::new(vec![("GET /api/machine/sales/mkan/funnel", Err(status(503, "mkan_not_configured")))]);
    assert!(block_on(mkan_feed(&down, "funnel")).unwrap_err().to_string().contains("not connected to Mkan"));
    let junk = Mock::new(vec![("GET /api/machine/sales/mkan/viewings", Ok("<html>"))]);
    assert!(block_on(mkan_feed(&junk, "viewings")).is_err());
}
