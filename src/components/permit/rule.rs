//! What a question is about: the words the card shows, and what "Always" covers. Pure.

use serde_json::Value;

use super::config::SHOWN_MAX;

/// Two words name a command (`git push`, `npm test`) only when nothing can be hidden behind them.
const JOINERS: [char; 12] = [';', '|', '&', '$', '`', '<', '>', '(', ')', '\n', '{', '\\'];

/// Commands whose words say nothing about what they do: "Always" covers the exact text only.
const RUNNERS: [&str; 22] = [
    "sudo", "env", "sh", "bash", "zsh", "eval", "exec", "xargs", "python", "python3", "node", "ruby", "perl", "osascript", "ssh", "rm", "mv", "dd", "chmod", "chown", "find", "curl",
];

/// What "Always" covers for this call, or none when the call was cut on its way here and is not known whole.
pub(super) fn always(tool: &str, input: &Value, cut: bool) -> Option<String> {
    if tool != "Bash" {
        return Some(tool.to_owned());
    }
    if cut {
        return None;
    }
    let command = input["command"].as_str()?.trim();
    let mut words = command.split_whitespace();
    let (first, second) = (words.next()?, words.next());
    // A path, a `FOO=1` prefix and a flag are not a command's name.
    let plain = |w: &str| w.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | ':')) && !w.starts_with('-');
    match second {
        Some(second) if plain(first) && plain(second) && !RUNNERS.contains(&first) && !command.contains(JOINERS) => Some(format!("{first} {second} …")),
        _ => Some(command.to_owned()),
    }
}

fn cut(text: &str, max: usize) -> String {
    let mut end = text.len().min(max);
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    if end < text.len() { format!("{}…", &text[..end]) } else { text.to_owned() }
}

/// What would run or change: the whole command, the lines an edit takes out and puts in, a new file's head, else the
/// arguments. Credentials are taken out.
pub(super) fn detail(input: &Value) -> String {
    let text = |k: &str| input[k].as_str();
    let signed = |sign: char, s: &str| s.lines().map(|l| format!("{sign}{l}")).collect::<Vec<_>>().join("\n");
    let raw = if let Some(c) = text("command") {
        c.to_owned()
    } else if let (Some(old), Some(new)) = (text("old_string"), text("new_string")) {
        format!("{}\n{}", signed('-', old), signed('+', new))
    } else if let Some(c) = text("content") {
        signed('+', c)
    } else {
        serde_json::to_string_pretty(input).unwrap_or_default()
    };
    cut(crate::gate::redact::redact(&raw).0.trim(), SHOWN_MAX)
}

/// The input with every long string cut, and whether one was: what the proxy sends to the app.
pub(super) fn trimmed(input: &Value, max: usize) -> (Value, bool) {
    match input {
        Value::String(s) if s.len() > max => (Value::String(cut(s, max)), true),
        Value::Array(a) => {
            let parts: Vec<_> = a.iter().take(50).map(|v| trimmed(v, max)).collect();
            let was = a.len() > 50 || parts.iter().any(|p| p.1);
            (Value::Array(parts.into_iter().map(|p| p.0).collect()), was)
        }
        Value::Object(o) => {
            let mut was = false;
            let map = o
                .iter()
                .map(|(k, v)| {
                    let (v, c) = trimmed(v, max);
                    was |= c;
                    (k.clone(), v)
                })
                .collect();
            (Value::Object(map), was)
        }
        other => (other.clone(), false),
    }
}
