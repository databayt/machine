//! From a command to the tool that does it. Every tool goes through the rules in `computer/`.

use serde_json::{Value, json};

use super::line::{Line, Spot};

fn aim(args: &mut Value, spot: Spot) {
    match spot {
        Spot::Item(n) => args["element_index"] = json!(n),
        Spot::At(x, y) => args["coordinate"] = json!([x, y]),
        Spot::Focus => {}
    }
}

/// The tool and its arguments, for the commands that are one action in one app. The window is the one the planner's
/// numbers are from.
pub(super) fn call(line: &Line, app: &str, window: Option<u64>) -> Option<(&'static str, Value)> {
    let (tool, mut args, spot) = match line {
        Line::Click { spot, button, count } => ("app_click", json!({ "button": button, "count": count }), *spot),
        Line::Type { spot, text } => ("app_type", json!({ "text": text }), *spot),
        Line::Press(keys) => ("app_key", json!({ "text": keys }), Spot::Focus),
        Line::Menu(path) => ("app_menu", json!({ "path": path }), Spot::Focus),
        Line::Scroll { direction, amount, spot } => ("app_scroll", json!({ "scroll_direction": direction, "scroll_amount": amount }), *spot),
        _ => return None,
    };
    aim(&mut args, spot);
    args["app"] = json!(app);
    if let Some(w) = window.filter(|_| !matches!(line, Line::Press(_) | Line::Menu(_))) {
        args["window_id"] = json!(w);
    }
    args["action_summary"] = json!(say(line));
    Some((tool, args))
}

/// The command as the person and the log read it.
pub(super) fn say(line: &Line) -> String {
    let at = |s: &Spot| match s {
        Spot::Item(n) => format!(" #{n}"),
        Spot::At(x, y) => format!(" {x},{y}"),
        Spot::Focus => String::new(),
    };
    match line {
        Line::Open(name) => format!("open \"{name}\""),
        Line::Click { spot, .. } => format!("click{}", at(spot)),
        // The text itself stays out of the log: it may be private.
        Line::Type { spot, text } => format!("type{} ({} letters)", at(spot), text.chars().count()),
        Line::Press(keys) => format!("press {keys}"),
        Line::Menu(path) => format!("menu {}", path.join(" > ")),
        Line::Scroll { direction, .. } => format!("scroll {direction}"),
        Line::Wait(ms) => format!("wait {ms}"),
        Line::Look => "look".to_owned(),
        Line::Find(t) => format!("find \"{t}\""),
        Line::Say(t) | Line::Done(t) | Line::Fail(t) => t.clone(),
    }
}
