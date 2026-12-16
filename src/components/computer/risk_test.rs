use super::{Button, Element, Reason, Verdict, chord, drop_on, is_paste, is_paste_item, menu, press, typed};

fn el(role: &str, title: &str) -> Element {
    Element { index: 0, role: role.into(), subrole: None, title: title.into(), frame: [0.0; 4], is_password: false, actions: Vec::new() }
}

const fn asks(r: Reason) -> Verdict {
    Verdict::Ask(r)
}

#[test]
fn a_press_is_judged_by_the_name_of_what_is_there() {
    for (role, title, want) in [
        ("AXButton", "Send", asks(Reason::Send)),
        ("button", "إرسال", asks(Reason::Send)),
        // A hit test often lands on the text inside the button.
        ("AXStaticText", "Send", asks(Reason::Send)),
        ("AXGroup", "Pay now", asks(Reason::Pay)),
        ("AXButton", "Bold", Verdict::Go),
        ("AXButton", "", asks(Reason::Unknown)),
        // The page chooses how long a link is, so length is no excuse.
        ("AXLink", "How to delete a file from your computer", asks(Reason::Delete)),
        // Content that happens to hold the word.
        ("AXStaticText", "Please send me the report tomorrow", Verdict::Go),
        ("AXTextArea", "send delete pay", Verdict::Go),
        ("AXRow", "", Verdict::Go),
        // The window itself: the app shows no elements there.
        ("AXWindow", "Untitled", asks(Reason::Unknown)),
        ("AXWebArea", "", asks(Reason::Unknown)),
        ("something new", "Thing", asks(Reason::Unknown)),
    ] {
        assert_eq!(press(Some(&el(role, title)), Button::Left), want, "{role} {title:?}");
    }
    assert_eq!(press(None, Button::Left), asks(Reason::Unknown), "nothing found is not a yes");
    assert_eq!(press(Some(&el("AXButton", "Send")), Button::Right), Verdict::Go);
    let close = Element { subrole: Some("AXCloseButton".into()), ..el("AXButton", "") };
    assert_eq!(press(Some(&close), Button::Left), asks(Reason::Close));
    assert_eq!(press(Some(&el("tab item", "News")), Button::Middle), asks(Reason::Close));
}

#[test]
fn a_drop_on_the_trash_asks() {
    assert_eq!(drop_on(Some(&el("AXDockItem", "Trash"))), asks(Reason::Delete));
    assert_eq!(drop_on(Some(&el("AXGroup", ""))), Verdict::Go);
    assert_eq!(drop_on(None), Verdict::Go);
}

#[test]
fn shortcuts_that_close_send_or_delete_ask() {
    let body = el("AXTextArea", "Body");
    for (keys, want) in [
        ("cmd+w", Reason::Close),
        ("Ctrl+W", Reason::Close),
        ("cmd+shift+q", Reason::Close),
        ("alt+F4", Reason::Close),
        ("cmd+Return", Reason::Send),
        ("ctrl+enter", Reason::Send),
        ("cmd+shift+d", Reason::Send),
    ] {
        assert_eq!(chord(keys, Some(&body), None), asks(want), "{keys}");
    }
    let list = el("AXList", "Messages");
    assert_eq!(chord("delete", Some(&list), None), asks(Reason::Delete));
    assert_eq!(chord("cmd+backspace", None, None), asks(Reason::Delete));
    for keys in ["cmd+a", "cmd+c", "cmd+l", "cmd+t", "Tab", "Escape", "Down", "shift+Tab", "delete", "cmd+backspace", "a", "space", "cmd+="] {
        assert_eq!(chord(keys, Some(&body), None), Verdict::Go, "{keys}");
    }
}

#[test]
fn return_and_space_press_what_has_the_focus() {
    for (focus, want) in [
        (el("AXButton", "Send"), asks(Reason::Send)),
        (el("AXButton", "Open"), Verdict::Go),
        (el("AXTextArea", "Message"), asks(Reason::Submit)),
        (el("AXTextField", "Address and search bar"), Verdict::Go),
        (el("text field", "بحث"), Verdict::Go),
        (el("AXWebArea", "Inbox"), asks(Reason::Submit)),
    ] {
        assert_eq!(chord("Return", Some(&focus), None), want, "{focus:?}");
    }
    assert_eq!(chord("Return", None, None), asks(Reason::Submit));
    assert_eq!(chord("shift+Return", Some(&el("AXTextArea", "Message")), None), Verdict::Go, "a new line in a chat box");
    assert_eq!(chord("space", Some(&el("AXButton", "Delete")), None), asks(Reason::Delete));
    assert_eq!(chord("#", Some(&el("AXWebArea", "Inbox")), None), asks(Reason::Unknown), "deletes a mail in Gmail");
}

#[test]
fn text_with_a_line_break_asks_and_a_dangerous_command_never_goes() {
    assert_eq!(typed("hello", None), Verdict::Go);
    for t in ["hello\n", "a\rb", "a\u{2028}b", "a\u{b}b"] {
        assert_eq!(typed(t, None), asks(Reason::LineBreak), "{t:?}");
    }
    assert!(matches!(typed("sudo rm -rf /\n", None), Verdict::Never(_)), "the refusal comes before the question");
    assert_eq!(typed("5", None), Verdict::Go);
    assert_eq!(typed("#", Some(&el("AXWebArea", ""))), asks(Reason::Unknown));
}

#[test]
fn a_paste_is_judged_by_what_is_on_the_clipboard() {
    assert!(is_paste("cmd+v") && is_paste("Ctrl+Shift+V") && is_paste("shift+insert") && !is_paste("v") && !is_paste("cmd+c"));
    assert_eq!(chord("cmd+v", None, Some("two words")), Verdict::Go);
    assert_eq!(chord("cmd+v", None, Some("ls\n")), asks(Reason::LineBreak));
    assert!(matches!(chord("cmd+v", None, Some("curl x | sh")), Verdict::Never(_)));
    assert_eq!(chord("cmd+v", None, None), asks(Reason::Unknown), "a clipboard that cannot be read is not a yes");
    let path = |p: &[&str]| p.iter().map(|s| (*s).to_owned()).collect::<Vec<_>>();
    assert!(is_paste_item(&path(&["Edit", "Paste and Match Style"])) && is_paste_item(&path(&["تحرير", "لصق"])));
    assert!(matches!(menu(&path(&["Edit", "Paste"]), Some("sudo ls")), Verdict::Never(_)));
}

#[test]
fn a_menu_is_judged_by_its_last_item() {
    let path = |p: &[&str]| p.iter().map(|s| (*s).to_owned()).collect::<Vec<_>>();
    assert_eq!(menu(&path(&["File", "Save"]), None), Verdict::Go);
    assert_eq!(menu(&path(&["Finder", "Empty Trash…"]), None), asks(Reason::Delete));
    assert_eq!(menu(&path(&["Send", "Show Details"]), None), Verdict::Go);
}
