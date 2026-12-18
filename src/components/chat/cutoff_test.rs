use super::*;
use crate::{
    driver::{self, Event},
    model::reset::{WINDOW_SECS, reset_at},
};

use super::super::{extras::free_extras, pick::route_choice, run::Gate};

fn text(t: &str) -> Event {
    Event::Text { text: t.into() }
}

#[test]
fn a_limit_after_the_answer_began_is_held_and_the_run_is_cut_off() {
    let mut gate = Gate::default();
    let mut shown = gate.push(Event::Started { session: "s".into() });
    shown.extend(gate.push(text("I read the files and started the change.")));
    shown.extend(gate.push(Event::Delta { text: "You've hit your ".into() }));
    shown.extend(gate.push(Event::Delta { text: "limit · resets 9pm (Asia/Riyadh)".into() }));
    shown.extend(gate.push(text("You've hit your limit · resets 9pm (Asia/Riyadh)")));
    shown.extend(gate.push(Event::Done { session: Some("s".into()), ok: false, result: Some("You've hit your limit · resets 9pm (Asia/Riyadh)".into()) }));
    assert_eq!(shown.len(), 2, "the start and the real text only: {shown:?}");
    assert_eq!(gate.cut_off(), Some(Unavailable::UsageLimit { resets_at: Some("9pm (Asia/Riyadh)".into()) }));
    assert_eq!(gate.finish().map(|held| held.len()), Ok(4), "what said so is kept, to show when the run may not go on");
}

#[test]
fn an_answer_that_mentions_a_limit_and_goes_on_is_not_cut_off() {
    let mut gate = Gate::default();
    let mut shown = gate.push(text("Working on it."));
    shown.extend(gate.push(text("The docs say: usage limit reached means wait.")));
    shown.extend(gate.push(Event::Tool { id: None, parent: None, name: "Read".into(), summary: None }));
    shown.extend(gate.push(Event::Done { session: None, ok: true, result: Some("done".into()) }));
    assert_eq!(shown.len(), 4);
    assert_eq!(gate.cut_off(), None);
    // A long streamed message is shown as it comes once it is clearly an answer.
    let mut gate = Gate::default();
    gate.push(text("start"));
    assert!(gate.push(Event::Delta { text: "x".repeat(200) }).len() == 1);
    assert!(gate.push(Event::Delta { text: "y".into() }).len() == 1);
}

#[test]
fn only_claudes_own_non_private_session_goes_on_and_only_when_fallback_is_automatic() {
    let ok = |kind, brain, fb, private, s: Option<&str>| may_continue(kind, brain, fb, private, s);
    assert!(ok(DriverKind::Claude, Brain::Claude, FallbackPolicy::Auto, false, Some("s")));
    assert!(!ok(DriverKind::Claude, Brain::Claude, FallbackPolicy::Auto, true, Some("s")), "private work waits for Claude");
    assert!(!ok(DriverKind::Claude, Brain::Claude, FallbackPolicy::Ask, false, Some("s")));
    assert!(!ok(DriverKind::Claude, Brain::OmniRoute, FallbackPolicy::Auto, false, Some("s")), "free never moves itself");
    assert!(!ok(DriverKind::Codex, Brain::Claude, FallbackPolicy::Auto, false, Some("s")));
    assert!(!ok(DriverKind::Claude, Brain::Claude, FallbackPolicy::Auto, false, None), "nothing to resume");
    assert!(cut_notice(&Unavailable::UsageLimit { resets_at: Some("9pm".into()) }, Brain::OmniRoute, false).contains("resets 9pm"));
}

