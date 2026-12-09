//! Windows: the names the agent sees for UI Automation control types, and the actions an element offers.
//! Pure, so the table is tested on every system. Words are lower case and spaced (`text field`, `menu item`),
//! the way the tool asks for them in `app_ax_find(role: ...)`.
#![cfg_attr(not(windows), allow(dead_code, reason = "only the Windows backend reads UI Automation; the tests run everywhere"))]

/// The role of a `UIA_ControlTypeId` (50000 and up). Unknown ids are `element`.
#[must_use]
pub(super) fn role_name(control_type: i32) -> &'static str {
    match control_type {
        50000 => "button",
        50001 => "calendar",
        50002 => "check box",
        50003 => "combo box",
        50004 => "text field",
        50005 => "link",
        50006 => "image",
        50007 => "list item",
        50008 => "list",
        50009 => "menu",
        50010 => "menu bar",
        50011 => "menu item",
        50012 => "progress bar",
        50013 => "radio button",
        50014 => "scroll bar",
        50015 => "slider",
        50016 => "spinner",
        50017 => "status bar",
        50018 => "tab",
        50019 => "tab item",
        50020 => "text",
        50021 => "tool bar",
        50022 => "tool tip",
        50023 => "tree",
        50024 => "tree item",
        50026 => "group",
        50027 => "thumb",
        50028 => "data grid",
        50029 => "data item",
        50030 => "document",
        50031 => "split button",
        50032 => "window",
        50033 => "pane",
        50034 => "header",
        50035 => "header item",
        50036 => "table",
        50037 => "title bar",
        50038 => "separator",
        50040 => "app bar",
        _ => "element",
    }
}

pub(super) const MENU_BAR: i32 = 50010;
pub(super) const MENU_ITEM: i32 = 50011;
pub(super) const MENU: i32 = 50009;
pub(super) const TEXT_FIELD: i32 = 50004;

/// The longest title an element carries to the agent.
pub(super) const TITLE_MAX: usize = 120;

/// A title cut to [`TITLE_MAX`] characters.
#[must_use]
pub(super) fn clip(title: &str) -> String {
    title.chars().take(TITLE_MAX).collect()
}

/// The action names an element offers, from the patterns it supports (one bool each, in this order: invoke,
/// toggle, select, expand/collapse, set value, scroll). The names are the pattern names, easy to read back.
#[must_use]
#[allow(clippy::fn_params_excessive_bools, reason = "one flag per UI Automation pattern, in the order the pattern list reads")]
pub(super) fn action_names(invoke: bool, toggle: bool, select: bool, expand: bool, value: bool, scroll: bool) -> Vec<String> {
    [(invoke, "Invoke"), (toggle, "Toggle"), (select, "Select"), (expand, "ExpandCollapse"), (value, "SetValue"), (scroll, "Scroll")].into_iter().filter(|(on, _)| *on).map(|(_, n)| n.to_owned()).collect()
}

/// Whether the title of an element can stand for its value: never for a password.
#[must_use]
pub(super) fn title_or_value(name: &str, value: &str, password: bool) -> String {
    if !name.is_empty() {
        clip(name)
    } else if password {
        String::new()
    } else {
        clip(value)
    }
}
