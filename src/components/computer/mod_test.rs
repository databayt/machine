use std::sync::{Arc, Mutex};

use serde_json::{Value, json};

use super::{
    approver::{Approver as _, Ask, DenyAll},
    fake::{EDIT, EDIT_WINDOW, Fake, KUN, SAFARI},
    fake_person::Scripted,
    *,
};
use crate::{
    model::Brain,
    door::bus::{Bus, RunGuard, RunRecord},
    driver::{DriverKind, PermissionMode},
};

pub(super) struct Rig {
    pub(super) exec: Arc<Executor>,
    pub(super) fake: Arc<Fake>,
    pub(super) ask: Arc<Scripted>,
    pub(super) bus: Bus,
    pub(super) guard: RunGuard,
    pub(super) seen: Arc<Mutex<Vec<Activity>>>,
}

impl Rig {
    pub(super) fn new() -> Self {
        let (bus, fake, ask) = (Bus::default(), Arc::new(Fake::default()), Arc::new(Scripted::new(true)));
        let seen = Arc::new(Mutex::new(Vec::new()));
        let sink = {
            let seen = Arc::clone(&seen);
            move |a: &Activity| seen.lock().unwrap().push(a.clone())
        };
        let exec = Executor::new(bus.clone(), fake.clone(), ask.clone(), sink);
        let rec = RunRecord { job_id: "chat-1".into(), root_job: "chat-1".into(), private: false, mode: PermissionMode::Auto, driver: DriverKind::Claude, route: Brain::Claude, locked: None, cwd: "/w".into(), settings: None, depth: 0 };
        let guard = bus.register(rec).unwrap();
        Self { exec, fake, ask, bus, guard, seen }
    }

    pub(super) async fn call(&self, tool: &str, args: Value) -> Response {
        self.exec.handle(Request { token: self.guard.token().to_owned(), tool: tool.to_owned(), args }).await
    }

    pub(super) async fn allow(&self, extra: Value) {
        let mut args = json!({ "apps": ["TextEdit"], "reason": "test" });
        args.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
        assert!(self.call("request_access", args).await.ok);
    }

    /// `TextEdit` allowed, full control on, one screenshot taken.
    pub(super) async fn ready(&self) {
        self.allow(json!({})).await;
        assert!(self.call("request_full_control", json!({})).await.ok);
        assert!(self.call("screenshot", json!({})).await.ok);
    }

    pub(super) async fn click(&self, at: [u32; 2]) -> Response {
        self.call("left_click", json!({ "coordinate": at, "action_summary": "click" })).await
    }
}

pub(super) fn code(r: &Response) -> ErrorCode {
    assert!(!r.ok, "{r:?}");
    r.error.as_ref().unwrap().code
}

#[tokio::test]
async fn an_unknown_token_is_an_unknown_caller() {
    let rig = Rig::new();
    let r = rig.exec.handle(Request { token: "nope".into(), tool: "screenshot".into(), args: Value::Null }).await;
    assert_eq!(code(&r), ErrorCode::UnknownCaller);
    // The run ending takes its authority with it.
    let t = rig.guard.token().to_owned();
    drop(rig.guard);
    let r = rig.exec.handle(Request { token: t, tool: "screenshot".into(), args: Value::Null }).await;
    assert_eq!(code(&r), ErrorCode::UnknownCaller);
}

#[tokio::test]
async fn the_door_names_the_agent_behind_a_token() {
    let rig = Rig::new();
    let (info, _gone) = rig.bus.caller(rig.guard.token()).unwrap();
    assert_eq!((info.job_id.as_str(), info.provider_label.as_str()), ("chat-1", "claude"));
    assert!(rig.bus.caller("not-a-token").is_none());
}

#[tokio::test]
async fn nothing_but_request_access_works_before_a_grant() {
    let rig = Rig::new();
    for (tool, args) in [("screenshot", json!({})), ("list_granted_applications", json!({})), ("app_list_windows", json!({ "app": "TextEdit" })), ("request_full_control", json!({})), ("read_clipboard", json!({}))] {
        assert_eq!(code(&rig.call(tool, args).await), ErrorCode::NotGranted, "{tool}");
    }
    assert_eq!(rig.fake.calls(), Vec::<String>::new());
}

