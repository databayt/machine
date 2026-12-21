#![allow(clippy::assert_is_empty, clippy::unused_async_trait_impl)] // `is_empty` asserts read right; the `Api` mock implements async trait methods that never await

use std::sync::Mutex;

use serde_json::{Value, json};

use super::{doors::*, types::SalesError};
use crate::network::api::{Api, ApiError};

const REPORT: &str = r#"{"ready":true,
 "weeks":[
  {"door":"post-a","week":"2026-12-07","clicks":40,"leads":5,"answered":4,"notAnswered":1,"trials":2,"paid":1},
  {"door":"post-b","week":"2026-12-14","clicks":9,"leads":3,"answered":1,"notAnswered":2,"trials":0,"paid":0},
  {"door":"post-a","week":"2026-12-14","clicks":30,"leads":4,"answered":4,"notAnswered":0,"trials":1,"paid":0},
  {"door":"post-c","week":"2026-12-14","clicks":2,"leads":2,"answered":0,"notAnswered":2,"trials":0,"paid":0},
  {"door":"Bad Door","week":"2026-12-14","clicks":1},
  {"door":"post-d","week":"soon","clicks":1}],
 "open":[
  {"id":"b2","door":"post-b","ageMinutes":90},
  {"id":"a1","door":"post-c","ageMinutes":4000},
  {"id":"a0","door":"post-a","ageMinutes":4000},
  {"id":"bad id!","door":"post-a","ageMinutes":5},
  {"id":"z","door":"post-a","ageMinutes":-3}]}"#;

