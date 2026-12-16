use std::sync::Arc;

use serde_json::{Value, json};

use super::{
    mod_test::{Rig, code},
    *,
};

#[tokio::test]
async fn the_activity_log_is_a_ring() {
    let rig = Rig::new();
    rig.ready().await;
    for _ in 0..(config::ACTIVITY_MAX + 5) {
        rig.call("wait", json!({ "duration": 0 })).await;
        rig.call("write_clipboard", json!({ "text": "t", "action_summary": "x" })).await;
    }
    assert_eq!(rig.exec.activity().len(), config::ACTIVITY_MAX);
}

#[tokio::test]
async fn the_clipboard_needs_its_own_grant() {
    let rig = Rig::new();
    rig.allow(json!({})).await;
    assert_eq!(code(&rig.call("read_clipboard", json!({})).await), ErrorCode::NotGranted);
    assert_eq!(code(&rig.call("write_clipboard", json!({ "text": "a", "action_summary": "x" })).await), ErrorCode::NotGranted);
    rig.allow(json!({ "clipboardRead": true, "clipboardWrite": true })).await;
    assert!(rig.call("write_clipboard", json!({ "text": "hello", "action_summary": "x" })).await.ok);
    assert!(matches!(&rig.call("read_clipboard", json!({})).await.content[0], Content::Text { text } if text == "hello"));
}

#[tokio::test]
async fn stop_ends_every_run_at_once() {
    let rig = Rig::new();
    rig.ready().await;
    assert_eq!(rig.exec.stop_all(), 1);
    assert_eq!(code(&rig.click([10, 10]).await), ErrorCode::FullControlRequired);
    assert_eq!(rig.exec.stop_all(), 0, "it is stopped already");
    let status = rig.exec.status();
    assert_eq!((status.sessions.len(), status.sessions[0].full_control, status.sessions[0].apps.clone()), (1, false, vec!["TextEdit".to_owned()]));
    assert!(status.permissions.accessibility);
}

#[tokio::test]
async fn coordinates_follow_the_last_screenshot() {
    let rig = Rig::new();
    rig.allow(json!({})).await;
    rig.call("request_full_control", json!({})).await;
    assert_eq!(code(&rig.click([1, 1]).await), ErrorCode::BadArgs, "no screenshot yet");
    let shot = rig.call("screenshot", json!({})).await;
    let Content::Image { data, mime } = &shot.content[1] else { panic!("{shot:?}") };
    assert_eq!(mime, "image/png");
    assert_ne!(data, "");
    // 1440 x 900 points at 2x is 2880 x 1800 pixels, sent at 1356 x 848.
    assert!(matches!(&shot.content[0], Content::Text { text } if text.contains("1356 x 848")), "{:?}", shot.content[0]);
    assert!(rig.click([678, 424]).await.ok);
    let call = rig.fake.calls().into_iter().find(|c| c.starts_with("click")).unwrap();
    assert!(call.starts_with("click 720 450 "), "{call}");
    assert!(rig.call("zoom", json!({ "region": [0, 0, 100, 100] })).await.ok);
    assert_eq!(code(&rig.call("zoom", json!({ "region": [0, 0, 5000, 100] })).await), ErrorCode::BadArgs);
}

#[cfg(unix)]
#[tokio::test]
async fn end_to_end_over_the_socket() {
    use std::os::unix::fs::PermissionsExt as _;
    let rig = Rig::new();
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("c").join("s.sock");
    let listener = server::bind(&path).await.unwrap();
    assert_eq!(std::fs::metadata(&path).unwrap().permissions().mode() & 0o777, 0o600);
    assert_eq!(std::fs::metadata(path.parent().unwrap()).unwrap().permissions().mode() & 0o777, 0o700);
    tokio::spawn(server::serve_on(Arc::clone(&rig.exec), listener));
    let t = rig.guard.token().to_owned();
    let go = |tool: &'static str, args: Value| {
        let (path, t) = (path.clone(), t.clone());
        async move { forward(&path, &t, tool, args).await }
    };

    let r = forward(&path, "bad-token", "screenshot", Value::Null).await;
    assert_eq!(code(&r), ErrorCode::UnknownCaller);
    assert!(go("request_access", json!({ "apps": ["TextEdit"], "reason": "demo" })).await.ok);
    assert!(go("request_full_control", json!({})).await.ok);
    let shot = go("screenshot", json!({})).await;
    assert!(shot.ok && matches!(shot.content[1], Content::Image { .. }));
    let clicked = go("left_click", json!({ "coordinate": [678, 424], "action_summary": "click the middle" })).await;
    assert!(clicked.ok, "{clicked:?}");
    let typed = go("type", json!({ "text": "hello", "action_summary": "type hello" })).await;
    assert!(typed.ok, "{typed:?}");
    let calls = rig.fake.calls();
    let (click, typed) = (calls.iter().position(|c| c.starts_with("click")).unwrap(), calls.iter().position(|c| c == "type hello").unwrap());
    assert!(click < typed);
    // A second connection is its own conversation; the grant lives in the app, so it is still there.
    assert!(go("list_granted_applications", json!({})).await.ok);


    let gone = forward(&dir.path().join("nothing.sock"), &t, "screenshot", Value::Null).await;
    assert_eq!(gone.error.unwrap().message, "Kun app is not running (or computer use is not started in it). Open Kun and try again.");
}
