use serde_json::{Value, json};

use super::config::{NAME_MAX, TOOL};

pub(super) struct Spec {
    pub(super) name: &'static str,
    pub(super) description: &'static str,
    pub(super) schema: Value,
}

/// The tool list: static, so the proxy needs no round trip to answer `tools/list`.
pub(super) fn all() -> Vec<Spec> {
    vec![Spec {
        name: TOOL,
        description: "Ask the person for a key or token in a private Kun card instead of in chat. The value goes straight to the OS keychain and never comes back to you: the result is only {saved, name, read_with} (a command that reads it) or {declined}. Use it before asking anyone to paste a secret.",
        schema: json!({
            "type": "object",
            "properties": {
                "name": { "type": "string", "maxLength": NAME_MAX, "pattern": "^[A-Za-z0-9._-]+$", "description": "Keychain item name, e.g. OPENAI_API_KEY." },
                "reason": { "type": "string", "description": "One line the person reads: what the key is for." },
                "env": { "type": "string", "description": "Optional: the environment variable the value is meant for." }
            },
            "required": ["name", "reason"],
            "additionalProperties": false
        }),
    }]
}
