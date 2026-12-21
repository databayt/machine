use std::{
    path::Path,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use serde_json::Value;

use super::{
    backend::Backend,
    ask::wait_ready,
    eval::eval_value,
    queries::{find_seat, read_adapter},
    state::{SeatGuard, state},
    *,
};
use crate::driver::Event;

const INDEX: &str = r#"[
  {"id":"chatgpt","name":"ChatGPT","url":"https://chatgpt.com/"},
  {"id":"deepseek","name":"DeepSeek","url":"https://chat.deepseek.com/"},
  {"id":"Bad Id","name":"x","url":"https://x.test/"},
  {"id":"plain","name":"Plain","url":"http://insecure.test/"},
  {"id":"glm","name":" ","url":"https://chat.z.ai/"}
]"#;

#[test]
fn the_index_keeps_only_safe_rows() {
    let seats = parse_index(INDEX).unwrap();
    let ids: Vec<&str> = seats.iter().map(|s| s.id.as_str()).collect();
    assert_eq!(ids, ["chatgpt", "deepseek"], "bad id, http url and blank name are dropped");
    assert!(matches!(parse_index("{}"), Err(WebError::NoIndex)));
    assert!(matches!(parse_index("nope"), Err(WebError::NoIndex)));
}

#[test]
fn pages_are_two_ids_on_one_https_host() {
    assert!(valid_page_id("help") && valid_page_id("mathematics"));
    for bad in ["", "Help", "chatgpt", "help ", "web-page-help", "../help"] {
        assert!(!valid_page_id(bad), "{bad:?}");
    }
    for ok in ["https://kun.databayt.org/en/docs", "https://kun.databayt.org/ar/docs/mathematics"] {
        assert!(parse_page_url(ok).is_ok(), "{ok}");
    }
    for bad in [
        "http://kun.databayt.org/en/docs",
        "https://databayt.org/",
        "https://evil.kun.databayt.org/",
        "https://kun.databayt.org.evil.test/",
        "https://kun.databayt.org@evil.test/",
        "https://user@kun.databayt.org/",
        "https://kun.databayt.org:8443/",
        "file:///etc/passwd",
        "javascript:alert(1)",
        "nope",
    ] {
        assert!(matches!(parse_page_url(bad), Err(WebError::BadPage)), "{bad}");
    }
}

#[test]
fn seat_ids_are_short_lowercase_words() {
    assert!(valid_seat_id("chatgpt") && valid_seat_id("glm5"));
    for bad in ["", "Chat", "a-b", "../x", "a b", "a/b", &"x".repeat(25)] {
        assert!(!valid_seat_id(bad), "{bad:?}");
    }
}

#[test]
fn the_index_and_adapter_load_from_a_folder() {
    let dir = tempfile::tempdir().unwrap();
    assert!(matches!(load_index(dir.path()), Err(WebError::NoIndex)));
    std::fs::write(dir.path().join("index.json"), INDEX).unwrap();
    std::fs::write(dir.path().join("chatgpt.js"), "window.__kunWeb = {};").unwrap();
    assert_eq!(find_seat(dir.path(), "chatgpt").unwrap().name, "ChatGPT");
    assert!(matches!(find_seat(dir.path(), "gemini"), Err(WebError::UnknownSeat(_))));
    assert!(matches!(find_seat(dir.path(), "../index"), Err(WebError::UnknownSeat(_))));
    assert_eq!(read_adapter(dir.path(), "chatgpt").as_deref(), Some("window.__kunWeb = {};"));
    assert_eq!(read_adapter(dir.path(), "deepseek"), None, "no adapter file yet is not an error");
}

