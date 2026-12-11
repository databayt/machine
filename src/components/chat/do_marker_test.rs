use super::*;

fn known(id: &str) -> bool {
    matches!(id, "seat.chatgpt.login" | "node")
}

#[test]
fn valid_markers_become_actions_and_leave_the_text() {
    let r = parse("Let me help.\n[[do:fix:node]] [[do:run]]\n[[do:open:settings]]", &known);
    assert_eq!(r.actions, vec![DoAction::Fix { id: "node".into() }, DoAction::Run, DoAction::Open { route: "settings".into() }]);
    assert_eq!(r.prose, "Let me help.");
}

#[test]
fn every_plain_action_parses() {
    let r = parse("[[do:heal]][[do:update-app]][[do:update-engine]]", &known);
    assert_eq!(r.actions, vec![DoAction::Heal, DoAction::UpdateApp, DoAction::UpdateEngine]);
    assert_eq!(parse("[[do:doctor]]", &known).actions, vec![DoAction::Doctor]);
}

#[test]
fn an_unknown_action_is_dropped_and_stripped() {
    let r = parse("Try this [[do:rm:everything]] now", &known);
    assert_eq!(r.actions, vec![]);
    assert_eq!(r.prose, "Try this  now");
}

#[test]
fn an_unknown_step_id_is_dropped_and_stripped() {
    let r = parse("[[do:fix:not-a-step]] ok [[do:fix:seat.chatgpt.login]]", &known);
    assert_eq!(r.actions, vec![DoAction::Fix { id: "seat.chatgpt.login".into() }]);
    assert_eq!(r.prose, "ok");
}

#[test]
fn a_bad_route_is_dropped() {
    for bad in ["/settings", "https://evil.example", "../etc", "terminal", "settings/x", ""] {
        let r = parse(&format!("a [[do:open:{bad}]] b"), &known);
        assert!(r.actions.is_empty(), "{bad}");
        assert!(!r.prose.contains("[[do:"), "{bad}");
    }
}

#[test]
fn an_argument_on_a_plain_action_or_a_missing_one_is_dropped() {
    assert_eq!(parse("[[do:run:now]] [[do:fix]] [[do:open]]", &known).actions, vec![]);
}

#[test]
fn only_three_actions_come_back_and_each_once() {
    let r = parse("[[do:run]][[do:run]][[do:heal]][[do:doctor]][[do:update-app]][[do:update-engine]]", &known);
    assert_eq!(r.actions, vec![DoAction::Run, DoAction::Heal, DoAction::Doctor]);
    assert_eq!(r.prose, "");
}

#[test]
fn text_without_markers_is_untouched_by_the_parse_here_shortcut() {
    let text = "Plain reply.\n\n\n\nWith gaps.  ";
    assert_eq!(parse_here(text), DoMarkers { prose: text.to_owned(), actions: vec![] });
}

#[test]
fn a_marker_cut_off_at_the_end_is_stripped() {
    let r = parse("Do this: [[do:fix:no", &known);
    assert_eq!(r.actions, vec![]);
    assert_eq!(r.prose, "Do this:");
}

#[test]
fn an_unclosed_open_followed_by_more_lines_stays_text() {
    let r = parse("Write [[do: like this\nand go on [[do:run]]", &known);
    assert_eq!(r.actions, vec![DoAction::Run]);
    assert!(r.prose.contains("[[do: like this"));
}

#[test]
fn a_huge_marker_is_not_one() {
    let long = "x".repeat(300);
    let r = parse(&format!("a [[do:fix:{long}]] b [[do:run]]"), &known);
    assert_eq!(r.actions, vec![DoAction::Run]);
}

#[test]
fn the_routes_are_pages_of_the_app() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/app/[lang]");
    for route in SETTINGS_ROUTES {
        assert!(dir.join(route).join("page.tsx").exists(), "{route} is not a page");
    }
}