fn status(code: u16) -> ApiError {
    ApiError::Status { status: code, body: format!(r#"{{"error":"x{code}"}}"#) }
}

struct Mock {
    get: Result<String, ApiError>,
    post: Result<String, ApiError>,
    calls: Mutex<Vec<(String, String)>>,
}

fn copy(r: &Result<String, ApiError>) -> Result<String, ApiError> {
    match r {
        Ok(t) => Ok(t.clone()),
        Err(ApiError::Status { status, body }) => Err(ApiError::Status { status: *status, body: body.clone() }),
        Err(e) => Err(ApiError::Transport(e.to_string())),
    }
}

impl Api for Mock {
    async fn get(&self, path: &str) -> Result<String, ApiError> {
        self.calls.lock().unwrap().push((format!("GET {path}"), String::new()));
        copy(&self.get)
    }
    async fn post(&self, path: &str, body: String) -> Result<String, ApiError> {
        self.calls.lock().unwrap().push((format!("POST {path}"), body));
        copy(&self.post)
    }
}

fn mock(get: Result<&str, ApiError>, post: Result<&str, ApiError>) -> Mock {
    Mock { get: get.map(str::to_owned), post: post.map(str::to_owned), calls: Mutex::new(Vec::new()) }
}

fn block_on<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(f)
}

#[test]
fn a_normal_report_is_ordered_and_cleaned() {
    let s = parse_doors(REPORT).unwrap();
    assert!(s.ready);
    let order: Vec<(&str, &str)> = s.weeks.iter().map(|w| (w.week.as_str(), w.door.as_str())).collect();
    // newest week first; inside it the door with most unanswered leads first, then by name; bad door and bad week dropped
    assert_eq!(order, [("2026-12-14", "post-b"), ("2026-12-14", "post-c"), ("2026-12-14", "post-a"), ("2026-12-07", "post-a")]);
    assert_eq!(s.weeks[0].not_answered, 2);
    assert_eq!(s.weeks[3].paid, 1);
    // oldest wait first, ties by id; a bad id is dropped; a negative age reads as 0
    let open: Vec<(&str, u32)> = s.open.iter().map(|o| (o.id.as_str(), o.age_minutes)).collect();
    assert_eq!(open, [("a0", 4000), ("a1", 4000), ("b2", 90), ("z", 0)]);
}

#[test]
fn ready_false_is_not_ready_and_empty() {
    let s = parse_doors(r#"{"ready":false,"weeks":[{"door":"x","week":"2026-12-14","clicks":5}],"open":[{"id":"a","door":"x","ageMinutes":1}]}"#).unwrap();
    assert_eq!(s, DoorsState::default());
    assert_eq!(parse_doors(r#"{"weeks":[]}"#).unwrap(), DoorsState::default(), "no ready field is not ready");
}

#[test]
fn ready_with_nothing_in_it_stays_ready() {
    let s = parse_doors(r#"{"ready":true,"weeks":[],"open":[]}"#).unwrap();
    assert!(s.ready && s.weeks.is_empty() && s.open.is_empty());
}

#[test]
fn a_garbled_answer_is_not_a_report() {
    for t in ["", "<html>not found</html>", "[]", "null", "42"] {
        assert!(parse_doors(t).is_none(), "{t}");
    }
}

#[test]
fn a_404_is_not_ready_but_other_failures_are_errors() {
    assert_eq!(doors_of(Err(status(404))).unwrap(), DoorsState::default());
    assert!(doors_of(Ok(REPORT.to_owned())).unwrap().ready);
    for e in [status(401), status(500), ApiError::NoToken, ApiError::Transport("down".into())] {
        assert!(doors_of(Err(e)).is_err());
    }
    assert!(matches!(doors_of(Ok("<html>".into())), Err(SalesError::Run(_))));
}

#[test]
fn the_report_asks_kun_for_a_clamped_number_of_weeks() {
    for (asked, sent) in [(None, 8), (Some(0), 8), (Some(27), 8), (Some(1), 1), (Some(26), 26), (Some(12), 12)] {
        let api = mock(Ok(REPORT), Ok("{}"));
        block_on(doors(&api, asked)).unwrap();
        assert_eq!(api.calls.lock().unwrap()[0].0, format!("GET /api/machine/sales/doors?weeks={sent}"));
    }
}

#[test]
fn a_report_from_a_route_that_is_not_there_is_one_plain_not_ready() {
    let api = mock(Err(status(404)), Ok("{}"));
    let s = block_on(doors(&api, None)).unwrap();
    assert!(!s.ready && s.weeks.is_empty() && s.open.is_empty());
}

#[test]
fn answering_posts_the_id_the_login_and_a_stage_only_when_given() {
    let api = mock(Ok(REPORT), Ok(r#"{"ok":true}"#));
    block_on(answer(&api, "a0", "samia", None)).unwrap();
    block_on(answer(&api, "a1", "  abdout ", Some("trial"))).unwrap();
    let calls = api.calls.lock().unwrap();
    let body = |i: usize| serde_json::from_str::<Value>(&calls[i].1).unwrap();
    assert_eq!(calls[0].0, "POST /api/machine/sales/doors");
    assert_eq!(body(0), json!({ "id": "a0", "answeredBy": "samia" }));
    assert_eq!(body(1), json!({ "id": "a1", "answeredBy": "abdout", "stage": "trial" }));
}

#[test]
fn answering_checks_its_input_before_any_call() {
    let api = mock(Ok(REPORT), Ok("{}"));
    for id in ["", "a b", "../x", &"x".repeat(65)] {
        assert!(matches!(block_on(answer(&api, id, "samia", None)), Err(SalesError::Bad(_))), "{id}");
    }
    assert!(matches!(block_on(answer(&api, "a0", "samia", Some("won"))), Err(SalesError::Bad(_))));
    assert!(api.calls.lock().unwrap().is_empty());
}

#[test]
fn answering_says_plainly_when_the_lead_is_gone() {
    let api = mock(Ok(REPORT), Err(status(404)));
    let Err(SalesError::Run(m)) = block_on(answer(&api, "a0", "samia", None)) else { panic!("an error") };
    assert!(m.contains("not in the list"), "{m}");
}

#[test]
fn who_answered_falls_back_to_team() {
    assert_eq!(answered_by(Some("abdout")), "abdout");
    assert_eq!(answered_by(Some(" samia ")), "samia");
    for bad in [None, Some(""), Some("   "), Some("a\nb")] {
        assert_eq!(answered_by(bad), "team");
    }
    assert_eq!(answered_by(Some(&"x".repeat(61))), "team");
}
