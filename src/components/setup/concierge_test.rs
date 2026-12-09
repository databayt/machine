use serde_json::json;

use super::*;
use crate::setup::model::Step;

fn step(extra: &str) -> Step {
    serde_json::from_str(&format!(r#"{{"id":"s","stage":"x"{extra}}}"#)).unwrap()
}

#[test]
fn the_new_catalog_fields_read_and_an_old_catalog_still_does() {
    let s = step(r#","kind":"request","request":{"type":"crm.user","workspace":"mkan"},"guide":{"en":"a","ar":"b"}"#);
    assert_eq!(s.kind, Some(StepKind::Request));
    let r = s.request.unwrap();
    assert_eq!((r.kind.as_str(), r.workspace.as_deref()), ("crm.user", Some("mkan")));
    let old = step("");
    assert!(old.kind.is_none() && old.task.is_none() && old.tasks.is_empty() && old.fallback.is_none());
    // a kind a newer kun invented is shown to the person, never run
    assert_eq!(step(r#","kind":"hologram""#).kind, Some(StepKind::Person));
}

#[test]
fn a_silent_step_keeps_its_fallback_page() {
    let s = step(r#","kind":"silent","fallback":{"kind":"page","task":"github-device"}"#);
    assert!(is_person_step(&s));
    assert_eq!(step_tasks(&s), vec!["github-device"]);
    assert!(!is_person_step(&step(r#","kind":"silent""#)));
}

#[test]
fn only_the_steps_own_tasks_may_open() {
    let s = step(r#","kind":"page","task":"openrouter-key","tasks":["openrouter-key","nvidia-key"]"#);
    let tasks = step_tasks(&s);
    assert!(tasks.contains(&"nvidia-key") && !tasks.contains(&"claude-login"));
}

#[test]
fn addresses_are_allow_listed() {
    assert!(allowed_target("https://github.com/login/device"));
    assert!(allowed_target("x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"));
    assert!(allowed_target("ms-settings:privacy"));
    assert!(!allowed_target("kun://settings/general"));
    assert!(!allowed_target("http://example.com"));
    assert!(!allowed_target("file:///etc/passwd"));
    assert!(!allowed_target("javascript:alert(1)"));
    assert!(!allowed_target("https://a.com/ b"));
    assert!(!allowed_target(&format!("https://a.com/{}", "x".repeat(700))));
}

#[test]
fn the_open_target_comes_from_the_catalog_and_kun_links_stay_inside() {
    assert_eq!(open_target(&step(r#","deeplink":"https://brew.sh""#)), Some("https://brew.sh"));
    assert_eq!(open_target(&step(r#","deeplink":"kun://settings/general""#)), None);
    assert_eq!(open_target(&step(r#","url":"https://www.figma.com/login""#)), Some("https://www.figma.com/login"));
    assert_eq!(open_target(&step("")), None);
}

#[test]
fn a_poll_answer_maps_to_a_state() {
    assert_eq!(state_of(&json!({"state":"done","detail":"ok"})).state, TaskState::Done);
    assert_eq!(state_of(&json!({"state":"needs-input"})).state, TaskState::NeedsInput);
    assert_eq!(state_of(&json!({"state":"your-turn","detail":"type your password"})).detail, "type your password");
    assert_eq!(state_of(&json!({"state":"weird"})).state, TaskState::Loading);
    assert_eq!(state_of(&json!(null)).state, TaskState::Loading);
    assert!(!state_of(&json!({"state":"done"})).stored);
}

#[test]
fn key_tasks_name_their_provider() {
    assert_eq!(key_provider("openrouter-key"), Some("openrouter"));
    assert_eq!(key_provider("nvidia-key"), Some("nvidia"));
    assert_eq!(key_provider("aistudio-key"), Some("gemini"));
    assert_eq!(key_provider("github-device"), None);
}

#[test]
fn the_task_index_gives_https_pages_only() {
    let text = r#"[{"id":"github-device","url":"https://github.com/login/device"},{"id":"claude-login","url":""}]"#;
    assert_eq!(index_url(text, "github-device").as_deref(), Some("https://github.com/login/device"));
    assert_eq!(index_url(text, "claude-login"), None);
    assert_eq!(index_url("nope", "github-device"), None);
}

#[test]
fn a_plain_page_gets_a_valid_task_id() {
    assert_eq!(page_task_id("figma.login"), "p-figma-login");
    let long = page_task_id("win.some.very.long.step.identifier.here.now");
    assert!(long.len() <= 32 && crate::brainstorm::valid_task_id(&long) && !long.ends_with('-'));
    assert!(crate::brainstorm::valid_task_id(&page_task_id("aws.login")));
}
