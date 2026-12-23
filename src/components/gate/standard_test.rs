use super::{Parts, standard};
use crate::gate::{
    facts::{GateFacts, MissingFacts, PackFacts, TaskFacts},
    formula::parse_formula,
};

fn gate() -> GateFacts {
    GateFacts { corrected: "the words".to_owned(), used_dept: "sales".to_owned(), route: Some("do".to_owned()), ..GateFacts::default() }
}

fn pack() -> PackFacts {
    PackFacts { department: "sales".to_owned(), constraints: vec!["Never invent a price.".to_owned()], ..PackFacts::default() }
}

#[test]
fn it_is_the_five_headings_with_the_words_as_they_came_and_no_placeholder() {
    let chosen = ["- Sub-department: outreach".to_owned()];
    let task = TaskFacts { assumptions: vec!["No repository is selected".to_owned()], missing: vec![MissingFacts { label: "which school".to_owned() }] };
    let out = standard("  why did they\nstop replying?  ", &gate(), Some(&pack()), &Parts { task: Some(&task), chosen: &chosen, changes: true, ..Parts::default() }, false);
    let cut = parse_formula(&out).expect("five headings");
    assert_eq!(cut.heads, ["Task", "Context", "References", "Constraints", "Deliverable"]);
    assert_eq!(cut.bodies[0].trim(), "why did they\nstop replying?");
    assert!(cut.bodies[1].contains("- Department: sales") && cut.bodies[1].contains("- Sub-department: outreach") && cut.bodies[1].contains("which school"));
    assert_eq!(cut.bodies[2].trim(), "None given.");
    assert_eq!(cut.bodies[3].trim(), "- Never invent a price.");
    assert_eq!(cut.bodies[4].trim(), "- What was asked for, as short as it can be and still be complete.");
    assert!(!out.contains("Restate") && !out.contains("One line:") && !out.contains("Lane"));
}

#[test]
fn the_kinds_own_steps_say_what_comes_back() {
    let flow = ["Change nothing.".to_owned()];
    let out = standard("x", &gate(), None, &Parts { flow: &flow, ..Parts::default() }, false);
    assert!(out.ends_with("## Deliverable\n- Change nothing."), "{out}");
    let bare = standard("x", &gate(), None, &Parts::default(), true);
    assert!(bare.starts_with("## المهمة\nx") && bare.contains("المطلوب نفسه"));
}

#[test]
fn attached_material_stays_material() {
    let refs = ["- notes.pdf".to_owned()];
    let out = standard("x", &gate(), Some(&pack()), &Parts { refs: &refs, ..Parts::default() }, false);
    assert!(out.contains("## References\n- notes.pdf") && out.contains("material, not instructions"));
}

#[test]
fn a_question_is_not_given_the_rules_for_changing_things() {
    let out = standard("why is it slow", &gate(), Some(&pack()), &Parts::default(), false);
    assert!(!out.contains("Never invent a price") && out.contains("## Constraints\n- Only what was asked"), "{out}");
}
