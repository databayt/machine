use std::{future::Future, sync::Mutex, time::Duration};

use serde_json::{Value, json};

use super::{ENDPOINT, LIMIT, Reply, Request, SPLIT_TEXT_MAX, TEXT_MAX, call_with, split_steps, uses_haiku};
use crate::{
    network::api::{Api, ApiError},
    settings::FrontMode,
};

/// A transport that records every call and answers from a script.
struct Mock {
    posts: Mutex<Vec<(String, String)>>,
    answer: Result<String, fn() -> ApiError>,
    /// Never answers within the limit.
    hang: bool,
}

impl Mock {
    #[allow(clippy::needless_pass_by_value)]
    fn says(body: Value) -> Self {
        Self { posts: Mutex::default(), answer: Ok(body.to_string()), hang: false }
    }
    fn raw(body: &str) -> Self {
        Self { posts: Mutex::default(), answer: Ok(body.to_owned()), hang: false }
    }
    fn fails(e: fn() -> ApiError) -> Self {
        Self { posts: Mutex::default(), answer: Err(e), hang: false }
    }
    fn hanging() -> Self {
        Self { posts: Mutex::default(), answer: Ok(String::new()), hang: true }
    }
    fn calls(&self) -> usize {
        self.posts.lock().unwrap().len()
    }
    fn body(&self) -> Value {
        serde_json::from_str(&self.posts.lock().unwrap()[0].1).unwrap()
    }
}

impl Api for Mock {
    fn get(&self, _: &str) -> impl Future<Output = Result<String, ApiError>> + Send {
        std::future::ready(Err(ApiError::Transport("no get".into())))
    }
    fn post(&self, path: &str, body: String) -> impl Future<Output = Result<String, ApiError>> + Send {
        self.posts.lock().unwrap().push((path.to_owned(), body));
        let hang = self.hang;
        let out = match &self.answer {
            Ok(s) => Ok(s.clone()),
            Err(e) => Err(e()),
        };
        async move {
            if hang {
                tokio::time::sleep(Duration::from_hours(1)).await;
            }
            out
        }
    }
}

fn req(op: &str, text: &str) -> Request {
    Request { op: op.into(), text: text.into(), dept: None, repo: None }
}

fn reason(r: &Reply) -> String {
    match r {
        Reply::Fail { ok, reason, .. } => {
            assert!(!ok);
            reason.clone()
        }
        other => panic!("not a failure: {other:?}"),
    }
}

#[allow(clippy::needless_pass_by_value)]
fn decide_body(decision: Value) -> Value {
    json!({ "ok": true, "op": "decide", "decision": decision, "why": "x", "ms": 400 })
}

#[tokio::test]
async fn a_decision_comes_back_with_its_wait() {
    let api = Mock::says(decide_body(json!({"kind": "delegate", "dept": "tech", "route": "plan", "reply": ""})));
    let r = call_with(&api, FrontMode::Haiku, &Request { dept: Some("tech".into()), ..req("decide", "fix the login") }, LIMIT).await;
    let Reply::Decide { decision, .. } = &r else { panic!("{r:?}") };
    assert_eq!((decision.kind.as_str(), decision.dept.as_deref(), decision.route.as_deref()), ("delegate", Some("tech"), Some("plan")));
    let (path, _) = api.posts.lock().unwrap()[0].clone();
    assert_eq!(path, ENDPOINT);
    assert_eq!(api.body(), json!({"op": "decide", "text": "fix the login", "dept": "tech"}));
    // The wire form is the contract's: ok, op, decision.
    let wire = serde_json::to_value(&r).unwrap();
    assert_eq!(wire["ok"], true);
    assert_eq!(wire["op"], "decide");
    assert_eq!(wire["decision"]["kind"], "delegate");
}

#[tokio::test]
async fn this_computer_never_reaches_haiku_for_any_op() {
    for mode in [FrontMode::Local] {
        for op in ["decide", "brief", "split"] {
            let api = Mock::says(json!({}));
            let r = call_with(&api, mode, &req(op, "do two things for the school"), LIMIT).await;
            assert_eq!(reason(&r), "setting", "{op}");
            assert_eq!(api.calls(), 0, "{op}: Haiku was not called");
        }
        let api = Mock::says(json!({}));
        assert!(split_steps(&api, mode, "ask", Some("kun")).await.is_none());
        assert_eq!(api.calls(), 0);
    }
}

