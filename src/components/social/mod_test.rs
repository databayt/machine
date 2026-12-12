#![allow(clippy::assert_is_empty, clippy::unused_async_trait_impl)] // the `Api` fake implements async trait methods that never await
use std::sync::Mutex;

use serde_json::json;

use super::*;
use crate::network::api::{Api, ApiError};

/// A canned kun: answers by `METHOD path`, records every call with its body.
struct Fake {
    answers: Vec<(String, Result<String, ApiError>)>,
    calls: Mutex<Vec<(String, String)>>,
}

impl Fake {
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

impl Api for Fake {
    async fn get(&self, path: &str) -> Result<String, ApiError> {
        self.call(format!("GET {path}"), String::new())
    }
    async fn post(&self, path: &str, body: String) -> Result<String, ApiError> {
        self.call(format!("POST {path}"), body)
    }
}

fn status(code: u16, body: &str) -> ApiError {
    ApiError::Status { status: code, body: body.to_owned() }
}

fn block_on<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(f)
}

fn post_body() -> Value {
    json!({ "product": "balqalam", "text": "hello", "channels": ["facebook"], "mediaUrls": ["https://cdn.example/a.png"] })
}

#[test]
fn api_message_turns_codes_into_sentences() {
    assert_eq!(remote::api_message(&status(403, r#"{"error":"forbidden"}"#)), "your account does not have the marketing department");
    assert_eq!(remote::api_message(&status(401, r#"{"error":"unauthorized"}"#)), "kun did not accept this computer's token");
    assert_eq!(remote::api_message(&status(429, r#"{"error":"rate_limited"}"#)), "too many requests, try again in a minute");
    assert_eq!(remote::api_message(&status(500, "<html>")), "kun answered 500");
    assert_eq!(remote::api_message(&ApiError::NoToken), ApiError::NoToken.to_string());
}

#[test]
fn a_400_shows_kuns_own_error_text() {
    let e = status(400, r#"{"ok":false,"error":"Post content cannot be empty."}"#);
    assert_eq!(remote::api_message(&e), "Post content cannot be empty.");
    let long = status(400, &json!({ "ok": false, "error": "x".repeat(900) }).to_string());
    assert_eq!(remote::api_message(&long).chars().count(), 300);
}

#[test]
fn names_ids_and_slots_are_plain() {
    assert!(valid_name("balqalam") && valid_name("how-to.v2") && !valid_name("") && !valid_name("a b") && !valid_name("../x") && !valid_name(&"a".repeat(61)));
    assert!(valid_id("cm0abc_9-Z") && !valid_id("a/b") && !valid_id("") && !valid_id("a?b"));
    assert!(valid_slot("balqalam#012") && !valid_slot("balqalam#12") && !valid_slot("#012") && !valid_slot("Bal#012") && !valid_slot("a#0a1"));
}

#[test]
fn a_draft_request_is_checked_before_it_leaves() {
    let ok = json!({ "product": "balqalam", "brief": "a post about reports", "slot": "balqalam#003", "feature": "reports", "mediaUrls": ["https://c/a.png"] });
    assert!(check_draft(&ok).is_ok());
    for (what, body) in [
        ("not an object", json!([])),
        ("no product", json!({ "brief": "enough" })),
        ("short brief", json!({ "product": "p", "brief": "ab" })),
        ("long brief", json!({ "product": "p", "brief": "x".repeat(2001) })),
        ("bad slot", json!({ "product": "p", "brief": "enough", "slot": "x" })),
        ("bad feature", json!({ "product": "p", "brief": "enough", "feature": "a b" })),
        ("not a link", json!({ "product": "p", "brief": "enough", "mediaUrls": ["javascript:alert(1)"] })),
        ("11 media", json!({ "product": "p", "brief": "enough", "mediaUrls": vec!["https://c/a.png"; 11] })),
    ] {
        assert!(check_draft(&body).is_err(), "{what}");
    }
}

#[test]
fn a_refinement_needs_an_id_and_an_instruction() {
    assert!(check_refine(&json!({ "parentId": "cm0abc", "instruction": "sharper hook" })).is_ok());
    assert!(check_refine(&json!({ "parentId": "../x", "instruction": "sharper hook" })).is_err());
    assert!(check_refine(&json!({ "parentId": "cm0abc", "instruction": "ab" })).is_err());
    assert!(check_refine(&json!({ "parentId": "cm0abc", "instruction": "x".repeat(1001) })).is_err());
}

#[test]
fn a_post_is_checked_before_it_leaves() {
    assert!(check_post(&post_body(), false).is_ok());
    assert!(check_post(&post_body(), true).is_err(), "a schedule needs its time");
    let mut timed = post_body();
    timed["scheduledFor"] = json!("2026-12-08T09:00:00.000Z");
    assert!(check_post(&timed, true).is_ok());
    for (what, key, value) in [
        ("empty text", "text", json!("   ")),
        ("long text", "text", json!("x".repeat(4001))),
        ("no channels", "channels", json!([])),
        ("a bad channel", "channels", json!(["face book"])),
        ("11 media", "mediaUrls", json!(vec!["https://c/a.png"; 11])),
    ] {
        let mut b = post_body();
        b[key] = value;
        assert!(check_post(&b, false).is_err(), "{what}");
    }
}

#[test]
fn reads_use_get_and_filters_are_checked() {
    let api = Fake::new(vec![
        ("GET /api/machine/social/config", Ok(r#"{"ok":true,"products":[],"channels":[]}"#)),
        ("GET /api/machine/social/calendar?brand=balqalam", Ok(r#"{"ok":true,"slots":[]}"#)),
        ("GET /api/machine/social/media?brand=balqalam&feature=reports", Ok(r#"{"ok":true,"media":[]}"#)),
        ("GET /api/machine/social/draft?id=cm0abc", Ok(r#"{"ok":true,"status":"pending"}"#)),
        ("GET /api/machine/social/queue", Ok(r#"{"ok":true,"variants":[]}"#)),
        ("GET /api/machine/social/queue?all=1", Ok(r#"{"ok":true,"variants":[]}"#)),
    ]);
    assert_eq!(block_on(remote::config(&api)).unwrap()["products"], json!([]));
    assert!(block_on(remote::calendar(&api, Some("balqalam"))).is_ok());
    assert!(block_on(remote::media(&api, Some("balqalam"), Some("reports"))).is_ok());
    assert_eq!(block_on(remote::draft_read(&api, "cm0abc")).unwrap()["status"], "pending");
    assert!(block_on(remote::queue(&api, false)).is_ok());
    assert!(block_on(remote::queue(&api, true)).is_ok());
    let sent = api.calls().len();
    assert!(block_on(remote::calendar(&api, Some("a&b=c"))).is_err());
    assert!(block_on(remote::draft_read(&api, "a/../b")).is_err());
    assert_eq!(api.calls().len(), sent, "nothing is sent for a bad filter or id");
    // No filter at all: no query string.
    let bare = Fake::new(vec![("GET /api/machine/social/calendar", Ok(r#"{"ok":true,"slots":[]}"#))]);
    assert!(block_on(remote::calendar(&bare, None)).is_ok());
    assert!(block_on(remote::calendar(&bare, Some(""))).is_ok());
}

#[test]
fn writes_are_posts_with_the_body_as_given() {
    let api = Fake::new(vec![
        ("POST /api/machine/social/draft", Ok(r#"{"ok":true,"id":"cm0abc"}"#)),
        ("POST /api/machine/social/draft/refine", Ok(r#"{"ok":true,"id":"cm0abd"}"#)),
        ("POST /api/machine/social/schedule", Ok(r#"{"ok":true,"count":1,"at":"2026-12-08T09:00:00.000Z"}"#)),
        ("POST /api/machine/social/review", Ok(r#"{"ok":true,"via":"hermes:slack","links":[{"channel":"facebook","url":"https://k/a"}],"delivered":true}"#)),
    ]);
    let ask = json!({ "product": "balqalam", "brief": "about reports" });
    assert_eq!(block_on(remote::draft_request(&api, &ask)).unwrap()["id"], "cm0abc");
    assert_eq!(block_on(remote::draft_refine(&api, &json!({ "parentId": "cm0abc", "instruction": "shorter" }))).unwrap()["id"], "cm0abd");
    let mut timed = post_body();
    timed["scheduledFor"] = json!("2026-12-08T09:00:00.000Z");
    assert_eq!(block_on(remote::schedule(&api, &timed)).unwrap()["count"], 1);
    assert_eq!(block_on(remote::review(&api, &post_body())).unwrap()["links"][0]["channel"], "facebook");
    let calls = api.calls();
    assert_eq!(serde_json::from_str::<Value>(&calls[0].1).unwrap(), ask);
    assert_eq!(serde_json::from_str::<Value>(&calls[2].1).unwrap(), timed);
}

#[test]
fn a_bad_write_is_refused_before_anything_is_sent() {
    let api = Fake::new(vec![]);
    assert!(block_on(remote::draft_request(&api, &json!({ "product": "p", "brief": "x" }))).is_err());
    assert!(block_on(remote::publish(&api, &json!({ "product": "p", "text": "", "channels": ["facebook"] }))).is_err());
    assert!(block_on(remote::schedule(&api, &post_body())).is_err());
    assert!(api.calls().is_empty());
}

#[test]
fn kuns_input_error_reads_as_its_text() {
    let api = Fake::new(vec![("POST /api/machine/social/schedule", Err(status(400, r#"{"ok":false,"error":"Pick a time in the future."}"#)))]);
    let mut timed = post_body();
    timed["scheduledFor"] = json!("2020-01-01T00:00:00.000Z");
    assert_eq!(block_on(remote::schedule(&api, &timed)).unwrap_err().to_string(), "Pick a time in the future.");
    let denied = Fake::new(vec![("GET /api/machine/social/measure", Err(status(403, r#"{"error":"forbidden"}"#)))]);
    assert_eq!(block_on(remote::measure(&denied)).unwrap_err().to_string(), "your account does not have the marketing department");
    // An ok:false on a 200 is the same sentence.
    let odd = Fake::new(vec![("GET /api/machine/social/drafts", Ok(r#"{"ok":false,"error":"Forbidden: contributors only."}"#))]);
    assert_eq!(block_on(remote::drafts(&odd)).unwrap_err().to_string(), "Forbidden: contributors only.");
    let junk = Fake::new(vec![("GET /api/machine/social/drafts", Ok("<html>"))]);
    assert!(block_on(remote::drafts(&junk)).is_err());
}

#[test]
fn a_partial_publish_keeps_each_channels_outcome() {
    let body = r#"{"ok":false,"results":[{"channel":"facebook","ok":true,"externalId":"1_2"},{"channel":"instagram","ok":false,"error":"token expired"}]}"#;
    for answer in [Ok(body), Err(status(400, body))] {
        let api = Fake::new(vec![("POST /api/machine/social/publish", answer)]);
        let v = block_on(remote::publish(&api, &post_body())).unwrap();
        assert_eq!(v["results"].as_array().unwrap().len(), 2);
        assert_eq!(v["results"][1]["error"], "token expired");
    }
    let plain = Fake::new(vec![("POST /api/machine/social/publish", Err(status(400, r#"{"ok":false,"error":"A selected channel is not wired yet."}"#)))]);
    assert_eq!(block_on(remote::publish(&plain, &post_body())).unwrap_err().to_string(), "A selected channel is not wired yet.");
    let sent = Fake::new(vec![("POST /api/machine/social/publish", Ok(r#"{"ok":true,"results":[{"channel":"facebook","ok":true}]}"#))]);
    assert_eq!(block_on(remote::publish(&sent, &post_body())).unwrap()["ok"], true);
}

fn approve_body(mode: &str) -> Value {
    let mut b = post_body();
    b["draftId"] = json!("cm0abc");
    b["mode"] = json!(mode);
    if mode == "schedule" {
        b["scheduledFor"] = json!("2026-12-08T09:00:00.000Z");
    }
    b
}

#[test]
fn an_approval_is_checked_before_it_leaves() {
    assert!(check_approve(&approve_body("now")).is_ok());
    assert!(check_approve(&approve_body("schedule")).is_ok());
    let mut no_time = approve_body("schedule");
    no_time.as_object_mut().unwrap().remove("scheduledFor");
    assert!(check_approve(&no_time).is_err(), "a schedule needs its time");
    for (what, key, value) in [
        ("no draft id", "draftId", json!("")),
        ("a bad draft id", "draftId", json!("../x")),
        ("no mode", "mode", json!(null)),
        ("a wrong mode", "mode", json!("later")),
        ("empty text", "text", json!("  ")),
        ("no channels", "channels", json!([])),
        ("11 media", "mediaUrls", json!(vec!["https://c/a.png"; 11])),
    ] {
        let mut b = approve_body("now");
        b[key] = value;
        assert!(check_approve(&b).is_err(), "{what}");
    }
    assert!(check_approve(&json!([])).is_err());
}

#[test]
fn a_rejection_is_checked_before_it_leaves() {
    assert!(check_dismiss(&json!({ "draftId": "cm0abc" })).is_ok());
    assert!(check_dismiss(&json!({ "draftId": "cm0abc", "reason": "two-posts", "note": "x".repeat(500) })).is_ok());
    for reason in DISMISS_REASONS {
        assert!(check_dismiss(&json!({ "draftId": "cm0abc", "reason": reason })).is_ok(), "{reason}");
    }
    for (what, body) in [
        ("no id", json!({ "reason": "hook" })),
        ("a bad id", json!({ "draftId": "a/b" })),
        ("an unknown reason", json!({ "draftId": "cm0abc", "reason": "boring" })),
        ("a long note", json!({ "draftId": "cm0abc", "note": "x".repeat(501) })),
        ("a note that is no text", json!({ "draftId": "cm0abc", "note": 5 })),
        ("not an object", json!("cm0abc")),
    ] {
        assert!(check_dismiss(&body).is_err(), "{what}");
    }
}

#[test]
fn approve_and_dismiss_post_their_bodies_to_their_routes() {
    let api = Fake::new(vec![
        ("POST /api/machine/social/approve", Ok(r#"{"ok":true,"results":[{"channel":"facebook","ok":true}]}"#)),
        ("POST /api/machine/social/dismiss", Ok(r#"{"ok":true}"#)),
    ]);
    let now = approve_body("now");
    assert_eq!(block_on(remote::approve(&api, &now)).unwrap()["ok"], true);
    let sched = approve_body("schedule");
    assert!(block_on(remote::approve(&api, &sched)).is_ok());
    let rejection = json!({ "draftId": "cm0abc", "reason": "hook", "note": "flat opening" });
    assert_eq!(block_on(remote::dismiss(&api, &rejection)).unwrap()["ok"], true);
    let calls = api.calls();
    assert_eq!(calls.iter().map(|c| c.0.as_str()).collect::<Vec<_>>(), ["POST /api/machine/social/approve", "POST /api/machine/social/approve", "POST /api/machine/social/dismiss"]);
    assert_eq!(serde_json::from_str::<Value>(&calls[0].1).unwrap(), now);
    assert_eq!(serde_json::from_str::<Value>(&calls[1].1).unwrap(), sched);
    assert_eq!(serde_json::from_str::<Value>(&calls[2].1).unwrap(), rejection);
}

#[test]
fn a_bad_approval_or_rejection_sends_nothing() {
    let api = Fake::new(vec![]);
    assert!(block_on(remote::approve(&api, &post_body())).is_err());
    assert!(block_on(remote::dismiss(&api, &json!({ "draftId": "cm0abc", "reason": "boring" }))).is_err());
    assert!(api.calls().is_empty());
}

#[test]
fn a_partial_approve_keeps_each_channels_outcome() {
    let body = r#"{"ok":false,"results":[{"channel":"facebook","ok":true,"externalId":"1_2"},{"channel":"instagram","ok":false,"error":"token expired"}]}"#;
    for answer in [Ok(body), Err(status(400, body))] {
        let api = Fake::new(vec![("POST /api/machine/social/approve", answer)]);
        let v = block_on(remote::approve(&api, &approve_body("now"))).unwrap();
        assert_eq!(v["ok"], false);
        assert_eq!(v["results"].as_array().unwrap().len(), 2);
        assert_eq!(v["results"][1]["error"], "token expired");
    }
}

#[test]
fn an_already_handled_draft_shows_kuns_sentence() {
    let api = Fake::new(vec![
        ("POST /api/machine/social/approve", Err(status(400, r#"{"ok":false,"error":"Already handled."}"#))),
        ("POST /api/machine/social/dismiss", Err(status(400, r#"{"ok":false,"error":"Already handled."}"#))),
    ]);
    assert_eq!(block_on(remote::approve(&api, &approve_body("now"))).unwrap_err().to_string(), "Already handled.");
    assert_eq!(block_on(remote::dismiss(&api, &json!({ "draftId": "cm0abc" }))).unwrap_err().to_string(), "Already handled.");
}

fn move_body() -> Value {
    json!({ "op": "move", "items": [
        { "kind": "scheduled", "id": "cm0abc", "from": "2026-12-09T20:30:00.000Z", "at": "2026-12-10T20:30:00.000Z" },
        { "kind": "draft", "id": "cm0abd", "from": null, "at": "2026-12-09T20:30:00.000Z" }
    ] })
}

#[test]
fn a_queue_change_is_checked_before_it_leaves() {
    assert!(check_queue_op(&move_body()).is_ok());
    assert!(check_queue_op(&json!({ "op": "edit", "kind": "draft", "id": "cm0abc", "text": "new", "lang": "ar" })).is_ok());
    assert!(check_queue_op(&json!({ "op": "edit", "kind": "scheduled", "id": "cm0abc", "text": "new" })).is_ok());
    assert!(check_queue_op(&json!({ "op": "unschedule", "id": "cm0abc" })).is_ok());
    assert!(check_queue_op(&json!({ "op": "remove", "id": "cm0abc" })).is_ok());
    assert!(check_queue_op(&json!({ "op": "pause", "id": "cm0abc" })).is_ok());
    assert!(check_queue_op(&json!({ "op": "resume", "id": "cm0abc" })).is_ok());
    assert!(check_queue_op(&json!({ "op": "date", "id": "cm0abc", "at": "2027-01-01T10:00:00Z" })).is_ok());
    assert!(check_queue_op(&json!({ "op": "date", "id": "cm0abc", "at": "soon" })).is_err());
    let item = |o: Value| json!({ "op": "move", "items": [o] });
    let ok = json!({ "kind": "draft", "id": "cm0abc", "from": null, "at": "2026-12-09T20:30:00.000Z" });
    for (what, body) in [
        ("not an object", json!("move")),
        ("no op", json!({ "id": "cm0abc" })),
        ("unknown op", json!({ "op": "burn", "id": "cm0abc" })),
        ("empty move", json!({ "op": "move", "items": [] })),
        ("51 moves", json!({ "op": "move", "items": vec![ok.clone(); 51] })),
        ("bad kind", item(json!({ "kind": "published", "id": "cm0abc", "from": null, "at": "2026-12-09T20:30:00.000Z" }))),
        ("bad id", item(json!({ "kind": "draft", "id": "a/b", "from": null, "at": "2026-12-09T20:30:00.000Z" }))),
        ("no at", item(json!({ "kind": "draft", "id": "cm0abc", "from": null }))),
        ("from is a number", item(json!({ "kind": "draft", "id": "cm0abc", "from": 5, "at": "2026-12-09T20:30:00.000Z" }))),
        ("edit with no text", json!({ "op": "edit", "kind": "draft", "id": "cm0abc", "text": "  " })),
        ("edit too long", json!({ "op": "edit", "kind": "draft", "id": "cm0abc", "text": "x".repeat(4001) })),
        ("edit bad lang", json!({ "op": "edit", "kind": "draft", "id": "cm0abc", "text": "x", "lang": "fr" })),
        ("edit bad kind", json!({ "op": "edit", "kind": "variant", "id": "cm0abc", "text": "x" })),
        ("remove bad id", json!({ "op": "remove", "id": "" })),
    ] {
        assert!(check_queue_op(&body).is_err(), "{what}");
    }
    assert!(check_queue_op(&json!({ "op": "move", "items": vec![ok; 50] })).is_ok(), "50 is the limit");
}

#[test]
fn a_queue_change_posts_its_body_and_a_bad_one_sends_nothing() {
    let api = Fake::new(vec![("POST /api/machine/social/queue", Ok(r#"{"ok":true}"#))]);
    let body = move_body();
    assert_eq!(block_on(remote::queue_op(&api, &body)).unwrap()["ok"], true);
    assert_eq!(serde_json::from_str::<Value>(&api.calls()[0].1).unwrap(), body);
    assert!(block_on(remote::queue_op(&api, &json!({ "op": "remove", "id": "a b" }))).is_err());
    assert_eq!(api.calls().len(), 1, "nothing is sent for a bad change");
}

#[test]
fn a_refused_move_shows_kuns_sentence() {
    let stale = Fake::new(vec![("POST /api/machine/social/queue", Err(status(409, r#"{"ok":false,"error":"The queue changed, look again."}"#)))]);
    assert_eq!(block_on(remote::queue_op(&stale, &move_body())).unwrap_err().to_string(), "The queue changed, look again.");
    let on200 = Fake::new(vec![("POST /api/machine/social/queue", Ok(r#"{"ok":false,"error":"Already sent."}"#))]);
    assert_eq!(block_on(remote::queue_op(&on200, &move_body())).unwrap_err().to_string(), "Already sent.");
}

#[test]
fn an_ads_change_is_checked_before_it_leaves() {
    for ok in [
        json!({ "op": "add", "variantId": "cm0abc", "dollars": 6, "days": 3 }),
        json!({ "op": "add", "variantId": "cm0abc", "dollars": 50, "days": 30 }),
        json!({ "op": "add", "variantId": "cm0abc", "dollars": 1, "days": 1 }),
        json!({ "op": "budget", "id": "cm0abc", "dollars": 10, "days": 5 }),
        json!({ "op": "enable", "id": "cm0abc" }),
        json!({ "op": "disable", "id": "cm0abc" }),
        json!({ "op": "remove", "id": "cm0abc" }),
    ] {
        assert!(check_ads_op(&ok).is_ok(), "{ok}");
    }
    for (what, body) in [
        ("not an object", json!([])),
        ("no op", json!({ "id": "cm0abc" })),
        ("unknown op", json!({ "op": "boost", "id": "cm0abc" })),
        ("add without variant", json!({ "op": "add", "dollars": 6, "days": 3 })),
        ("add bad variant", json!({ "op": "add", "variantId": "a b", "dollars": 6, "days": 3 })),
        ("fractional dollars", json!({ "op": "add", "variantId": "cm0abc", "dollars": 2.5, "days": 1 })),
        ("dollars as text", json!({ "op": "add", "variantId": "cm0abc", "dollars": "6", "days": 3 })),
        ("51 dollars", json!({ "op": "add", "variantId": "cm0abc", "dollars": 51, "days": 3 })),
        ("0 days", json!({ "op": "add", "variantId": "cm0abc", "dollars": 6, "days": 0 })),
        ("31 days", json!({ "op": "add", "variantId": "cm0abc", "dollars": 40, "days": 31 })),
        ("under a dollar a day", json!({ "op": "budget", "id": "cm0abc", "dollars": 2, "days": 3 })),
        ("negative", json!({ "op": "budget", "id": "cm0abc", "dollars": -1, "days": 1 })),
        ("budget bad id", json!({ "op": "budget", "id": "", "dollars": 6, "days": 3 })),
        ("enable bad id", json!({ "op": "enable", "id": "a/b" })),
        ("remove no id", json!({ "op": "remove" })),
    ] {
        assert!(check_ads_op(&body).is_err(), "{what}");
    }
}

#[test]
fn ads_are_read_by_brand_and_changed_with_the_body_as_it_is() {
    let api = Fake::new(vec![
        ("GET /api/machine/social/ads?brand=mkan", Ok(r#"{"ok":true,"ads":[],"limits":{"minDailyDollars":1,"maxTotalDollars":50,"maxDays":30}}"#)),
        ("POST /api/machine/social/ads", Ok(r#"{"ok":true}"#)),
    ]);
    assert_eq!(block_on(remote::ads(&api, Some("mkan"))).unwrap()["limits"]["maxDays"], 30);
    assert!(block_on(remote::ads(&api, Some("a b"))).is_err());
    let body = json!({ "op": "add", "variantId": "cm0abc", "dollars": 6, "days": 3 });
    assert_eq!(block_on(remote::ads_op(&api, &body)).unwrap()["ok"], true);
    assert!(block_on(remote::ads_op(&api, &json!({ "op": "add", "variantId": "cm0abc", "dollars": 99, "days": 3 }))).is_err());
    assert_eq!(api.calls().len(), 2, "a bad change sends nothing");
    assert_eq!(serde_json::from_str::<Value>(&api.calls()[1].1).unwrap(), body);
}

#[test]
fn a_refused_ad_shows_kuns_sentence() {
    let refused = Fake::new(vec![("POST /api/machine/social/ads", Err(status(400, r#"{"ok":false,"error":"Only posts with a video can have an ad."}"#)))]);
    let body = json!({ "op": "add", "variantId": "cm0abc", "dollars": 6, "days": 3 });
    assert_eq!(block_on(remote::ads_op(&refused, &body)).unwrap_err().to_string(), "Only posts with a video can have an ad.");
}
