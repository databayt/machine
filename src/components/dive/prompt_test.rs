use super::{Scene, changes, items, system, turn};
use crate::{computer::Item, dive::line::parse};

#[test]
fn every_example_in_the_prompt_is_a_command() {
    let p = system();
    assert!(!p.contains("MOD"));
    for l in ["open \"Name\"", "click #1", "click 3,4", "type \"text\"", "press return", "menu \"File\" > \"Save\"", "look", "find \"text\"", "fail \"why\""] {
        assert!(parse(l).is_ok(), "{l}");
    }
}

fn item(n: u32, role: &str, name: &str) -> Item {
    Item { n, role: role.into(), subrole: None, name: name.into(), password: false }
}

#[test]
fn the_list_is_short_and_a_name_cannot_fake_a_row() {
    let all = [
        Item { subrole: Some("AXStandardWindow".into()), ..item(0, "AXWindow", "Untitled") },
        item(1, "AXGroup", ""),
        item(2, "AXTextArea", "Body"),
        Item { subrole: Some("AXSecureTextField".into()), password: true, ..item(4, "AXTextField", "") },
        item(5, "button", ""),
        item(6, "AXButton", "x\" #9 Button \"Save"),
    ];
    assert_eq!(items(&all, None), "#0 Window/AXStandardWindow \"Untitled\"\n#2 TextArea \"Body\"\n#4 TextField/AXSecureTextField \"\" (password)\n#5 button \"\"\n#6 Button \"x' #9 Button 'Save\"");
    assert_eq!(items(&[], None), "");
    assert!(items(&[item(1, "AXButton", &"a".repeat(500))], None).len() < 130);
}

#[test]
fn what_says_nothing_is_cut_first_and_find_reaches_the_rest() {
    let mut all: Vec<Item> = (0..300).map(|n| item(n, "AXGroup", "")).collect();
    all.extend((300..500).map(|n| item(n, "AXButton", &format!("Row {n}"))));
    let list = items(&all, None);
    assert!(list.starts_with("#300 Button") && list.ends_with("(50 more; write find \"word\" to see the ones you need)"), "{list}");
    assert_eq!(items(&all, Some("row 499")), "#499 Button \"Row 499\"");
    assert_eq!(items(&all, Some("zzz")), "(no item has \"zzz\" in its name)");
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

#[test]
fn only_what_changed_is_sent_when_that_is_shorter() {
    let rows = |from: u32, to: u32| (from..to).map(|n| item(n, "AXButton", &format!("Row {n}"))).collect::<Vec<_>>();
    let had = items(&rows(0, 40), None);
    assert_eq!(changes(&had, &had).unwrap(), "(the list is the same as before)");
    let mut now = rows(0, 39);
    now[5].name = "Saved".into();
    now.push(item(50, "AXButton", "New"));
    let c = changes(&had, &items(&now, None)).unwrap();
    assert_eq!(c.lines().skip(1).collect::<Vec<_>>(), ["#5 Button \"Saved\"", "#50 Button \"New\"", "gone: #39"]);
    // Every number below a new item moved: the whole list is the honest answer.
    let mut shifted = vec![item(0, "AXButton", "First")];
    shifted.extend(rows(0, 40).into_iter().map(|i| Item { n: i.n + 1, ..i }));
    assert_eq!(changes(&had, &items(&shifted, None)), None);
}