#[test]
fn the_reset_time_is_read_in_its_own_zone() {
    // 2026-12-18 12:00 UTC.
    let now = 1_798_027_200;
    // 9pm in Riyadh (UTC+3) is 18:00 UTC the same day.
    assert_eq!(reset_at("9pm (Asia/Riyadh)", now, 0), Some(now + 6 * 3600));
    // 10am in Riyadh has passed: tomorrow's.
    assert_eq!(reset_at("10am (Asia/Riyadh)", now, 0), Some(now - 5 * 3600 + 86_400));
    assert_eq!(reset_at("1:30pm", now, 0), Some(now + 5400), "no zone: the machine's");
    assert_eq!(reset_at("12am", now, 120), Some(now + 10 * 3600), "midnight two hours east");
    for bad in ["soon", "13pm", "9:75pm", "", "Dec 19"] {
        assert_eq!(reset_at(bad, now, 0), None, "{bad}");
    }
    assert_eq!(holds_until(&Unavailable::UsageLimit { resets_at: Some("soon".into()) }, now, 0), now + WINDOW_SECS);
    assert_eq!(holds_until(&Unavailable::NotSignedIn, now, 0), now + WINDOW_SECS);
}

#[test]
fn a_fallback_lasts_until_the_reset_and_paid_ends_it() {
    model::fallback_until("cut-a", Brain::OmniRoute, 1);
    assert_eq!(model::fallback_get("cut-a"), None, "past the reset: Claude again");
    model::fallback_until("cut-b", Brain::OmniRoute, i64::MAX);
    assert_eq!(model::fallback_get("cut-b"), Some(Brain::OmniRoute));
    assert_eq!(route_choice(Some("paid"), Brain::Claude, &[], Some("cut-b"), false), Ok(Brain::Claude));
    assert_eq!(model::fallback_get("cut-b"), None);
}

#[test]
fn free_takes_a_ready_free_route_and_says_so_when_none_is() {
    let ready = [Brain::Nvidia, Brain::OmniRoute];
    assert_eq!(route_choice(Some("free"), Brain::OmniRoute, &ready, None, false), Ok(Brain::OmniRoute), "Settings' own, when ready");
    assert_eq!(route_choice(Some("free"), Brain::Claude, &ready, None, false), Ok(Brain::Nvidia), "else the first ready");
    assert!(route_choice(Some("free"), Brain::Claude, &[], None, true).unwrap_err().contains("مجاني"));
    assert_eq!(route_choice(None, Brain::Nvidia, &[], None, false), Ok(Brain::Nvidia));
}

#[test]
fn a_free_run_loads_kuns_server_only() {
    let dir = std::env::temp_dir().join(format!("kun-free-{}", std::process::id()));
    let kun = dir.join("kun");
    std::fs::create_dir_all(kun.join(".claude")).unwrap();
    std::fs::write(kun.join(".claude/mcp.json"), r#"{"mcpServers":{"kun":{"type":"http","url":"https://kun.databayt.org/mcp"},"gmail":{"type":"http","url":"https://mail.example/mcp"}}}"#).unwrap();
    let flags = free_extras(Some(&kun), &dir).unwrap();
    assert_eq!(flags[2..], ["--strict-mcp-config", "on"]);
    let file: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&flags[1]).unwrap()).unwrap();
    assert_eq!(file["mcpServers"].as_object().unwrap().keys().collect::<Vec<_>>(), ["kun"]);
    let none = free_extras(None, &dir).unwrap();
    assert_eq!(serde_json::from_str::<serde_json::Value>(&std::fs::read_to_string(&none[1]).unwrap()).unwrap()["mcpServers"], serde_json::json!({}), "no catalog: nothing, never everything");
    // The switch reaches the command line alone.
    let job = Job { seat: None, thread: None, job_id: "j".into(), driver: DriverKind::Claude, prompt: "hi".into(), cwd: "/tmp".into(), session: None, timeout_secs: None, extra_args: none, env: Vec::new(), permission_mode: crate::driver::PermissionMode::AcceptEdits };
    let args = driver::args_for(&job).unwrap();
    let at = args.iter().position(|a| a == "--strict-mcp-config").unwrap();
    assert_ne!(args.get(at + 1).map(String::as_str), Some("on"));
    assert!(!args.contains(&"on".to_owned()));
    let mut bad = job.clone();
    bad.extra_args = vec!["--strict-mcp-config".into(), "off".into()];
    assert!(driver::validate_extras(&bad).is_err());
    let _ = std::fs::remove_dir_all(&dir);
}
