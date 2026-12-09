//! The tool list: names, our own descriptions and JSON schemas. The proxy serves it; the executor routes by
//! name; the gate reads `tier` and `mutating`. Background and misc tools are in `tools_app.rs`.

use std::sync::LazyLock;

use serde_json::{Map, Value, json};

/// Which door a tool goes through.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Tier {
    /// Asking for access; the only tools usable before a grant.
    Gate,
    /// The whole screen: needs full control, and the frontmost app must be granted.
    Full,
    /// One granted app, without taking the pointer or the focus.
    Background,
    /// Opening apps and the clipboard.
    Misc,
}

pub(super) struct ToolSpec {
    pub(super) name: &'static str,
    pub(super) tier: Tier,
    /// Changes something, so it carries `action_summary` and lands in the activity log.
    pub(super) mutating: bool,
    pub(super) description: &'static str,
    /// The schema of the arguments (`action_summary` already added for a mutating tool).
    pub(super) schema: Value,
}

pub(super) fn spec(name: &'static str, tier: Tier, mutating: bool, description: &'static str, props: Value, required: &[&str]) -> ToolSpec {
    let mut properties: Map<String, Value> = match props {
        Value::Object(m) => m,
        _ => Map::new(),
    };
    let mut required: Vec<&str> = required.to_vec();
    if mutating {
        properties.insert("action_summary".into(), text("One short sentence for the person: what this does and why. Shown in Kun's activity log."));
        required.push("action_summary");
    }
    let schema = json!({ "type": "object", "properties": properties, "required": required, "additionalProperties": false });
    ToolSpec { name, tier, mutating, description, schema }
}

pub(super) fn text(description: &str) -> Value {
    json!({ "type": "string", "description": description })
}

pub(super) fn number(description: &str) -> Value {
    json!({ "type": "number", "description": description })
}

pub(super) fn flag(description: &str) -> Value {
    json!({ "type": "boolean", "description": description })
}

pub(super) fn pair(description: &str) -> Value {
    json!({ "type": "array", "items": { "type": "number" }, "minItems": 2, "maxItems": 2, "description": description })
}

pub(super) fn region(description: &str) -> Value {
    json!({ "type": "array", "items": { "type": "number" }, "minItems": 4, "maxItems": 4, "description": description })
}

pub(super) fn batch_items(description: &str) -> Value {
    json!({
        "type": "array", "minItems": 1, "description": description,
        "items": { "type": "object", "properties": { "action": text("The tool to run, e.g. left_click.") }, "required": ["action"], "additionalProperties": true }
    })
}

const COORD: &str = "Where, in pixels of your latest screenshot: [x, y].";
const MODS: &str = "Keys held during the click, e.g. \"shift\" or \"cmd+alt\".";

fn click_tool(name: &'static str, what: &'static str) -> ToolSpec {
    spec(name, Tier::Full, true, what, json!({ "coordinate": pair(COORD), "text": text(MODS) }), &["coordinate"])
}

/// Every tool, in the order the agent sees them.
pub(super) fn all() -> &'static [ToolSpec] {
    static ALL: LazyLock<Vec<ToolSpec>> = LazyLock::new(|| {
        let mut v = gate_and_full();
        v.extend(super::tools_app::all());
        v
    });
    &ALL
}

pub(super) fn find(name: &str) -> Option<&'static ToolSpec> {
    all().iter().find(|t| t.name == name)
}

