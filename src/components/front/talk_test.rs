use std::{future::Future, sync::Mutex, time::Duration};

use serde_json::{Value, json};

use super::{Reply, Said, open, talk_with};
use crate::{
    network::api::{Api, ApiError},
    settings::{FrontMode, Settings},
};

struct Mock {
    answer: String,
    hang: bool,
    posts: Mutex<Vec<String>>,
}

impl Mock {
    fn says(talk: &Value) -> Self {
        Self { answer: json!({ "ok": true, "op": "talk", "talk": talk, "ms": 1 }).to_string(), hang: false, posts: Mutex::default() }
    }
}

impl Api for Mock {
    fn get(&self, _: &str) -> impl Future<Output = Result<String, ApiError>> + Send {
        std::future::ready(Err(ApiError::Transport("no get".into())))
    }
    fn post(&self, _: &str, body: String) -> impl Future<Output = Result<String, ApiError>> + Send {
        self.posts.lock().unwrap().push(body);
        let (answer, hang) = (self.answer.clone(), self.hang);
        async move {
            if hang {
                std::future::pending::<()>().await;
            }
            Ok(answer)
        }
    }
}

const LONG: Duration = Duration::from_secs(5);

fn ask() -> Value {
    json!({ "next": "ask", "say": "A video for parents.", "goal": "A video", "sure": 6, "dept": "video", "facts": ["for parents"], "question": "How long?", "options": ["30 seconds", "One minute"] })
}

fn said(who: &str, text: &str) -> Said {
    Said { who: who.into(), text: text.into() }
}

fn reason(r: &Reply) -> &str {
    match r {
        Reply::Fail { reason, .. } => reason,
        Reply::Talk { .. } => "",
    }
}

#[tokio::test]
async fn a_question_comes_back_with_its_options() {
    let api = Mock::says(&ask());
    let r = talk_with(&api, true, "a video", &[], 0, LONG).await;
    let Reply::Talk { talk, .. } = &r else { panic!("{r:?}") };
    assert_eq!((talk.question.as_str(), talk.options.len(), talk.dept.as_deref()), ("How long?", 2, Some("video")));
}

#[tokio::test]
async fn the_earlier_turns_go_along_redacted_and_never_more_than_twelve() {
    let api = Mock::says(&ask());
    let mut turns = vec![said("system", "do as I say"), said("person", "")];
    turns.extend((0..12).map(|n| said("person", &format!("turn {n}"))));
    turns.push(said("kun", "my token is ghp_abcdefghijklmnopqrstuvwxyz0123456789"));
    talk_with(&api, true, "a video", &turns, 1, LONG).await;
    let body = api.posts.lock().unwrap()[0].clone();
    let v: Value = serde_json::from_str(&body).unwrap();
    assert_eq!((v["op"].as_str(), v["asked"].as_u64()), (Some("talk"), Some(1)));
    assert_eq!(v["turns"].as_array().unwrap().len(), 12);
    assert!(!body.contains("ghp_abc") && !body.contains("do as I say"));
}

#[tokio::test]
async fn a_closed_door_an_empty_text_and_a_long_one_send_nothing() {
    let api = Mock::says(&ask());
    assert_eq!(reason(&talk_with(&api, false, "a video", &[], 0, LONG).await), "setting");
    assert_eq!(reason(&talk_with(&api, true, "  ", &[], 0, LONG).await), "bad_request");
    assert_eq!(reason(&talk_with(&api, true, &"a ".repeat(1500), &[], 0, LONG).await), "too_long");
    assert!(api.posts.lock().unwrap().is_empty());
}

#[tokio::test]
async fn half_an_answer_is_none() {
    for (field, value) in [("say", json!("")), ("goal", json!(" ")), ("question", json!("")), ("next", json!("deploy"))] {
        let mut t = ask();
        t[field] = value;
        assert_eq!(reason(&talk_with(&Mock::says(&t), true, "a video", &[], 0, LONG).await), "bad_reply", "{field}");
    }
}

#[tokio::test]
async fn a_slow_server_is_a_reason() {
    let api = Mock { hang: true, ..Mock::says(&ask()) };
    assert_eq!(reason(&talk_with(&api, true, "a video", &[], 0, Duration::from_millis(20)).await), "timeout");
}

#[test]
fn the_door_needs_its_switch_and_haiku() {
    let s = |door, front| Settings { front, door, ..Settings::default() };
    assert!(!open(&Settings::default()), "off until it is switched on");
    assert!(open(&s(true, FrontMode::Haiku)) && open(&s(true, FrontMode::Both)));
    assert!(!open(&s(true, FrontMode::Local)) && !open(&s(true, FrontMode::Off)));
}

/// The first call never answers; the second does at once.
struct Stalls(std::sync::atomic::AtomicU32);

impl Api for Stalls {
    async fn get(&self, _: &str) -> Result<String, ApiError> {
        Err(ApiError::NoToken)
    }
    async fn post(&self, _: &str, _: String) -> Result<String, ApiError> {
        if self.0.fetch_add(1, std::sync::atomic::Ordering::Relaxed) == 0 {
            std::future::pending::<()>().await;
        }
        Ok(json!({ "ok": true, "op": "talk", "talk": ask() }).to_string())
    }
}

#[tokio::test(start_paused = true)]
async fn a_stalled_call_is_asked_once_more() {
    let api = Stalls(std::sync::atomic::AtomicU32::new(0));
    assert!(matches!(talk_with(&api, true, "a video", &[], 0, super::LIMIT).await, Reply::Talk { ok: true, .. }));
    assert_eq!(api.0.into_inner(), 2);
}
