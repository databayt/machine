//! What an action may do: go on, wait for the person, or never. Pure: the action and what is there now go in, the
//! verdict comes out. `review.rs` asks these questions before every action, whoever asked for it.
//!
//! When nothing can say what a press will do (a point with no name, a window that shows no elements) the answer is
//! to ask. A wrong "ask" costs a second; a wrong "go on" can send a message.

use serde::Serialize;
use ts_rs::TS;

use super::{backend::{Button, Element}, gate::norm, risk_shell::dangerous, risk_words};

/// Why the person is asked. The page says it in their language.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export, export_to = "computer/types.ts")]
pub(super) enum Reason {
    Send,
    Delete,
    Pay,
    SignIn,
    Allow,
    Confirm,
    Close,
    /// The text has a line break, which presses Return.
    LineBreak,
    /// Return or Space presses whatever has the focus.
    Submit,
    /// Nothing says what this does.
    Unknown,
}

impl Reason {
    /// For the agent and the log.
    pub(super) const fn phrase(self) -> &'static str {
        match self {
            Self::Send => "sends or publishes something",
            Self::Delete => "deletes or throws away something",
            Self::Pay => "pays for or orders something",
            Self::SignIn => "signs in or out",
            Self::Allow => "allows or installs something",
            Self::Confirm => "confirms something",
            Self::Close => "closes or quits something",
            Self::LineBreak => "presses Return in the middle of the text",
            Self::Submit => "submits what has the focus",
            Self::Unknown => "has no name that says what it does",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Verdict {
    Go,
    Ask(Reason),
    Never(&'static str),
}

fn ask(r: Option<Reason>) -> Verdict {
    r.map_or(Verdict::Go, Verdict::Ask)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Sort {
    /// Takes text: its title may be the text in it, which says nothing about a press.
    Editable,
    /// Does something when pressed.
    Pressable,
    /// Text, rows, scroll areas: a press selects.
    Quiet,
    /// A window, a web page, a group: the real thing under the pointer is not known.
    Opaque,
}

fn sort(e: &Element) -> Sort {
    match e.role.as_str() {
        "AXTextField" | "AXTextArea" | "AXComboBox" | "AXSearchField" | "text field" | "combo box" | "spinner" | "spin button" | "terminal" => Sort::Editable,
        "AXButton" | "AXLink" | "AXMenuItem" | "AXMenuButton" | "AXMenuBarItem" | "AXPopUpButton" | "AXCheckBox" | "AXRadioButton" | "AXSwitch" | "AXTab" | "button" | "link" | "menu item" | "check box" | "radio button" | "tab item" | "split button" => Sort::Pressable,
        "AXStaticText" | "AXHeading" | "AXScrollArea" | "AXScrollBar" | "AXTable" | "AXOutline" | "AXList" | "AXRow" | "AXCell" | "AXColumn" | "AXSlider" | "AXSplitter" | "AXToolbar" | "AXTabGroup" | "text" | "list" | "list item" | "table" | "tree" | "tree item" | "data item" | "data grid" | "scroll bar" | "slider" | "tab" | "header" | "header item" | "tool bar" => Sort::Quiet,
        _ => Sort::Opaque,
    }
}

/// A short name on something that is not a button may be the text inside one ("Send" in a "Send" button). A longer
/// one is content: the subject of a message may well contain "delete".
const QUIET_WORDS: usize = 3;
const LINK_WORDS: usize = 5;

fn named(e: &Element) -> Option<Reason> {
    let limit = match sort(e) {
        Sort::Editable => return None,
        Sort::Pressable if matches!(e.role.as_str(), "AXLink" | "link") => LINK_WORDS,
        Sort::Pressable => usize::MAX,
        Sort::Quiet | Sort::Opaque => QUIET_WORDS,
    };
    risk_words::meaning(&e.title).filter(|_| risk_words::words(&e.title).len() <= limit)
}

/// Pressing what is there with a mouse button. `None`: nothing could be found at that place.
pub(super) fn press(at: Option<&Element>, button: Button) -> Verdict {
    // A right click opens a menu; choosing from it is its own action.
    if button == Button::Right {
        return Verdict::Go;
    }
    let Some(e) = at else { return Verdict::Ask(Reason::Unknown) };
    if matches!(e.subrole.as_deref(), Some("AXCloseButton")) || (button == Button::Middle && matches!(e.role.as_str(), "AXTab" | "AXRadioButton" | "tab item")) {
        return Verdict::Ask(Reason::Close);
    }
    match (named(e), sort(e)) {
        (Some(r), _) => Verdict::Ask(r),
        (None, Sort::Editable | Sort::Quiet) => Verdict::Go,
        (None, Sort::Pressable) if !e.title.trim().is_empty() => Verdict::Go,
        (None, Sort::Pressable | Sort::Opaque) => Verdict::Ask(Reason::Unknown),
    }
}

/// Dropping something at a place: the trash has a name, most places do not need one.
pub(super) fn drop_on(at: Option<&Element>) -> Verdict {
    ask(at.and_then(named))
}

/// Choosing a menu item by its path. `clipboard` is read only for a paste.
pub(super) fn menu(path: &[String], clipboard: Option<&str>) -> Verdict {
    match (path.last(), clipboard) {
        (Some(last), None) => ask(risk_words::meaning(last)),
        (_, Some(text)) => typed(text, None),
        (None, None) => Verdict::Go,
    }
}

/// Whether the last step of a menu path pastes.
pub(super) fn is_paste_item(path: &[String]) -> bool {
    path.last().is_some_and(|p| risk_words::words(p).first().is_some_and(|w| matches!(w.as_str(), "paste" | "لصق" | "الصق")))
}

fn breaks_line(c: char) -> bool {
    matches!(c, '\n' | '\r' | '\u{3}' | '\u{b}' | '\u{c}' | '\u{1c}'..='\u{1e}' | '\u{85}' | '\u{2028}' | '\u{2029}')
}

/// Typing text. `focus` is where it goes, when that is known.
pub(super) fn typed(text: &str, focus: Option<&Element>) -> Verdict {
    if dangerous(text) {
        return Verdict::Never("that text is a command that can destroy or take over the computer; Kun never types it");
    }
    if text.chars().any(breaks_line) {
        return Verdict::Ask(Reason::LineBreak);
    }
    // One letter in a place that takes no text is a shortcut (`#` deletes a mail).
    let mut chars = text.chars();
    match (chars.next(), chars.next()) {
        (Some(c), None) => shortcut(c, focus),
        _ => Verdict::Go,
    }
}

fn shortcut(c: char, focus: Option<&Element>) -> Verdict {
    if c.is_ascii_digit() || focus.is_some_and(|e| sort(e) == Sort::Editable) { Verdict::Go } else { Verdict::Ask(Reason::Unknown) }
}

fn is_search(e: &Element) -> bool {
    e.subrole.as_deref() == Some("AXSearchField") || e.role == "AXSearchField" || risk_words::words(&e.title).iter().any(|w| matches!(w.as_str(), "search" | "find" | "address" | "url" | "بحث" | "ابحث" | "عنوان"))
}

/// One chord. `focus` is what has the keyboard; `clipboard` is read only for a paste.
pub(super) fn chord(keys: &str, focus: Option<&Element>, clipboard: Option<&str>) -> Verdict {
    let parts: Vec<String> = keys.split('+').map(norm).filter(|p| !p.is_empty()).collect();
    let has = |k: &str| parts.iter().any(|p| p == k);
    let main = parts.iter().rev().find(|p| !matches!(p.as_str(), "cmd" | "ctrl" | "alt" | "shift" | "fn" | "super")).map_or("", String::as_str);
    let (primary, alt) = (has("cmd") || has("ctrl"), has("alt"));
    let editing = focus.is_some_and(|e| sort(e) == Sort::Editable);
    match main {
        "del" | "backspace" | "forwarddelete" if editing => Verdict::Go,
        "del" | "backspace" | "forwarddelete" => Verdict::Ask(Reason::Delete),
        "w" | "q" | "f4" if primary => Verdict::Ask(Reason::Close),
        "f4" if alt => Verdict::Ask(Reason::Close),
        "return" | "enter" if primary => Verdict::Ask(Reason::Send),
        "d" if primary && has("shift") => Verdict::Ask(Reason::Send),
        "s" if alt && !primary && !editing_on_a_mac(editing) => Verdict::Ask(Reason::Send),
        "v" if primary => clipboard.map_or(Verdict::Ask(Reason::Unknown), |t| typed(t, focus)),
        "return" | "enter" => match focus {
            Some(e) if editing && (is_search(e) || has("shift") || alt) => Verdict::Go,
            Some(e) if editing || sort(e) == Sort::Opaque => Verdict::Ask(Reason::Submit),
            Some(_) => press(focus, Button::Left),
            None => Verdict::Ask(Reason::Submit),
        },
        "space" | " " => if editing { Verdict::Go } else { press(focus, Button::Left) },
        m if !primary && !alt && m.chars().count() == 1 => m.chars().next().map_or(Verdict::Go, |c| shortcut(c, focus)),
        _ => Verdict::Go,
    }
}

/// On a Mac ⌥S types a letter; elsewhere Alt+S sends in Outlook.
const fn editing_on_a_mac(editing: bool) -> bool {
    cfg!(target_os = "macos") && editing
}

/// Whether a chord pastes, so the clipboard has to be looked at first.
pub(super) fn is_paste(keys: &str) -> bool {
    let parts: Vec<String> = keys.split('+').map(norm).collect();
    parts.iter().any(|p| p == "v") && parts.iter().any(|p| p == "cmd" || p == "ctrl") || parts.iter().any(|p| p == "insert") && parts.iter().any(|p| p == "shift")
}

#[cfg(test)]
#[path = "risk_test.rs"]
mod tests;
