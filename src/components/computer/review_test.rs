use std::sync::Arc;

use serde_json::{Value, json};

use super::super::{
    Content, ErrorCode, Response,
    approver::{Approver, Ask, Pending},
    exec::Executor,
    fake::{EDIT_WINDOW, SAFARI, el},
    mod_test::{Rig, code},
    risk::Reason,
};

const AT: [f64; 4] = [120.0, 110.0, 60.0, 20.0];

fn button(name: &str) -> Vec<super::Element> {
    vec![el(0, "AXWindow", "Untitled", [100.0, 100.0, 600.0, 400.0], false), el(2, "AXButton", name, AT, false)]
}

fn asked(rig: &Rig) -> Vec<(Reason, String)> {
    rig.ask.asked.lock().unwrap().iter().filter_map(|a| if let Ask::Action { reason, quote, .. } = a { Some((*reason, quote.clone())) } else { None }).collect()
}

fn acted(rig: &Rig) -> Vec<String> {
    rig.fake.calls().into_iter().filter(|c| !c.starts_with("capture")).collect()
}

fn say(rig: &Rig, yes: bool) {
    *rig.ask.allow.lock().unwrap() = yes;
}

async fn click_element(rig: &Rig, i: u32) -> Response {
    rig.call("app_click", json!({ "app": "TextEdit", "window_id": EDIT_WINDOW, "element_index": i, "action_summary": "x" })).await
}

async fn type_text(rig: &Rig, text: &str) -> Response {
    rig.call("type", json!({ "text": text, "action_summary": "x" })).await
}

/// A window whose button is `name`, listed, with the next answer set.
async fn showing(name: &str, yes: bool) -> Rig {
    let rig = Rig::new();
    rig.fake.set_tree(button(name));
    rig.ready().await;
    let args = json!({ "app": "TextEdit", "window_id": EDIT_WINDOW });
    assert!(rig.call("app_screenshot", args).await.ok);
    say(&rig, yes);
    rig
}

#[tokio::test]
async fn an_everyday_button_is_pressed_without_a_question() {
    let rig = showing("Bold", false).await;
    assert!(click_element(&rig, 2).await.ok);
    assert!(asked(&rig).is_empty());
}

#[tokio::test]
async fn send_waits_for_a_yes_in_both_languages_and_both_tiers() {
    for name in ["Send", "إرسال"] {
        let rig = showing(name, false).await;
        assert_eq!(code(&click_element(&rig, 2).await), ErrorCode::Declined);
        // By coordinates too: the middle of the button, in pixels of the 1356 wide screenshot.
        assert_eq!(code(&rig.click([141, 113]).await), ErrorCode::Declined);
        assert_eq!(acted(&rig), Vec::<String>::new(), "a no does nothing");
        assert_eq!(asked(&rig), vec![(Reason::Send, name.to_owned()); 2]);
        say(&rig, true);
        assert!(click_element(&rig, 2).await.ok);
        assert_eq!(acted(&rig).len(), 1);
    }
}

#[tokio::test]
async fn a_press_where_nothing_has_a_name_waits() {
    let rig = showing("Bold", false).await;
    assert_eq!(code(&rig.click([300, 300]).await), ErrorCode::Declined, "only the window is there");
    assert_eq!(code(&rig.click([5, 5]).await), ErrorCode::Declined, "nothing is there");
    assert!(asked(&rig).iter().all(|(r, _)| *r == Reason::Unknown));
}

#[tokio::test]
async fn the_live_name_counts_and_not_the_listed_one() {
    let rig = showing("Bold", false).await;
    rig.fake.set_tree(button("Delete all"));
    assert_eq!(code(&click_element(&rig, 2).await), ErrorCode::Declined);
    assert_eq!(asked(&rig)[0].0, Reason::Delete);
}

#[tokio::test]
async fn a_yes_to_something_that_changed_does_nothing() {
    let rig = showing("Send", true).await;
    rig.fake.change_after_looks(1, button("Send to everyone"));
    assert_eq!(code(&click_element(&rig, 2).await), ErrorCode::ScreenChanged);
    assert_eq!(acted(&rig), Vec::<String>::new());
}

#[tokio::test]
async fn text_with_a_line_break_waits_and_a_dangerous_command_is_never_typed() {
    let rig = showing("Bold", false).await;
    assert!(type_text(&rig, "hello").await.ok);
    assert_eq!(code(&type_text(&rig, "hello\n").await), ErrorCode::Declined);
    say(&rig, true);
    let before = asked(&rig).len();
    assert_eq!(code(&type_text(&rig, "sudo rm -rf /").await), ErrorCode::Refused);
    assert_eq!(asked(&rig).len(), before, "nobody is asked to allow it");
    assert_eq!(acted(&rig), ["type hello"]);
}

