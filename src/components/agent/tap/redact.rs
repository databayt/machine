//! What may be kept from a recorded exchange. Auth headers go, the CLI's own prompt text and tool descriptions
//! become a length marker, and personal paths become placeholders.

use std::collections::BTreeMap;

use serde_json::Value;

/// Header names that are dropped whole: anything that can carry a credential or identify a session.
const SECRET_WORDS: [&str; 7] = ["auth", "key", "token", "cookie", "secret", "session", "credential"];

pub struct Redactor {
    /// (needle, replacement), longest needle first so `/Users/x/proj` wins over `/Users/x`.
    swaps: Vec<(String, String)>,
}

fn marker(s: &str) -> Value {
    Value::String(format!("<redacted: {} chars>", s.chars().count()))
}

impl Redactor {
    /// `extra` are more needles (the scratch folder, a key) with what replaces each.
    #[must_use]
    pub fn new(extra: &[(String, String)]) -> Self {
        let mut swaps: Vec<(String, String)> = extra.iter().filter(|(n, _)| n.len() > 2).cloned().collect();
        if let Some(home) = dirs::home_dir() {
            let home = home.to_string_lossy().into_owned();
            if let Some(user) = home.rsplit(['/', '\\']).next().filter(|u| u.len() > 2) {
                swaps.push((user.to_owned(), "<USER>".into()));
            }
            swaps.push((home, "<HOME>".into()));
        }
        swaps.sort_by_key(|(n, _)| std::cmp::Reverse(n.len()));
        Self { swaps }
    }

    #[must_use]
    pub fn text(&self, s: &str) -> String {
        self.swaps.iter().fold(s.to_owned(), |acc, (n, r)| acc.replace(n.as_str(), r))
    }

    /// The kept headers (values cleaned) and the names of the dropped ones.
    #[must_use]
    pub fn headers(&self, all: &[(String, String)]) -> (BTreeMap<String, String>, Vec<String>) {
        let mut kept = BTreeMap::new();
        let mut dropped = Vec::new();
        for (k, v) in all {
            let k = k.to_lowercase();
            if SECRET_WORDS.iter().any(|w| k.contains(w)) {
                dropped.push(k);
            } else {
                kept.insert(k, self.text(v));
            }
        }
        dropped.sort();
        (kept, dropped)
    }

    /// A response's headers: only the few that say how the body is framed.
    #[must_use]
    pub fn response_headers(&self, all: &[(String, String)]) -> BTreeMap<String, String> {
        let keep = ["content-type", "cache-control", "transfer-encoding", "x-accel-buffering"];
        all.iter().filter(|(k, _)| keep.contains(&k.to_lowercase().as_str())).map(|(k, v)| (k.to_lowercase(), self.text(v))).collect()
    }

    /// A request body with the CLI's system text and tool descriptions replaced by length markers (the tool names
    /// and input schemas, which are the contract, stay), its injected reminder blocks the same, and every other
    /// string cleaned.
    #[must_use]
    pub fn request(&self, body: &Value) -> Value {
        let mut v = body.clone();
        if let Some(sys) = v.get_mut("system") {
            match sys {
                Value::String(s) => *sys = marker(s),
                Value::Array(blocks) => blocks.iter_mut().for_each(|b| mark_field(b, "text")),
                _ => {}
            }
        }
        if let Some(Value::Array(tools)) = v.get_mut("tools") {
            for t in tools {
                mark_field(t, "description");
            }
        }
        if let Some(meta) = v.get_mut("metadata").and_then(Value::as_object_mut) {
            meta.iter_mut().for_each(|(_, x)| *x = Value::String("<redacted>".into()));
        }
        if let Some(Value::Array(msgs)) = v.get_mut("messages") {
            for m in msgs {
                // A `system`-role message and any injected reminder are the CLI's own prompt text.
                let own = m.get("role").and_then(Value::as_str) == Some("system");
                reminders(m.get_mut("content"), own);
            }
        }
        self.walk(v)
    }

    /// A response body (SSE text) with paths and names cleaned.
    #[must_use]
    pub fn body(&self, s: &str) -> String {
        self.text(s)
    }

    fn walk(&self, v: Value) -> Value {
        match v {
            Value::String(s) => Value::String(self.text(&s)),
            Value::Array(a) => Value::Array(a.into_iter().map(|x| self.walk(x)).collect()),
            Value::Object(o) => Value::Object(o.into_iter().map(|(k, x)| (k, self.walk(x))).collect()),
            other => other,
        }
    }
}

fn mark_field(block: &mut Value, field: &str) {
    if let Some(Value::String(s)) = block.get(field) {
        let m = marker(s);
        block[field] = m;
    }
}

/// With `all`, or where a text holds `<system-reminder>`, the text is the CLI's own (it may hold CLAUDE.md content).
fn reminders(content: Option<&mut Value>, all: bool) {
    let Some(c) = content else { return };
    let ours = |t: &str| all || t.contains("<system-reminder>");
    if let Value::Array(blocks) = c {
        for b in blocks {
            if b.get("text").and_then(Value::as_str).is_some_and(ours) {
                mark_field(b, "text");
            }
        }
    } else if let Some(t) = c.as_str().filter(|t| ours(t)) {
        let m = marker(t);
        *c = m;
    }
}
