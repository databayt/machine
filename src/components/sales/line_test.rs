#![allow(clippy::assert_is_empty, clippy::unused_async_trait_impl)] // `is_empty` asserts read right; the `Api` mock implements async trait methods that never await

use std::sync::Mutex;

use serde_json::{Value, json};

use super::*;
use crate::{
    network::api::{Api, ApiError},
    sales::remote_line::{chat_act, chat_messages, chats, line_act, line_state},
};

const ID: &str = "123e4567-e89b-12d3-a456-426614174000";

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

fn block_on<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(f)
}

const LINE: &str = r#"{"line":{"paused":true,"dailyCap":40,"quietStart":"22:00","quietEnd":"07:00","tz":"Africa/Khartoum","stoppedWaves":["w1","../x"],"sentToday":12,"secret":"no"}}"#;

#[test]
fn a_line_action_needs_what_it_acts_on() {
    assert_eq!(LineAction::new("pause", None, None).unwrap(), LineAction::Pause);
    assert_eq!(LineAction::new("stopWave", Some("w3"), None).unwrap(), LineAction::StopWave("w3".to_owned()));
    assert!(LineAction::new("stopWave", None, None).is_err());
    assert!(LineAction::new("startWave", Some("../x"), None).is_err());
    assert_eq!(LineAction::new("setCap", None, Some(40)).unwrap(), LineAction::SetCap(40));
    assert!(LineAction::new("setCap", None, None).is_err());
    assert!(LineAction::new("setCap", None, Some(MAX_CAP + 1)).is_err());
    assert!(LineAction::new("delete", None, None).is_err());
}

#[test]
fn only_the_actions_that_make_the_line_send_more_need_a_yes() {
    let more = |a: &str| LineAction::new(a, Some("w1"), Some(10)).unwrap().sends_more();
    assert!(!more("pause") && !more("stopWave"));
    assert!(more("resume") && more("startWave") && more("setCap"));
}