#[tokio::test]
async fn each_key_of_a_line_of_keys_is_judged_where_it_lands() {
    let rig = showing("Bold", false).await;
    let keys = |t: &str| json!({ "text": t, "action_summary": "x" });
    rig.fake.set_focused(Some(el(1, "AXTextArea", "Message", [0.0; 4], false)));
    assert_eq!(code(&rig.call("key", keys("cmd+a Return")).await), ErrorCode::Declined);
    assert_eq!(acted(&rig), ["key cmd+a x1"], "the first went, the second waited");
    assert_eq!(asked(&rig), [(Reason::Submit, "Return".to_owned())]);
    assert_eq!(code(&rig.call("app_key", json!({ "app": "TextEdit", "text": "cmd+w", "action_summary": "x" })).await), ErrorCode::Declined);
}

#[tokio::test]
async fn the_same_action_again_and_again_is_refused() {
    let rig = showing("Next", false).await;
    for _ in 0..3 {
        assert!(click_element(&rig, 2).await.ok);
    }
    assert_eq!(code(&click_element(&rig, 2).await), ErrorCode::Repeated);
    assert!(type_text(&rig, "a b").await.ok);
    assert!(click_element(&rig, 2).await.ok, "something else came between");
}

#[tokio::test]
async fn stop_ends_the_run_for_good_in_the_middle_of_typing() {
    let rig = showing("Bold", true).await;
    let exec = Arc::clone(&rig.exec);
    rig.fake.on_letter(move |i| {
        if i == 5 {
            exec.stop_all();
        }
    });
    assert_eq!(code(&type_text(&rig, "hello world").await), ErrorCode::Stopped);
    assert_eq!(acted(&rig), ["type hello"], "the rest was never typed");
    // The background tools too, which the old Stop left working.
    assert_eq!(code(&click_element(&rig, 2).await), ErrorCode::Stopped);
    let r = rig.call("app_scroll", json!({ "app": "TextEdit", "window_id": EDIT_WINDOW, "scroll_direction": "down", "scroll_amount": 1, "action_summary": "x" })).await;
    assert_eq!(code(&r), ErrorCode::Stopped);
    assert_eq!(acted(&rig), ["type hello"]);
}

#[tokio::test]
async fn stop_lets_go_of_a_held_button() {
    let rig = showing("Bold", true).await;
    assert!(rig.call("left_mouse_down", json!({ "action_summary": "x" })).await.ok);
    assert_eq!(rig.exec.stop_all(), 1);
    assert_eq!(acted(&rig), ["pointer_button Left true", "pointer_button Left false"]);
}

#[tokio::test]
async fn a_yes_for_an_app_in_the_background_does_not_need_it_in_front() {
    let rig = showing("Send", true).await;
    rig.fake.set_front(SAFARI);
    assert!(rig.call("app_key", json!({ "app": "TextEdit", "text": "cmd+w", "action_summary": "x" })).await.ok);
    assert!(rig.call("app_menu", json!({ "app": "TextEdit", "path": ["File", "Delete"], "action_summary": "x" })).await.ok);
    assert!(click_element(&rig, 2).await.ok);
    assert_eq!((asked(&rig).len(), acted(&rig).len()), (3, 3));
}

#[tokio::test]
async fn a_list_of_keys_stops_at_a_password_field() {
    let rig = showing("Bold", true).await;
    rig.fake.set_focused(Some(crate::computer::fake::Fake::ax_password()));
    let r = rig.call("key", json!({ "text": "Tab a", "action_summary": "x" })).await;
    assert_eq!(code(&r), ErrorCode::PasswordField);
    assert_eq!(acted(&rig), ["key Tab x1"]);
}

/// A person who never answers.
struct Silent;

impl Approver for Silent {
    fn decide(&self, ask: Ask) -> Pending<'_> {
        Box::pin(async move { if matches!(ask, Ask::Action { .. }) { std::future::pending().await } else { Ok(()) } })
    }
}

#[tokio::test]
async fn stop_ends_a_question_nobody_answered() {
    let rig = showing("Send", true).await;
    let exec = Executor::new(rig.bus.clone(), rig.fake.clone(), Arc::new(Silent), |_| {});
    let call = |tool: &'static str, args: Value| exec.handle(super::super::Request { token: rig.guard.token().to_owned(), tool: tool.to_owned(), args });
    assert!(call("request_access", json!({ "apps": ["TextEdit"], "reason": "t" })).await.ok);
    assert!(call("app_screenshot", json!({ "app": "TextEdit" })).await.ok);
    let stop = async {
        tokio::time::sleep(std::time::Duration::from_millis(60)).await;
        exec.stop_all()
    };
    let (r, n) = tokio::join!(call("app_click", json!({ "app": "TextEdit", "element_index": 2, "action_summary": "x" })), stop);
    assert_eq!((code(&r), n), (ErrorCode::Stopped, 1));
    assert!(r.content.iter().all(|c| !matches!(c, Content::Image { .. })));
    assert_eq!(acted(&rig), Vec::<String>::new());
}
