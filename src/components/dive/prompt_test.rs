use super::{Scene, items, system, turn};
use crate::dive::line::parse;

#[test]
fn every_example_in_the_prompt_is_a_command() {
    let p = system();
    assert!(!p.contains("MOD"));
    for l in ["open \"Name\"", "click #1", "click 3,4", "type \"text\"", "press return", "menu \"File\" > \"Save\"", "look"] {
        assert!(parse(l).is_ok(), "{l}");
    }
}

#[test]
fn the_list_loses_places_and_empty_holders() {
    let l = "[0] AXWindow/AXStandardWindow \"Untitled\" at (300, 200)\n[1] AXGroup \"\" at (1, 2)\n[2] AXTextArea \"Body at (3)\" at (9, 9)\n[3] AXGroup/AXEmptyGroup \"\"\n[4] AXTextField/AXSecureTextField \"Password\" (password) at (1, 1)\n[5] button \"\"\n... 40 more: narrow it with app_ax_find";
    assert_eq!(items(l), "#0 Window/AXStandardWindow \"Untitled\"\n#2 TextArea \"Body at (3)\"\n#4 TextField/AXSecureTextField \"Password\" (password)\n#5 button \"\"\n... 40 more: narrow it with app_ax_find");
    assert_eq!(items("Nothing matches."), "");
}

#[test]
fn a_turn_says_the_task_once_then_what_happened_and_what_is_there() {
    let s = Scene { app: None, front: Some("Safari".into()), list: String::new() };
    let first = turn(Some(" write hello "), &s, &[]);
    assert!(first.starts_with("Task: write hello\n") && first.contains("open \"Safari\""), "{first}");
    let s = Scene { app: Some("TextEdit".into()), front: None, list: "#2 TextArea \"\"".into() };
    let next = turn(None, &s, &["open \"TextEdit\": done".into()]);
    assert_eq!(next, "Results:\nopen \"TextEdit\": done\n\nYou are working in: TextEdit\n#2 TextArea \"\"");
}