fn gate_and_full() -> Vec<ToolSpec> {
    vec![
        spec(
            "request_access",
            Tier::Gate,
            false,
            "Ask the person for permission to work with some apps. Kun shows a dialog; nothing else works until they allow. Name the apps you need and say why.",
            json!({
                "apps": { "type": "array", "items": { "type": "string" }, "minItems": 1, "description": "App names or bundle ids, e.g. [\"TextEdit\"]." },
                "reason": text("Why you need them, in a sentence the person will read."),
                "clipboardRead": flag("Also ask to read the clipboard."),
                "clipboardWrite": flag("Also ask to write the clipboard."),
                "systemKeyCombos": flag("Also ask to press system shortcuts (quit, switch app, lock).")
            }),
            &["apps", "reason"],
        ),
        spec("list_granted_applications", Tier::Gate, false, "List the apps the person has allowed in this session, and which extras (clipboard, system shortcuts, full control) are on.", json!({}), &[]),
        spec(
            "request_full_control",
            Tier::Gate,
            false,
            "Ask the person to let you use the whole screen with the real pointer and keyboard. Needed for the screenshot, click, type and key tools; the app tools below do not need it.",
            json!({ "reason": text("Why background control is not enough.") }),
            &[],
        ),
        spec("release_full_control", Tier::Gate, false, "Give full control back. Do this when the screen work is done.", json!({}), &[]),
        spec(
            "screenshot",
            Tier::Full,
            false,
            "Take a picture of the screen. Apps the person has not allowed are left out of it. All coordinates you send afterwards are pixels of this picture.",
            json!({}),
            &[],
        ),
        spec("zoom", Tier::Full, false, "Look closer at part of the screen, at full detail. The region is [x0, y0, x1, y1] in pixels of your latest screenshot.", json!({ "region": region("[x0, y0, x1, y1]") }), &["region"]),
        click_tool("left_click", "Click the left button at a point."),
        click_tool("right_click", "Click the right button at a point."),
        click_tool("middle_click", "Click the middle button at a point."),
        click_tool("double_click", "Double-click at a point."),
        click_tool("triple_click", "Triple-click at a point (selects a line or paragraph)."),
        spec(
            "left_click_drag",
            Tier::Full,
            true,
            "Press at a start point, drag, and release at the end point.",
            json!({ "start_coordinate": pair("Where to press. Defaults to where the pointer is."), "coordinate": pair("Where to release.") }),
            &["coordinate"],
        ),
        spec("mouse_move", Tier::Full, true, "Move the pointer to a point without clicking.", json!({ "coordinate": pair(COORD) }), &["coordinate"]),
        spec("left_mouse_down", Tier::Full, true, "Press and hold the left button where the pointer is.", json!({}), &[]),
        spec("left_mouse_up", Tier::Full, true, "Release the left button.", json!({}), &[]),
        spec("type", Tier::Full, true, "Type text with the keyboard into whatever has focus.", json!({ "text": text("The text to type.") }), &["text"]),
        spec(
            "key",
            Tier::Full,
            true,
            "Press a key or a shortcut, e.g. \"Return\", \"cmd+a\", \"ctrl+shift+t\". Separate several presses with spaces.",
            json!({ "text": text("The key or chord."), "repeat": number("How many times (default 1).") }),
            &["text"],
        ),
        spec(
            "hold_key",
            Tier::Full,
            true,
            "Hold a key down for some seconds, then release it.",
            json!({ "text": text("The key or chord."), "duration": number("Seconds, at most 10.") }),
            &["text", "duration"],
        ),
        spec(
            "scroll",
            Tier::Full,
            true,
            "Scroll the screen at a point, in the direction and amount given.",
            json!({
                "coordinate": pair(COORD),
                "scroll_direction": { "type": "string", "enum": ["up", "down", "left", "right"] },
                "scroll_amount": number("Notches to scroll.")
            }),
            &["coordinate", "scroll_direction", "scroll_amount"],
        ),
        spec("cursor_position", Tier::Full, false, "Say where the pointer is, in pixels of your latest screenshot.", json!({}), &[]),
        spec("wait", Tier::Full, false, "Wait before the next step, e.g. for a page to load.", json!({ "duration": number("Seconds, at most 30.") }), &["duration"]),
        spec(
            "switch_display",
            Tier::Full,
            false,
            "List the screens, or choose which one the screenshot tools look at. Take a new screenshot after switching.",
            json!({ "display": text("The screen's id or name. Leave out to list them.") }),
            &[],
        ),
        spec(
            "computer_batch",
            Tier::Full,
            true,
            "Run several screen actions in a row in one call. Each is {\"action\": \"<tool>\", ...its arguments}. Stops at the first refusal, and the app in front is re-checked before every step.",
            json!({ "actions": batch_items("The steps, in order.") }),
            &["actions"],
        ),
    ]
}