#[tokio::test]
async fn both_still_uses_haiku_when_the_app_asks_it() {
    let api = Mock::says(json!({"kind": "answer", "dept": null, "route": null, "reply": "Hello there, how can I help you today?"}));
    let r = call_with(&api, FrontMode::Both, &req("decide", "hello there"), LIMIT).await;
    assert_ne!(reason(&r), "setting");
    assert_eq!(api.calls(), 1);
}

#[tokio::test]
async fn the_off_setting_makes_no_call() {
    let api = Mock::says(json!({}));
    let r = call_with(&api, FrontMode::Off, &req("decide", "hello there"), LIMIT).await;
    assert_eq!(reason(&r), "setting");
    assert_eq!(api.calls(), 0);
}

#[tokio::test]
async fn every_failure_is_a_reason_never_an_error() {
    let cases: [(Mock, &str); 6] = [
        (Mock::fails(|| ApiError::NoToken), "no_token"),
        (Mock::fails(|| ApiError::Transport("dns".into())), "offline"),
        (Mock::fails(|| ApiError::Status { status: 503, body: "down".into() }), "status"),
        (Mock::fails(|| ApiError::Status { status: 401, body: "no".into() }), "status"),
        (Mock::raw("<html>oops</html>"), "bad_json"),
        (Mock::raw(r#"{"hello":1}"#), "bad_reply"),
    ];
    for (api, want) in cases {
        let r = call_with(&api, FrontMode::Haiku, &req("decide", "hello there"), LIMIT).await;
        assert_eq!(reason(&r), want);
    }
}

#[tokio::test(start_paused = true)]
async fn a_slow_server_times_out_at_the_limit() {
    let api = Mock::hanging();
    let r = call_with(&api, FrontMode::Haiku, &req("decide", "hello there"), LIMIT).await;
    assert_eq!(reason(&r), "timeout");
    assert_eq!(LIMIT, Duration::from_secs(12));
    assert_eq!(api.calls(), 1);
}

#[tokio::test]
async fn the_servers_own_refusal_keeps_its_reason() {
    for why in ["off", "capped", "daily", "timeout", "billing"] {
        let api = Mock::says(json!({"ok": false, "reason": why}));
        assert_eq!(reason(&call_with(&api, FrontMode::Haiku, &req("brief", "write the thing now please"), LIMIT).await), why);
    }
    let api = Mock::says(json!({"ok": false, "reason": "something new"}));
    assert_eq!(reason(&call_with(&api, FrontMode::Haiku, &req("brief", "write the thing now please"), LIMIT).await), "bad_reply");
}

#[tokio::test]
async fn a_department_or_route_outside_the_lists_is_never_handed_on() {
    // An unknown department makes a delegate unusable; an unknown route is dropped.
    let api = Mock::says(decide_body(json!({"kind": "delegate", "dept": "finance", "route": "plan", "reply": ""})));
    let Reply::Decide { decision, .. } = call_with(&api, FrontMode::Haiku, &req("decide", "pay the invoices"), LIMIT).await else { panic!() };
    assert_eq!((decision.kind.as_str(), decision.dept, decision.route), ("unsure", None, None));
    let api = Mock::says(decide_body(json!({"kind": "delegate", "dept": "sales", "route": "turbo", "reply": ""})));
    let Reply::Decide { decision, .. } = call_with(&api, FrontMode::Haiku, &req("decide", "quote a school"), LIMIT).await else { panic!() };
    assert_eq!((decision.kind.as_str(), decision.dept.as_deref(), decision.route), ("delegate", Some("sales"), None));
    // An answer with no words, or a kind that does not exist, is not an answer.
    let api = Mock::says(decide_body(json!({"kind": "answer", "dept": null, "route": null, "reply": "  "})));
    let Reply::Decide { decision, .. } = call_with(&api, FrontMode::Haiku, &req("decide", "hello there"), LIMIT).await else { panic!() };
    assert_eq!(decision.kind, "unsure");
    let api = Mock::says(decide_body(json!({"kind": "run_shell", "dept": null, "route": null, "reply": ""})));
    assert_eq!(reason(&call_with(&api, FrontMode::Haiku, &req("decide", "hello there"), LIMIT).await), "bad_reply");
    // A model name or a driver in the reply is a field nobody reads: the typed decision has no place for it.
    let api = Mock::says(decide_body(json!({"kind": "unsure", "dept": null, "route": null, "reply": "", "model": "opus", "driver": "codex"})));
    let wire = serde_json::to_value(call_with(&api, FrontMode::Haiku, &req("decide", "hello there"), LIMIT).await).unwrap();
    assert!(wire["decision"].get("model").is_none() && wire["decision"].get("driver").is_none(), "{wire}");
}

#[allow(clippy::needless_pass_by_value)]
fn step(title: &str, dept: &str, after: Value) -> Value {
    json!({"title": title, "dept": dept, "lane": "build", "depends_on": after, "acceptance": "a link to it", "repo": "kun"})
}

#[tokio::test]
async fn split_steps_pass_only_when_the_planner_would_take_them() {
    let ok = json!({"ok": true, "op": "split", "ms": 1, "steps": [step("one", "tech", json!([])), step("two", "marketing", json!([1]))]});
    let api = Mock::says(ok);
    let steps = split_steps(&api, FrontMode::Haiku, "do two things", Some("kun")).await.unwrap();
    assert_eq!(steps.as_array().unwrap().len(), 2);
    assert_eq!(steps[1]["depends_on"], json!([1]));
    assert_eq!(api.body()["repo"], "kun");
    for bad in [
        json!([step("self", "tech", json!([1]))]),
        json!([step("late", "tech", json!([3])), step("b", "tech", json!([]))]),
        json!([step("zero", "tech", json!([0]))]),
        json!([step("x", "finance", json!([]))]),
        json!([step("", "tech", json!([]))]),
        json!([]),
        json!((0..9).map(|i| step(&format!("s{i}"), "tech", json!([]))).collect::<Vec<_>>()),
        json!([{"title": "t", "dept": "tech", "lane": "judge", "depends_on": [], "acceptance": "a", "repo": "kun"}]),
        json!([{"title": "t", "dept": "tech", "lane": "build", "depends_on": [], "acceptance": "a", "repo": "bad repo!"}]),
    ] {
        let api = Mock::says(json!({"ok": true, "op": "split", "ms": 1, "steps": bad}));
        assert!(split_steps(&api, FrontMode::Haiku, "ask", None).await.is_none(), "{bad}");
    }
    // Setting off or a failure: no steps, the planner runs as it did.
    let api = Mock::says(json!({}));
    assert!(split_steps(&api, FrontMode::Off, "ask", None).await.is_none());
    assert_eq!(api.calls(), 0);
    assert!(split_steps(&Mock::fails(|| ApiError::NoToken), FrontMode::Haiku, "ask", None).await.is_none());
}

#[tokio::test]
async fn a_brief_is_read_and_trimmed_to_its_shape() {
    let api = Mock::says(json!({"ok": true, "op": "brief", "ms": 9, "brief": {"task": " Add the form ", "details": ["a", " ", 3, "b"], "missing": ["which school?"]}}));
    let Reply::Brief { brief, .. } = call_with(&api, FrontMode::Haiku, &req("brief", "add the form"), LIMIT).await else { panic!() };
    assert_eq!((brief.task.as_str(), brief.details, brief.missing), ("Add the form", vec!["a".to_owned(), "b".to_owned()], vec!["which school?".to_owned()]));
    let api = Mock::says(json!({"ok": true, "op": "brief", "ms": 9, "brief": {"task": "", "details": [], "missing": []}}));
    assert_eq!(reason(&call_with(&api, FrontMode::Haiku, &req("brief", "add the form"), LIMIT).await), "bad_reply");
    // A reply for another job than the one asked is not used.
    let api = Mock::says(json!({"ok": true, "op": "split", "ms": 9, "steps": []}));
    assert_eq!(reason(&call_with(&api, FrontMode::Haiku, &req("brief", "add the form"), LIMIT).await), "bad_reply");
}

#[tokio::test]
async fn secrets_are_redacted_and_the_limits_are_the_servers() {
    let secret = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";
    let api = Mock::says(decide_body(json!({"kind": "unsure", "dept": null, "route": null, "reply": ""})));
    call_with(&api, FrontMode::Haiku, &req("decide", &format!("deploy with {secret} now")), LIMIT).await;
    let sent = api.body()["text"].as_str().unwrap().to_owned();
    assert!(!sent.contains(secret) && sent.contains("[redacted]"), "{sent}");

    let api = Mock::says(json!({}));
    assert_eq!(reason(&call_with(&api, FrontMode::Haiku, &req("decide", &"a".repeat(TEXT_MAX + 1)), LIMIT).await), "too_long");
    assert_eq!(reason(&call_with(&api, FrontMode::Haiku, &req("split", &"a".repeat(SPLIT_TEXT_MAX + 1)), LIMIT).await), "too_long");
    assert_eq!(reason(&call_with(&api, FrontMode::Haiku, &req("decide", "   "), LIMIT).await), "bad_request");
    assert_eq!(reason(&call_with(&api, FrontMode::Haiku, &req("run", "hello there"), LIMIT).await), "bad_request");
    assert_eq!(api.calls(), 0, "a refused request is never posted");
    // Arabic counts in UTF-16 units, as the server counts.
    let api = Mock::says(decide_body(json!({"kind": "unsure", "dept": null, "route": null, "reply": ""})));
    assert!(call_with(&api, FrontMode::Haiku, &req("decide", &"ا".repeat(TEXT_MAX)), LIMIT).await.is_ok());
}

#[tokio::test]
async fn only_a_known_department_and_a_plain_repo_go_out() {
    let api = Mock::says(json!({"ok": false, "reason": "off"}));
    call_with(&api, FrontMode::Haiku, &Request { dept: Some("finance".into()), repo: Some("a b;c".into()), ..req("split", "split this up please") }, LIMIT).await;
    assert_eq!(api.body(), json!({"op": "split", "text": "split this up please"}));
}

#[test]
fn only_haiku_and_both_may_reach_haiku_and_local_never_does() {
    assert!(uses_haiku(FrontMode::Haiku));
    assert!(uses_haiku(FrontMode::Both));
    assert!(!uses_haiku(FrontMode::Local));
    assert!(!uses_haiku(FrontMode::Off));
}

#[tokio::test]
async fn a_report_label_is_read_and_checked() {
    let api = Mock::says(json!({ "ok": true, "op": "report", "report": { "class": "spam", "confidence": 12, "reason_en": "Nonsense.", "reason_ar": "هراء." } }));
    let Reply::Report { report, .. } = call_with(&api, FrontMode::Haiku, &req("report", "asdf"), LIMIT).await else { panic!() };
    assert_eq!((report.class.as_str(), report.confidence), ("spam", 10), "confidence is clamped to 0-10");
    assert_eq!(api.body()["op"], "report");
    for bad in [json!({ "class": "weird", "confidence": 5 }), json!({ "class": "bug", "confidence": 5.5 }), json!({ "class": "bug" })] {
        let api = Mock::says(json!({ "ok": true, "op": "report", "report": bad }));
        assert!(!call_with(&api, FrontMode::Haiku, &req("report", "asdf"), LIMIT).await.is_ok());
    }
    let off = Mock::says(json!({}));
    assert!(!call_with(&off, FrontMode::Local, &req("report", "asdf"), LIMIT).await.is_ok());
    assert_eq!(off.calls(), 0, "the setting is respected");
}

#[tokio::test]
async fn an_intent_lane_is_read_and_checked() {
    for lane in ["fix", "unsure"] {
        let api = Mock::says(json!({ "ok": true, "op": "intent", "intent": lane, "ms": 3 }));
        let Reply::Intent { intent, .. } = call_with(&api, FrontMode::Both, &req("intent", "the page is broken"), LIMIT).await else { panic!("{lane}") };
        assert_eq!((intent.as_str(), api.body()["op"].as_str()), (lane, Some("intent")));
    }
    for bad in [json!(""), json!("Fix it now"), json!(3), json!(null), json!("x".repeat(33))] {
        let api = Mock::says(json!({ "ok": true, "op": "intent", "intent": bad }));
        assert_eq!(reason(&call_with(&api, FrontMode::Haiku, &req("intent", "hello"), LIMIT).await), "bad_reply", "{bad}");
    }
    for mode in [FrontMode::Local, FrontMode::Off] {
        let api = Mock::says(json!({}));
        assert_eq!(reason(&call_with(&api, mode, &req("intent", "hello"), LIMIT).await), "setting");
        assert_eq!(api.calls(), 0);
    }
}