#[test]
fn scripts_carry_the_prompt_as_one_json_string() {
    let nasty = "line1\n\"quoted\" </script> \\ end";
    let js = send_script("window.__kunWeb = { id: 'x' };", nasty);
    assert!(js.contains(&serde_json::to_string(nasty).unwrap()), "the prompt is a JSON literal: {js}");
    assert!(js.contains("window.__kunWeb = { id: 'x' };"), "the adapter is re-injected when lost");
    assert!(js.contains("w.send("));
    assert!(js.contains("JSON.stringify"));
    let bare = status_script("");
    assert!(!bare.contains("try {\n\n}"), "no adapter text, nothing to inject");
    assert!(bare.contains("needsLogin") && bare.contains("limitHit") && bare.contains("lastAnswer"));
    assert!(transcript_script("").contains("w.transcript()"));
    assert!(init_script("var a = 1;").starts_with("try {"));
}

#[test]
fn a_page_answer_decodes_whatever_wry_hands_back() {
    // wry returns the JSON of the value: a stringified object is a JSON string of JSON.
    let obj = r#"{"adapter":true,"busy":false}"#;
    let wrapped = serde_json::to_string(obj).unwrap();
    assert_eq!(decode_result(&wrapped).unwrap()["adapter"], true);
    assert_eq!(decode_result(obj).unwrap()["busy"], false, "an object passes through");
    assert_eq!(decode_result("").unwrap(), Value::Null, "an exception gives an empty answer");
    assert_eq!(decode_result("null").unwrap(), Value::Null);
    assert!(matches!(decode_result("\"not json\""), Err(WebError::Page(_))));
}