#[tokio::test]
async fn the_person_saying_no_is_not_granted_and_the_default_approver_says_why() {
    let rig = Rig::new();
    *rig.ask.allow.lock().unwrap() = false;
    let r = rig.call("request_access", json!({ "apps": ["TextEdit"], "reason": "x" })).await;
    assert_eq!(code(&r), ErrorCode::NotGranted);
    assert!(r.error.unwrap().message.contains("the person said no"));
    let denied = DenyAll.decide(Ask::FullControl { reason: String::new(), provider: String::new() }).await;
    assert_eq!(denied.unwrap_err(), "approval UI not wired yet");
}

#[tokio::test]
async fn the_dialog_is_told_which_agent_will_see_the_screen() {
    let rig = Rig::new();
    rig.allow(json!({ "clipboardRead": true })).await;
    let asked = rig.ask.asked.lock().unwrap().clone();
    let Ask::Access { provider, apps, clipboard_read, clipboard_write, .. } = &asked[0] else { panic!("{asked:?}") };
    assert_eq!((provider.as_str(), apps[0].id.as_str(), *clipboard_read, *clipboard_write), ("claude", EDIT, true, false));
}

#[tokio::test]
async fn missing_os_permissions_are_permission_denied() {
    let rig = Rig::new();
    rig.fake.set_permissions(false, true);
    let r = rig.call("request_access", json!({ "apps": ["TextEdit"], "reason": "x" })).await;
    assert_eq!(code(&r), ErrorCode::PermissionDenied);
    assert!(r.error.unwrap().message.contains("Accessibility"));
    assert!(rig.ask.asked.lock().unwrap().is_empty(), "the person is not asked for what the OS would refuse");
}

#[tokio::test]
async fn kun_itself_is_never_targetable() {
    let rig = Rig::new();
    assert_eq!(code(&rig.call("request_access", json!({ "apps": ["Kun"], "reason": "x" })).await), ErrorCode::BadArgs);
    rig.allow(json!({})).await;
    assert_eq!(code(&rig.call("app_list_windows", json!({ "app": "Kun" })).await), ErrorCode::BadArgs);
    assert_eq!(code(&rig.call("open_application", json!({ "app": KUN, "action_summary": "x" })).await), ErrorCode::BadArgs);
    assert!(rig.call("request_full_control", json!({})).await.ok);
    assert!(rig.call("screenshot", json!({})).await.ok);
    rig.fake.set_front(KUN);
    assert_eq!(code(&rig.click([10, 10]).await), ErrorCode::FrontmostNotGranted);
}

#[tokio::test]
async fn full_screen_tools_need_full_control_and_app_tools_do_not() {
    let rig = Rig::new();
    rig.allow(json!({})).await;
    for tool in ["screenshot", "cursor_position", "wait", "left_mouse_up", "type"] {
        let r = rig.call(tool, json!({ "duration": 0, "text": "a", "action_summary": "x" })).await;
        assert_eq!(code(&r), ErrorCode::FullControlRequired, "{tool}");
    }
    assert!(rig.call("app_list_windows", json!({ "app": "TextEdit" })).await.ok);
    assert!(rig.call("request_full_control", json!({})).await.ok);
    assert!(rig.call("screenshot", json!({})).await.ok);
    assert!(rig.call("release_full_control", json!({})).await.ok);
    assert_eq!(code(&rig.call("screenshot", json!({})).await), ErrorCode::FullControlRequired);
}

#[tokio::test]
async fn a_screenshot_leaves_out_every_app_not_allowed() {
    let rig = Rig::new();
    rig.ready().await;
    let mut hidden = rig.fake.excluded();
    hidden.sort();
    assert_eq!(hidden, vec![SAFARI.to_owned(), KUN.to_owned()]);
}

#[tokio::test]
async fn an_action_with_an_ungranted_app_in_front_is_refused() {
    let rig = Rig::new();
    rig.ready().await;
    rig.fake.set_front(SAFARI);
    let r = rig.click([10, 10]).await;
    assert_eq!(code(&r), ErrorCode::FrontmostNotGranted);
    assert!(r.error.unwrap().message.contains("Safari"));
    assert!(!rig.fake.calls().iter().any(|c| c.starts_with("click")));
}

#[tokio::test]
async fn a_batch_stops_when_the_app_in_front_changes() {
    let rig = Rig::new();
    rig.ready().await;
    rig.fake.switch_front_after(2, SAFARI);
    let steps: Vec<Value> = (0..5).map(|i| json!({ "action": "left_click", "coordinate": [100 + i, 100] })).collect();
    let r = rig.call("computer_batch", json!({ "actions": steps, "action_summary": "five clicks" })).await;
    assert_eq!(code(&r), ErrorCode::FrontmostNotGranted);
    assert_eq!(r.content.len(), 2, "the outputs of the two steps that ran come back");
    assert!(r.error.unwrap().message.starts_with("step 3"));
    assert_eq!(rig.fake.calls().iter().filter(|c| c.starts_with("click")).count(), 2);
}