#[test]
fn the_line_is_rebuilt_field_by_field() {
    let l = parse_line(LINE);
    assert_eq!((l.paused, l.daily_cap, l.quiet_start.as_str(), l.quiet_end.as_str(), l.tz.as_str()), (true, 40, "22:00", "07:00", "Africa/Khartoum"));
    assert_eq!(l.stopped_waves, vec!["w1".to_owned()]);
    assert_eq!(l.sent_today, 12);
    assert_eq!(parse_line("not json"), LineState::default());
    assert_eq!(parse_line(r#"{"line":{"dailyCap":99999}}"#).daily_cap, MAX_CAP);
}

#[test]
fn chats_drop_a_row_without_a_school_and_mask_a_loose_phone() {
    let text = json!({"chats": [
        {"companyId": ID, "phoneMasked": "+249•••••12", "wave": "w1", "stage": "WARM", "mode": "human", "lastAt": "t", "lastFrom": "in", "optedOut": false, "extra": 1},
        {"companyId": "bad", "phoneMasked": "x"},
        {"companyId": ID, "phoneMasked": "249912345678", "mode": "robot", "optedOut": true},
    ]})
    .to_string();
    let rows = parse_chats(&text);
    assert_eq!(rows.len(), 2);
    assert_eq!((rows[0].stage.as_str(), rows[0].mode.as_str(), rows[0].phone_masked.as_str()), ("warm", "human", "+249•••••12"));
    assert_eq!(rows[1].phone_masked, "••••••••••78");
    assert_eq!((rows[1].mode.as_str(), rows[1].opted_out), ("agent", true));
    assert!(parse_chats("[]").is_empty());
    // A chat with no company yet (null) is left out, and so is a bare array: kun wraps the list in `chats`.
    assert!(parse_chats(r#"{"chats":[{"companyId":null}]}"#).is_empty());
}

#[test]
fn messages_keep_the_last_two_hundred_and_five_fields() {
    let many: Vec<Value> = (0..230).map(|i| json!({"direction": "in", "text": format!("m{i}"), "by": "school", "status": "read", "createdAt": "t", "phone": "249912345678"})).collect();
    let out = parse_messages(&json!({ "messages": many }).to_string());
    assert_eq!(out.len(), 200);
    assert_eq!(out[0].text, "m30");
    assert_eq!(serde_json::to_value(&out[0]).unwrap().as_object().unwrap().len(), 5);
}

#[test]
fn a_message_time_is_read_from_at_as_the_line_writes_it() {
    let out = parse_messages(r#"{"messages":[{"id":"x","direction":"in","text":"hi","by":"agent","status":"read","at":"2026-12-10T10:00:00Z"}]}"#);
    assert_eq!(out[0].created_at, "2026-12-10T10:00:00Z");
}

#[test]
fn a_run_of_seven_digits_keeps_only_its_last_two() {
    assert_eq!(mask_phone("+249 912345678"), "+249 •••••••78");
    assert_eq!(mask_phone("+249•••12"), "+249•••12");
    assert_eq!(mask_phone("12345"), "12345");
}

#[test]
fn the_line_is_read_and_each_control_posts_its_own_body() {
    let api = Mock::new(vec![("GET /api/machine/sales/line", Ok(LINE)), ("POST /api/machine/sales/line", Ok(LINE))]);
    assert!(block_on(line_state(&api)).unwrap().paused);
    block_on(line_act(&api, &LineAction::SetCap(25))).unwrap();
    block_on(line_act(&api, &LineAction::StopWave("w2".to_owned()))).unwrap();
    let calls = api.calls();
    assert_eq!(serde_json::from_str::<Value>(&calls[1].1).unwrap(), json!({"action": "setCap", "cap": 25}));
    assert_eq!(serde_json::from_str::<Value>(&calls[2].1).unwrap(), json!({"action": "stopWave", "wave": "w2"}));
}

#[test]
fn the_chats_are_listed_opened_and_taken_over() {
    let api = Mock::new(vec![
        ("GET /api/machine/sales/chats", Ok(&*format!(r#"{{"chats":[{{"companyId":"{ID}","mode":"agent"}}]}}"#))),
        (&*format!("GET /api/machine/sales/chats/{ID}"), Ok(r#"{"messages":[{"direction":"out","text":"hi","by":"agent","status":"sent","createdAt":"t"}]}"#)),
        ("POST /api/machine/sales/chats", Ok(r#"{"ok":true}"#)),
    ]);
    assert_eq!(block_on(chats(&api)).unwrap().len(), 1);
    assert_eq!(block_on(chat_messages(&api, ID)).unwrap()[0].text, "hi");
    block_on(chat_act(&api, ID, ChatAction::Takeover)).unwrap();
    assert_eq!(serde_json::from_str::<Value>(&api.calls()[2].1).unwrap(), json!({"companyId": ID, "action": "takeover"}));
    assert_eq!(ChatAction::new("giveback").unwrap(), ChatAction::Giveback);
    assert!(ChatAction::new("send").is_err());
}

#[test]
fn an_id_that_is_not_a_school_never_reaches_kun() {
    let api = Mock::new(vec![]);
    assert!(block_on(chat_messages(&api, "../x")).is_err());
    assert!(block_on(chat_act(&api, "nope", ChatAction::Giveback)).is_err());
    assert!(api.calls().is_empty());
}

#[test]
fn a_refusal_from_kun_is_said_in_plain_words() {
    let down = |e: &str| Mock::new(vec![("GET /api/machine/sales/line", Err(ApiError::Status { status: 503, body: format!(r#"{{"error":"{e}"}}"#) }))]);
    assert_eq!(block_on(line_state(&down("line_not_configured"))).unwrap_err().to_string(), "the sales line is not set up on kun yet (ask Abdout to add its secret)");
    assert_eq!(block_on(line_state(&down("line_unreachable"))).unwrap_err().to_string(), "kun could not reach the sales line");
    assert_eq!(block_on(line_state(&down("forbidden"))).unwrap_err().to_string(), "your account does not have the sales department");
}