#[test]
fn a_status_reads_the_adapters_four_answers() {
    let v: Value = serde_json::from_str(r#"{"adapter":true,"ready":true,"needsLogin":false,"limit":" You hit the cap ","busy":true,"url":"https://chatgpt.com/c/1"}"#).unwrap();
    let st = status_from(&v);
    assert!(st.adapter && st.ready && st.busy && !st.needs_login);
    assert_eq!(st.limit.as_deref(), Some(" You hit the cap "));
    let none = status_from(&serde_json::from_str(r#"{"adapter":false,"limit":null}"#).unwrap());
    assert_eq!(none, SeatStatus::default());
}

#[test]
fn the_min_gap_is_counted_from_the_last_start() {
    let now = Instant::now();
    assert_eq!(gap_wait(None, now, MIN_GAP), Duration::ZERO);
    let then = now.checked_sub(Duration::from_secs(10)).unwrap();
    assert_eq!(gap_wait(Some(then), now, MIN_GAP), Duration::from_secs(35));
    let long_ago = now.checked_sub(Duration::from_secs(90)).unwrap();
    assert_eq!(gap_wait(Some(long_ago), now, MIN_GAP), Duration::ZERO);
}

#[test]
fn an_answer_is_final_when_the_seat_is_idle_and_the_text_holds_still_for_three_seconds() {
    let s = Duration::from_secs;
    let mut settle = Settle::new("old answer");
    // The old answer is still on the page and the seat is idle: nothing yet.
    assert_eq!(settle.feed(s(1), false, "old answer"), None);
    // Working: partial text must not count.
    assert_eq!(settle.feed(s(2), true, "Par"), None);
    assert_eq!(settle.feed(s(3), true, "Partial answ"), None);
    // Idle with the final text: the clock starts, 3 s must pass unchanged.
    assert_eq!(settle.feed(s(4), false, "Partial answer."), None);
    assert_eq!(settle.feed(s(5), false, "Partial answer."), None);
    assert_eq!(settle.feed(s(6), false, "Partial answer."), None);
    assert_eq!(settle.feed(s(7), false, "Partial answer.").as_deref(), Some("Partial answer."));
}

#[test]
fn a_text_that_changes_or_a_seat_that_works_again_restarts_the_clock() {
    let s = Duration::from_secs;
    let mut settle = Settle::new("");
    assert_eq!(settle.feed(s(1), false, "A"), None);
    assert_eq!(settle.feed(s(3), false, "AB"), None, "changed: restart");
    assert_eq!(settle.feed(s(5), true, "AB"), None, "busy again: restart");
    assert_eq!(settle.feed(s(6), false, "AB"), None);
    assert_eq!(settle.feed(s(9), false, "AB").as_deref(), Some("AB"));
}

#[test]
fn the_same_answer_counts_when_the_seat_was_seen_working() {
    let s = Duration::from_secs;
    let mut settle = Settle::new("Yes.");
    assert_eq!(settle.feed(s(1), true, "Yes."), None);
    assert_eq!(settle.feed(s(2), false, "Yes."), None);
    assert_eq!(settle.feed(s(5), false, "Yes.").as_deref(), Some("Yes."));
}

#[test]
fn a_seat_takes_one_ask_at_a_time_and_frees_on_drop() {
    let id = "gate1";
    let now = Instant::now();
    let first = SeatGuard::take(id, now).unwrap();
    assert!(first.wait.is_zero(), "never asked before");
    assert!(matches!(SeatGuard::take(id, now), Err(WebError::Busy(_))));
    state().seats.entry(id.to_owned()).or_default().last_start = Some(now);
    drop(first);
    let second = SeatGuard::take(id, now + Duration::from_secs(5)).unwrap();
    assert_eq!(second.wait, Duration::from_secs(40), "the 45 s gap runs from the last start");
}

#[test]
fn a_seats_store_id_is_stable_and_per_seat() {
    assert_eq!(store_id("chatgpt"), store_id("chatgpt"));
    assert_ne!(store_id("chatgpt"), store_id("gemini"));
}

#[test]
fn a_seat_may_only_load_https_pages() {
    let ok = |u: &str| allowed_navigation(&u.parse().unwrap());
    assert!(ok("https://chatgpt.com/c/1") && ok("about:blank"));
    for bad in ["http://chatgpt.com/", "tauri://localhost/en/", "file:///etc/passwd", "data:text/html,hi", "javascript:alert(1)", "ipc://localhost/x"] {
        assert!(!ok(bad), "{bad}");
    }
}

// ---- the ask loop against a scripted page

/// A page that answers `status` scripts from a script of (job state, busy, answer) steps.
struct FakePage {
    exists: Mutex<bool>,
    steps: Mutex<Vec<Value>>,
    sent: Mutex<Vec<String>>,
}

impl FakePage {
    fn new(steps: Vec<Value>) -> Arc<Self> {
        Arc::new(Self { exists: Mutex::new(true), steps: Mutex::new(steps), sent: Mutex::new(Vec::new()) })
    }
}

impl Backend for FakePage {
    fn seat_exists(&self, _id: &str) -> bool {
        *self.exists.lock().unwrap()
    }
    fn create_seat(&self, _seat: &Seat, _init: &str, _rect: Rect, _visible: bool) -> Result<(), WebError> {
        *self.exists.lock().unwrap() = true;
        Ok(())
    }
    fn place_seat_behind(&self, _id: &str, _rect: Rect) -> Result<(), WebError> {
        Ok(())
    }

    fn main_window(&self, _show: bool) -> (bool, bool) {
        (true, false)
    }

    fn place_seat(&self, _id: &str, _rect: Rect, _focus: bool) -> Result<(), WebError> {
        Ok(())
    }
    fn hide_seat(&self, _id: &str) -> Result<(), WebError> {
        Ok(())
    }
    fn hide_all_seats(&self) {}
    fn close_seat(&self, _id: &str) {}
    fn eval_seat(&self, _id: &str, js: String, done: Box<dyn Fn(String) + Send>) -> Result<(), WebError> {
        let answer = if js.contains("started: true") {
            self.sent.lock().unwrap().push(js);
            serde_json::json!({"adapter": true, "started": true})
        } else {
            let mut steps = self.steps.lock().unwrap();
            if steps.len() > 1 { steps.remove(0) } else { steps[0].clone() }
        };
        done(serde_json::to_string(&answer.to_string()).unwrap());
        Ok(())
    }
    fn navigate_seat(&self, _id: &str, _url: &str) -> Result<(), WebError> {
        Ok(())
    }
}

fn st(job: &str, busy: bool, answer: &str) -> Value {
    serde_json::json!({"adapter": true, "ready": true, "needsLogin": false, "limit": null, "busy": busy, "answer": answer, "job": {"state": job}})
}

#[test]
fn eval_value_returns_what_the_page_calls_back() {
    let page = FakePage::new(vec![st("sent", false, "hi")]);
    let rt = tokio::runtime::Builder::new_current_thread().enable_time().build().unwrap();
    let v = rt.block_on(eval_value(page.as_ref(), "x", "status".into())).unwrap();
    assert_eq!(v["answer"], "hi");
}

#[test]
fn a_limit_message_ends_the_wait_with_limit_text() {
    let mut v = st("run", false, "");
    v["limit"] = Value::String("Daily limit reached".into());
    let page = FakePage::new(vec![v]);
    let rt = tokio::runtime::Builder::new_current_thread().enable_time().build().unwrap();
    let got = rt.block_on(wait_ready(page.as_ref(), "x", "", "ChatGPT"));
    match got {
        Err(WebError::Page(m)) => assert_eq!(m, "limit: Daily limit reached"),
        other => panic!("expected the limit error, got {other:?}"),
    }
}

#[test]
fn a_ready_seat_passes_the_ready_wait() {
    let page = FakePage::new(vec![st("run", false, "")]);
    let rt = tokio::runtime::Builder::new_current_thread().enable_time().build().unwrap();
    assert!(rt.block_on(wait_ready(page.as_ref(), "x", "", "ChatGPT")).is_ok());
}

#[tokio::test(start_paused = true)]
async fn a_signed_out_seat_ends_with_login_text() {
    let mut v = st("run", false, "");
    v["ready"] = Value::Bool(false);
    v["needsLogin"] = Value::Bool(true);
    let page = FakePage::new(vec![v]);
    match wait_ready(page.as_ref(), "x", "", "DeepSeek").await {
        Err(WebError::Page(m)) => assert!(m.starts_with("login: DeepSeek"), "{m}"),
        other => panic!("expected the login error, got {other:?}"),
    }
}

#[test]
fn without_a_backend_the_driver_door_says_so() {
    let rt = tokio::runtime::Builder::new_current_thread().enable_time().build().unwrap();
    let mut got = Vec::new();
    rt.block_on(run_seat("chatgpt", "hi", |e| got.push(e)));
    // No app is running in a unit test: one error event, no panic.
    assert_eq!(got, vec![Event::Error { message: WebError::NoBackend.to_string() }]);
}

// ----------------------------------------------------------------------------- seat cache + config tasks

mod cache {
    use super::*;
    use crate::brainstorm::seats::{
        Account, Applied, ConfigDetail, Features, SeatCache, account_due, config_seat, merge_account, merge_config, parse_account,
        parse_config_detail, read_cache, read_config_input, task_store_key, update,
    };

    fn known() -> Vec<String> {
        vec!["chatgpt".to_owned(), "glm".to_owned()]
    }

    #[test]
    fn the_account_read_is_a_script_and_an_object_with_signed_in() {
        assert!(account_script("").contains("w.account"));
        let v = serde_json::json!({ "signedIn": true, "plan": "  Plus " });
        assert_eq!(parse_account(&v), Some(Account { signed_in: true, plan: Some("Plus".to_owned()) }));
        assert_eq!(parse_account(&serde_json::json!({ "signedIn": false, "plan": null })), Some(Account { signed_in: false, plan: None }));
        for none in [serde_json::Value::Null, serde_json::json!({ "adapter": false }), serde_json::json!({ "signedIn": "yes" }), serde_json::json!(true)] {
            assert_eq!(parse_account(&none), None, "{none}");
        }
    }

    #[test]
    fn an_account_write_keeps_features_and_applied_and_a_config_write_replaces_them() {
        let prev = SeatCache {
            checked_at: "2026-12-01T00:00:00Z".into(),
            signed_in: true,
            plan: Some("Free".into()),
            features: Features { instructions: true, memory: false, projects: true },
            applied: Applied { instructions: true, memory: false, project: true, marker: Some("m1".into()) },
            ..SeatCache::default()
        };
        let acct = Account { signed_in: false, plan: None };
        let merged = merge_account(Some(prev.clone()), &acct, "2026-12-05T10:00:00Z");
        assert_eq!((merged.signed_in, merged.plan.as_deref(), merged.checked_at.as_str(), merged.via.as_str()), (false, None, "2026-12-05T10:00:00Z", "machine"));
        assert_eq!((merged.features, merged.applied.clone()), (prev.features, prev.applied.clone()));
        assert_eq!(merge_account(None, &acct, "t").features, Features::default(), "no file yet: empty features");

        let detail = ConfigDetail { plan: Some("Plus".into()), features: Features { instructions: true, memory: true, projects: true }, applied: Applied { instructions: true, memory: true, project: true, marker: Some("m2".into()) } };
        let cfg = merge_config(Some(merged.clone()), &detail, "2026-12-05T11:00:00Z");
        assert_eq!((cfg.signed_in, cfg.plan.as_deref(), cfg.applied.marker.as_deref()), (true, Some("Plus"), Some("m2")));
        assert!(cfg.features.memory);
        let no_plan = ConfigDetail { plan: None, ..detail };
        assert_eq!(merge_config(Some(cfg), &no_plan, "t").plan.as_deref(), Some("Plus"), "an unread plan keeps the old one");
    }

    #[test]
    fn the_file_has_the_contract_s_keys_and_survives_a_round_trip() {
        let dir = tempfile::tempdir().unwrap();
        assert!(read_cache(dir.path(), "chatgpt").is_none());
        let written = update(dir.path(), "chatgpt", |p| merge_account(p, &Account { signed_in: true, plan: Some("Plus".into()) }, "2026-12-05T10:00:00Z")).unwrap();
        let raw: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(dir.path().join("chatgpt.json")).unwrap()).unwrap();
        assert_eq!(
            raw,
            serde_json::json!({
                "via": "machine", "checked_at": "2026-12-05T10:00:00Z", "signedIn": true, "plan": "Plus",
                "features": { "instructions": false, "memory": false, "projects": false },
                "applied": { "instructions": false, "memory": false, "project": false, "marker": null }
            })
        );
        assert_eq!(read_cache(dir.path(), "chatgpt"), Some(written));
        assert!(update(dir.path(), "../x", Option::unwrap_or_default).is_err(), "a seat id names the file, nothing else");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt as _;
            assert_eq!(std::fs::metadata(dir.path().join("chatgpt.json")).unwrap().permissions().mode() & 0o777, 0o600);
        }
    }

    #[test]
    fn the_account_is_read_at_most_once_a_minute() {
        let t0 = Instant::now();
        assert!(account_due(None, t0));
        assert!(!account_due(Some(t0), t0 + Duration::from_secs(59)));
        assert!(account_due(Some(t0), t0 + Duration::from_mins(1)));
    }

    #[test]
    fn a_config_task_of_a_known_seat_opens_in_that_seats_store() {
        assert_eq!(config_seat("chatgpt-config"), Some("chatgpt"));
        assert_eq!(config_seat("github-device"), None);
        assert_eq!(config_seat("-config"), None);
        assert_eq!(config_seat("Bad Id-config"), None);
        assert_eq!(task_store_key("chatgpt-config", &known()), "chatgpt");
        assert_eq!(task_store_key("grok-config", &known()), "task-grok-config", "an unknown seat gets a store of its own");
        assert_eq!(task_store_key("github-device", &known()), "task-github-device");
        assert_eq!(task_store_key("chatgpt", &known()), "task-chatgpt");
    }

    #[test]
    fn the_done_detail_is_json_and_junk_is_refused() {
        let d = parse_config_detail(r#"{"plan":" Plus ","features":{"instructions":true,"memory":false,"projects":true},"applied":{"instructions":true,"memory":false,"project":true,"marker":"abc"}}"#).unwrap();
        assert_eq!(d.plan.as_deref(), Some("Plus"));
        assert!(d.features.projects && !d.features.memory);
        assert_eq!(d.applied.marker.as_deref(), Some("abc"));
        let sparse = parse_config_detail("{}").unwrap();
        assert_eq!((sparse.plan, sparse.features, sparse.applied), (None, Features::default(), Applied::default()));
        for bad in ["", "done", "[1]", "{\"plan\": 3}"] {
            assert!(parse_config_detail(bad).is_none(), "{bad:?}");
        }
    }

    fn compiled(home: &Path, seat: &str, text: &str, marker: &str) {
        let dir = home.join("seats").join(seat);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("instructions.txt"), text).unwrap();
        std::fs::write(dir.join("marker"), marker).unwrap();
    }

    #[test]
    fn the_config_input_is_read_from_one_seats_folder_only() {
        let home = tempfile::tempdir().unwrap();
        compiled(home.path(), "chatgpt", "Be brief.\n", "m-1\n");
        let input = read_config_input(home.path(), "chatgpt", &known()).unwrap();
        assert_eq!((input.text.as_str(), input.marker.as_str()), ("Be brief.\n", "m-1"));
        for bad in ["../chatgpt", "chatgpt/../glm", "..", "", "grok", "CHATGPT", "chat gpt"] {
            assert!(read_config_input(home.path(), bad, &known()).is_err(), "{bad:?}");
        }
        // A listed seat with nothing compiled says what to run.
        let missing = read_config_input(home.path(), "glm", &known()).unwrap_err();
        assert!(missing.contains("kun compile --only seats"), "{missing}");
        // Too large.
        compiled(home.path(), "glm", &"x".repeat(16 * 1024 + 1), "m");
        assert!(read_config_input(home.path(), "glm", &known()).unwrap_err().contains("larger"));
        compiled(home.path(), "glm", &"x".repeat(16 * 1024), "m");
        assert!(read_config_input(home.path(), "glm", &known()).is_ok());
    }

    #[cfg(unix)]
    #[test]
    fn a_link_in_place_of_the_file_is_refused() {
        let home = tempfile::tempdir().unwrap();
        compiled(home.path(), "chatgpt", "ok", "m");
        let secret = home.path().join("secret.txt");
        std::fs::write(&secret, "do not read").unwrap();
        let file = home.path().join("seats/chatgpt/instructions.txt");
        std::fs::remove_file(&file).unwrap();
        std::os::unix::fs::symlink(&secret, &file).unwrap();
        assert!(read_config_input(home.path(), "chatgpt", &known()).is_err());
    }
}

#[test]
fn a_seats_page_status_is_its_readiness() {
    use crate::chat::ready::State;
    let st = |adapter, ready, needs_login, limit: Option<&str>| SeatStatus { adapter, ready, needs_login, limit: limit.map(str::to_owned), busy: false, url: None, away: false };
    assert_eq!(status_state(&st(true, true, false, None)), Some((State::Ready, None)));
    assert_eq!(status_state(&st(true, false, true, None)), Some((State::Login, None)));
    assert_eq!(status_state(&st(true, true, false, Some("try at 9pm"))), Some((State::Limit, Some("try at 9pm".to_owned()))));
    assert_eq!(status_state(&st(true, false, false, None)), None, "a page still loading says nothing");
    assert_eq!(status_state(&st(false, true, false, None)), None, "no adapter, no word");
}

#[test]
fn only_chatgpt_gets_the_mic() {
    use super::validation::mic_allowed;
    let u = |s: &str| s.parse::<tauri::Url>().ok();
    assert!(mic_allowed(u("https://chatgpt.com/c/abc").as_ref()));
    assert!(!mic_allowed(u("http://chatgpt.com/").as_ref()));
    assert!(!mic_allowed(u("https://chatgpt.com.evil.test/").as_ref()));
    assert!(!mic_allowed(u("https://claude.ai/").as_ref()));
    assert!(!mic_allowed(None));
}

#[test]
fn voice_opening_carries_the_brief_and_one_reply_word() {
    use super::voice_page::opening_message;
    let m = opening_message(Some("Who you are\nKun."), Some("tech"), Some("machine"), "ar");
    assert!(m.starts_with("Who you are\nKun."));
    assert!(m.contains("tech department, working on the machine repository"));
    assert!(m.ends_with("Reply with only: جاهز"));
    let bare = opening_message(None, None, None, "en");
    assert!(bare.starts_with("This is your briefing") && bare.ends_with("Ready"));
}

#[test]
fn voice_turns_skip_the_brief_exchange_and_state_reads_safely() {
    use super::voice_page::{VoiceTurn, parse_state, voice_turns};
    let t = |r: &str, x: &str| VoiceTurn { role: r.into(), text: x.into() };
    let all = [t("user", "brief"), t("assistant", "جاهز"), t("user", "what is kun?"), t("assistant", "the company OS"), t("assistant", " ")];
    assert_eq!(voice_turns(&all), vec![t("user", "what is kun?"), t("assistant", "the company OS")]);
    assert_eq!(voice_turns(&[t("user", "brief")]), Vec::<VoiceTurn>::new());
    // The call's first words written into the same reply as the ready word stay; the ready word goes.
    let merged = [t("user", "brief"), t("assistant", "Ready\n\nHey! Sprint 4 is four lanes."), t("user", "and sales?")];
    assert_eq!(voice_turns(&merged), vec![t("assistant", "Hey! Sprint 4 is four lanes."), t("user", "and sales?")]);
    assert_eq!(voice_turns(&[t("user", "brief"), t("assistant", "جاهز.")]), Vec::<VoiceTurn>::new());
    let s = parse_state(&serde_json::json!({"active": true, "level": 0.4, "limit": null, "since": 1, "button": false}));
    assert!(s.active && (s.level - 0.4).abs() < 1e-6 && s.limit.is_none());
    assert!(!parse_state(&serde_json::Value::Null).active);
}

#[test]
fn voice_failures_read_as_one_word() {
    use super::voice_page::failure_kind;
    assert_eq!(failure_kind("page: limit: You've reached your voice limit"), "limit");
    assert_eq!(failure_kind("page: ChatGPT signed you out: open Brainstorm"), "login");
    assert_eq!(failure_kind("page: ChatGPT's voice button was not found"), "button");
    assert_eq!(failure_kind("page: ChatGPT did not answer the briefing"), "briefing");
    assert_eq!(failure_kind("page: ChatGPT's voice call did not start"), "call");
    assert_eq!(failure_kind("chatgpt is busy with another ask"), "busy");
    assert_eq!(failure_kind("something else"), "other");
}

#[test]
fn google_sign_in_is_recognised_for_the_windows_guard() {
    use super::validation::google_signin;
    let u = |s: &str| s.parse::<tauri::Url>().unwrap();
    assert!(google_signin(&u("https://accounts.google.com/v3/signin/identifier?x=1")));
    assert!(google_signin(&u("https://accounts.youtube.com/accounts/SetSID")));
    for other in ["https://chatgpt.com/", "https://auth.openai.com/log-in", "https://google.com/", "https://accounts.google.com.evil.test/"] {
        assert!(!google_signin(&u(other)), "{other}");
    }
}