#[tokio::test]
async fn a_batch_keeps_its_outputs_and_refuses_nesting() {
    let rig = Rig::new();
    rig.ready().await;
    let ok = rig.call("computer_batch", json!({ "actions": [{ "action": "mouse_move", "coordinate": [5, 5] }, { "action": "screenshot" }], "action_summary": "look" })).await;
    assert!(ok.ok && ok.content.len() == 3, "{ok:?}");
    let nested = rig.call("computer_batch", json!({ "actions": [{ "action": "computer_batch", "actions": [] }], "action_summary": "x" })).await;
    assert_eq!(code(&nested), ErrorCode::BadArgs);
}

#[tokio::test]
async fn an_element_must_be_in_the_latest_snapshot() {
    let rig = Rig::new();
    rig.allow(json!({})).await;
    let w = EDIT_WINDOW;
    let click = |i: u32| json!({ "app": "TextEdit", "element_index": i, "window_id": w, "action_summary": "x" });
    assert_eq!(code(&rig.call("app_click", click(2)).await), ErrorCode::BadArgs, "no snapshot yet");
    let shot = rig.call("app_screenshot", json!({ "app": "TextEdit" })).await;
    assert!(shot.ok && shot.content.len() == 2, "{shot:?}");
    assert!(matches!(&shot.content[0], Content::Text { text } if text.contains("[2] AXButton \"Save\"") && text.contains("(password)")));
    assert!(rig.call("app_click", click(2)).await.ok);
    assert_eq!(code(&rig.call("app_click", click(99)).await), ErrorCode::BadArgs);
    assert!(rig.fake.calls().iter().any(|c| c == &format!("app_click {w} Element(2) Left x1")));
}

#[tokio::test]
async fn an_app_not_granted_is_not_reachable_and_a_window_must_belong_to_its_app() {
    let rig = Rig::new();
    rig.allow(json!({})).await;
    assert_eq!(code(&rig.call("app_list_windows", json!({ "app": "Safari" })).await), ErrorCode::NotGranted);
    let r = rig.call("app_screenshot", json!({ "app": "TextEdit", "window_id": fake::SAFARI_WINDOW })).await;
    assert_eq!(code(&r), ErrorCode::AxWindowUnresolvable);
}

#[tokio::test]
async fn typing_into_a_password_field_is_refused() {
    let rig = Rig::new();
    rig.allow(json!({})).await;
    rig.call("app_screenshot", json!({ "app": "TextEdit" })).await;
    let by_index = rig.call("app_type", json!({ "app": "TextEdit", "element_index": 3, "text": "hunter2", "action_summary": "x" })).await;
    assert_eq!(code(&by_index), ErrorCode::PasswordField);
    let mut password = fake::Fake::ax_password();
    password.index = 7;
    rig.fake.set_focused(Some(password));
    let focused = rig.call("app_type", json!({ "app": "TextEdit", "target": "focused", "text": "hunter2", "action_summary": "x" })).await;
    assert_eq!(code(&focused), ErrorCode::PasswordField);
    // The same for the real keyboard.
    assert!(rig.call("request_full_control", json!({})).await.ok);
    assert_eq!(code(&rig.call("type", json!({ "text": "hunter2", "action_summary": "x" })).await), ErrorCode::PasswordField);
    assert!(!rig.fake.calls().iter().any(|c| c.contains("hunter2")));
}

#[tokio::test]
async fn secure_input_stops_typing_on_both_tiers() {
    let rig = Rig::new();
    rig.ready().await;
    rig.fake.set_secure(true);
    assert_eq!(code(&rig.call("type", json!({ "text": "a", "action_summary": "x" })).await), ErrorCode::SecureInputActive);
    assert_eq!(code(&rig.call("app_type", json!({ "app": "TextEdit", "text": "a", "action_summary": "x" })).await), ErrorCode::SecureInputActive);
    assert_eq!(code(&rig.call("key", json!({ "text": "Return", "action_summary": "x" })).await), ErrorCode::SecureInputActive);
}

