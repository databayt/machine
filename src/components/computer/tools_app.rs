//! The background and misc tools: one granted app at a time, without the pointer or the focus.

use serde_json::{Value, json};

use super::tools::{Tier, ToolSpec, batch_items, number, pair, region, spec, text};

const APP: &str = "The app's name or bundle id (it must be one the person allowed).";
const WIN: &str = "Which window, from app_list_windows. Defaults to the app's main window.";
const POINT: &str = "A point in pixels of your latest app_screenshot of that window: [x, y].";

fn with(mut base: Value, extra: Value) -> Value {
    if let (Some(b), Value::Object(e)) = (base.as_object_mut(), extra) {
        b.extend(e);
    }
    base
}

/// The `app`, `window_id` and where-to-act arguments the click, type and scroll tools share.
fn aim() -> Value {
    json!({
        "app": text(APP),
        "window_id": number(WIN),
        "coordinate": pair(POINT),
        "element_index": number("An element number [N] from app_screenshot or app_ax_find."),
        "target": { "type": "string", "enum": ["focused"], "description": "Act on whatever has the app's keyboard focus." }
    })
}

pub(super) fn all() -> Vec<ToolSpec> {
    vec![
        spec("app_list_windows", Tier::Background, false, "List an allowed app's windows with their ids, titles and positions.", json!({ "app": text(APP) }), &["app"]),
        spec(
            "app_screenshot",
            Tier::Background,
            false,
            "Take a picture of one window of an allowed app, even when it is behind others, plus a numbered list of its buttons, fields and text. The numbers [N] are what element_index takes.",
            json!({ "app": text(APP), "window_id": number(WIN), "scale": number("Shrink factor between 0.1 and 1 (default: fit the picture budget).") }),
            &["app"],
        ),
        spec(
            "app_ax_find",
            Tier::Background,
            false,
            "Search an app window's interface elements by role or by part of the title. Returns their [N] numbers and positions.",
            json!({ "app": text(APP), "role": text("e.g. button, text field, menu item."), "title_contains": text("Part of the visible title."), "window_id": number(WIN) }),
            &["app"],
        ),
        spec(
            "app_click",
            Tier::Background,
            true,
            "Click in an allowed app's window without moving the real pointer or bringing it to the front. Aim with element_index, coordinate, or target \"focused\".",
            with(aim(), json!({ "button": { "type": "string", "enum": ["left", "right", "middle"] }, "count": number("1, 2 or 3 clicks.") })),
            &["app"],
        ),
        spec(
            "app_type",
            Tier::Background,
            true,
            "Type text into an allowed app without bringing it to the front. Aim like app_click; with no aim it goes to the focused element.",
            with(aim(), json!({ "text": text("The text to type.") })),
            &["app", "text"],
        ),
        spec(
            "app_key",
            Tier::Background,
            true,
            "Send a key or shortcut to an allowed app, e.g. \"Return\" or \"cmd+s\".",
            json!({ "app": text(APP), "text": text("The key or chord.") }),
            &["app", "text"],
        ),
        spec(
            "app_scroll",
            Tier::Background,
            true,
            "Scroll inside an allowed app's window.",
            with(aim(), json!({ "scroll_direction": { "type": "string", "enum": ["up", "down", "left", "right"] }, "scroll_amount": number("Notches to scroll.") })),
            &["app", "scroll_direction", "scroll_amount"],
        ),
        spec(
            "app_drag",
            Tier::Background,
            true,
            "Drag inside an allowed app's window, between two points of your latest app_screenshot.",
            json!({ "app": text(APP), "window_id": number(WIN), "start_coordinate": pair(POINT), "coordinate": pair("Where to release.") }),
            &["app", "start_coordinate", "coordinate"],
        ),
        spec(
            "app_menu",
            Tier::Background,
            true,
            "Choose a menu item of an allowed app by its path, e.g. [\"File\", \"Save\"].",
            json!({ "app": text(APP), "path": { "type": "array", "items": { "type": "string" }, "minItems": 1, "description": "Menu, then each submenu, then the item." } }),
            &["app", "path"],
        ),
        spec(
            "app_zoom",
            Tier::Background,
            false,
            "Look closer at part of an app window, at full detail. The region is [x0, y0, x1, y1] in pixels of your latest app_screenshot of that window.",
            json!({ "app": text(APP), "window_id": number(WIN), "region": region("[x0, y0, x1, y1]") }),
            &["app", "region"],
        ),
        spec("app_focus", Tier::Background, true, "Bring an allowed app's window to the front.", json!({ "app": text(APP), "window_id": number(WIN) }), &["app"]),
        spec(
            "app_batch",
            Tier::Background,
            true,
            "Run several app actions in a row on one app. Each is {\"action\": \"app_click\" | \"app_type\" | \"app_key\" | \"app_scroll\" | \"app_drag\" | \"app_menu\", ...arguments without app}.",
            json!({ "app": text(APP), "actions": batch_items("The steps, in order.") }),
            &["app", "actions"],
        ),
        spec("open_application", Tier::Misc, true, "Open an allowed app (starts it if it is not running).", json!({ "app": text(APP) }), &["app"]),
        spec("read_clipboard", Tier::Misc, false, "Read the clipboard text. Only if the person allowed clipboard reading.", json!({}), &[]),
        spec("write_clipboard", Tier::Misc, true, "Put text on the clipboard. Only if the person allowed clipboard writing.", json!({ "text": text("The text.") }), &["text"]),
    ]
}
