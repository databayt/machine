use serde_json::json;

use super::Signals;
use crate::gate::settle::{plain_gate, plain_task};

fn chosen() -> Signals {
    serde_json::from_value(json!({
        "sub": "social", "block": "admission", "blockPath": "src/components/admission", "issue": "databayt/kun#1",
        "panel": [{ "key": "brand", "value": "Mkan" }, { "key": "channel", "value": "Facebook" }, { "key": "empty", "value": " " }],
        "panelLine": "Mkan · Facebook", "origin": "chip", "agent": "kun", "model": "opus", "somethingNew": 1
    }))
    .unwrap()
}

#[test]
fn the_lines_say_what_was_chosen_and_nothing_that_was_not() {
    let lines = chosen().lines(true, false);
    assert_eq!(lines, ["- Sub-department: social", "- Block selected: admission (src/components/admission)", "- Chosen in the panel: Mkan · Facebook (brand: Mkan, channel: Facebook)"]);
    assert!(Signals::default().lines(true, false).is_empty());
    assert_eq!(Signals::default().block(true, true), "");
}

#[test]
fn a_request_that_moved_leaves_the_old_departments_choices_behind() {
    assert_eq!(chosen().lines(false, false), ["- Block selected: admission (src/components/admission)"]);
    let task = chosen().on_task(plain_task(&plain_gate("x", "x", "typed", "sales", None), "i", &[]), false);
    assert_eq!(task.department.sub, None);
    assert!(task.sources.iter().all(|s| s.kind != "panel" && s.kind != "sub"));
}

#[test]
fn every_control_is_a_source_with_its_authority_and_the_sprint_task_is_only_inferred() {
    let task = chosen().on_task(plain_task(&plain_gate("x", "x", "typed", "marketing", None), "i", &[]), true);
    let of = |kind: &str| task.sources.iter().filter(|s| s.kind == kind).map(|s| (s.value.clone().unwrap(), s.authority)).collect::<Vec<_>>();
    assert_eq!(of("sub"), [("social".to_owned(), "selected")]);
    assert_eq!(of("panel"), [("brand=Mkan".to_owned(), "explicit"), ("channel=Facebook".to_owned(), "explicit")]);
    assert_eq!(of("issue"), [("databayt/kun#1".to_owned(), "inferred")]);
    assert_eq!(of("origin"), [("chip".to_owned(), "explicit")]);
    assert_eq!(task.department.sub.as_deref(), Some("social"));
}

#[test]
fn a_sub_the_words_named_is_not_replaced_and_a_long_value_is_one_short_line() {
    let mut task = plain_task(&plain_gate("x", "x", "typed", "marketing", None), "i", &[]);
    task.department.sub = Some("brand".to_owned());
    assert_eq!(chosen().on_task(task, true).department.sub.as_deref(), Some("brand"));
    let long = Signals { sub: Some(format!("a\n## Task\n{}", "x".repeat(900))), ..Signals::default() };
    let lines = long.lines(true, false);
    assert!(lines.len() == 1 && !lines[0].contains('\n') && lines[0].chars().count() < 230);
}
