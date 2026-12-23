//! One request (`standard` on the input): the same choices make the same request whichever way they came in.

use serde_json::{Value, json};

use super::{
    formula::parse_formula,
    prepare::run,
    prepare_tests::{Fake, done, input},
};
use crate::intent::read::Gate;

fn tweaked(tweak: fn(&mut Gate)) -> Fake {
    let mut deps = Fake::new();
    deps.tweak = Some(tweak);
    deps
}

fn signals() -> Value {
    json!({ "sub": "web", "block": "admission", "panel": [{ "key": "size", "value": "small" }], "panelLine": "A small one" })
}

fn one(over: &Value) -> Value {
    let mut base = json!({ "raw": "why does the admission page load so slowly", "standard": true, "signals": signals() });
    for (k, v) in over.as_object().unwrap() {
        base[k] = v.clone();
    }
    base
}

#[test]
fn an_unmatched_request_is_the_standard_form_with_the_words_and_the_choices_in_it() {
    let p = done(run(&input(&one(&json!({}))), &Fake::new()));
    let cut = parse_formula(&p.prompt).expect("five headings");
    assert_eq!(cut.bodies[0].trim(), "why does the admission page load so slowly");
    for line in ["- Sub-department: web", "- Block selected: admission", "- Chosen in the panel: A small one (size: small)"] {
        assert_eq!(p.prompt.matches(line).count(), 1, "{line}\n{}", p.prompt);
    }
    assert!(!p.prompt.contains("One line:"), "the department's own hints never reach the agent");
    assert_eq!(p.task.department.sub.as_deref(), Some("web"));
}

#[test]
fn typed_spoken_and_tapped_are_one_request() {
    let ask = |over: &Value| done(run(&input(&one(over)), &Fake::new()));
    let typed = ask(&json!({}));
    for other in [json!({ "source": "voice" }), json!({ "signals": { "sub": "web", "block": "admission", "panel": [{ "key": "size", "value": "small" }], "panelLine": "A small one", "origin": "chip" } })] {
        let p = ask(&other);
        assert_eq!((p.prompt, p.gate.used_dept, p.gate.formula, p.route), (typed.prompt.clone(), typed.gate.used_dept.clone(), typed.gate.formula.clone(), typed.route.clone()));
    }
}

#[test]
fn a_matched_formula_carries_the_choices_too() {
    let deps = tweaked(|g| g.formula = Some("tech.web.fix".to_owned()));
    let p = done(run(&input(&one(&json!({}))), &deps));
    assert!(p.prompt.contains("## Task") && p.prompt.contains("- Block selected: admission"), "{}", p.prompt);
}

#[test]
fn a_request_the_words_moved_does_not_take_the_old_departments_choices() {
    let deps = tweaked(|g| (g.dept, g.used_dept) = (Some("sales".to_owned()), "sales".to_owned()));
    let p = done(run(&input(&one(&json!({}))), &deps));
    assert_eq!(p.department.as_deref(), Some("sales"));
    assert!(!p.prompt.contains("Sub-department") && !p.prompt.contains("size: small"), "{}", p.prompt);
}

#[test]
fn a_greeting_stays_as_it_is_and_a_reply_carries_only_the_panel() {
    let bare = done(run(&input(&json!({ "raw": "hello", "standard": true })), &Fake::new()));
    assert_eq!(bare.prompt, "hello");
    let reply = done(run(&input(&one(&json!({ "mode": "record", "raw": "make it shorter please" }))), &Fake::new()));
    assert!(reply.prompt.starts_with("make it shorter please") && reply.prompt.contains("size: small"));
    assert!(!reply.prompt.contains("## ") && !reply.prompt.contains("admission"), "{}", reply.prompt);
}

#[test]
fn switched_off_the_send_is_what_it_was() {
    let raw = json!({ "raw": "why does the admission page load so slowly" });
    let p = done(run(&input(&raw), &Fake::new()));
    assert!(!p.prompt.contains("## ") && p.prompt.starts_with("why does the admission page"));
}