#[tokio::test]
async fn system_combos_are_blocked_unless_the_person_granted_them() {
    let rig = Rig::new();
    rig.ready().await;
    for keys in ["cmd+q", "Cmd+Tab", "cmd+option+esc", "ctrl+cmd+q", "alt+f4", "alt+tab", "win+l", "ctrl+alt+del", "super", "a cmd+q"] {
        assert_eq!(code(&rig.call("key", json!({ "text": keys, "action_summary": "x" })).await), ErrorCode::SystemComboBlocked, "{keys}");
        assert_eq!(code(&rig.call("app_key", json!({ "app": "TextEdit", "text": keys, "action_summary": "x" })).await), ErrorCode::SystemComboBlocked, "{keys}");
    }
    assert!(rig.call("key", json!({ "text": "cmd+a ctrl+c Return", "repeat": 2, "action_summary": "x" })).await.ok);
    assert!(rig.fake.calls().contains(&"key cmd+a x2".to_owned()));
    rig.allow(json!({ "systemKeyCombos": true })).await;
    assert!(rig.call("key", json!({ "text": "cmd+q", "action_summary": "x" })).await.ok);
}

#[tokio::test]
async fn every_mutating_call_needs_an_action_summary_and_is_logged() {
    let rig = Rig::new();
    rig.ready().await;
    let bare = rig.call("left_click", json!({ "coordinate": [10, 10] })).await;
    assert_eq!(code(&bare), ErrorCode::BadArgs);
    assert!(rig.click([10, 10]).await.ok);
    assert_eq!(code(&rig.click([99999, 10]).await), ErrorCode::BadArgs);
    let log = rig.exec.activity();
    assert_eq!(log.len(), 2, "a refused call is logged too, one without a summary is not: {log:?}");
    assert_eq!((log[0].tool.as_str(), log[0].summary.as_str(), log[0].provider.as_str(), log[0].ok), ("left_click", "click", "claude", true));
    assert_eq!(log[1].error, Some(ErrorCode::BadArgs));
    assert_eq!(rig.seen.lock().unwrap().len(), 2, "the event sink heard both");
}

#[tokio::test]
async fn a_click_in_a_picture_follows_a_moved_window_and_is_refused_after_a_resize() {
    let rig = Rig::new();
    rig.allow(json!({})).await;
    assert!(rig.call("app_screenshot", json!({ "app": "TextEdit" })).await.ok);
    let click = || json!({ "app": "TextEdit", "coordinate": [0, 0], "window_id": EDIT_WINDOW, "action_summary": "x" });
    rig.fake.set_frame(EDIT_WINDOW, [340.0, 250.0, 600.0, 400.0]);
    rig.call("app_click", click()).await;
    let last = rig.fake.calls().last().cloned().unwrap_or_default();
    assert!(last.contains("340") && last.contains("250"), "{last}");
    let before = rig.fake.calls().len();
    rig.fake.set_frame(EDIT_WINDOW, [340.0, 250.0, 900.0, 400.0]);
    assert_eq!(code(&rig.call("app_click", click()).await), ErrorCode::ScreenChanged);
    assert_eq!(rig.fake.calls().len(), before);
}

#[tokio::test]
async fn a_moved_window_does_not_hide_its_password_field() {
    let rig = Rig::new();
    rig.allow(json!({})).await;
    let shot = rig.call("app_screenshot", json!({ "app": "TextEdit" })).await;
    let Content::Text { text } = &shot.content[0] else { panic!("{shot:?}") };
    let row = text.lines().find(|l| l.contains("(password)")).unwrap();
    let at: Vec<f64> = row.rsplit_once('(').unwrap().1.trim_end_matches(')').split(", ").map(|n| n.parse().unwrap()).collect();
    let typed = || json!({ "app": "TextEdit", "coordinate": at, "window_id": EDIT_WINDOW, "text": "secret", "action_summary": "x" });
    assert_eq!(code(&rig.call("app_type", typed()).await), ErrorCode::PasswordField);
    // Only the window moves: the list still has the field where it was.
    rig.fake.set_frame(EDIT_WINDOW, [700.0, 500.0, 600.0, 400.0]);
    assert_eq!(code(&rig.call("app_type", typed()).await), ErrorCode::PasswordField);
    // The list never had it, and it is there now.
    rig.fake.set_tree(vec![super::fake::el(1, "AXTextArea", "Body", [700.0, 500.0, 600.0, 400.0], false)]);
    rig.call("app_ax_find", json!({ "app": "TextEdit" })).await;
    rig.fake.set_tree(vec![super::fake::el(3, "AXTextField", "Password", [700.0, 500.0, 600.0, 400.0], true)]);
    assert_eq!(code(&rig.call("app_type", typed()).await), ErrorCode::PasswordField);
    assert!(!rig.fake.calls().iter().any(|c| c.starts_with("app_type")));
}
