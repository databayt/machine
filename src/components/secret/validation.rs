use serde_json::Value;

use super::config::{NAME_MAX, REASON_MAX, VALUE_MAX};

/// A checked `request_secret` call.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Wanted {
    pub(super) name: String,
    pub(super) reason: String,
    pub(super) env: Option<String>,
}

/// A keychain item name: `[A-Za-z0-9._-]`, 1..=64. Nothing else ever reaches `security` or a shell.
pub(super) fn name(s: &str) -> Result<&str, String> {
    let ok = !s.is_empty() && s.len() <= NAME_MAX && s.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'));
    if ok { Ok(s) } else { Err(format!("name must be 1-{NAME_MAX} characters of A-Z a-z 0-9 . _ -")) }
}

/// An environment variable name: `[A-Za-z_][A-Za-z0-9_]*`, at most 64.
pub(super) fn env_name(s: &str) -> Result<&str, String> {
    let mut bytes = s.bytes();
    let first = bytes.next().is_some_and(|b| b.is_ascii_alphabetic() || b == b'_');
    if first && s.len() <= NAME_MAX && bytes.all(|b| b.is_ascii_alphanumeric() || b == b'_') { Ok(s) } else { Err("env must be a variable name like OPENAI_API_KEY".to_owned()) }
}

/// The one line the person reads: whitespace folded, no control characters, at most 240 characters.
pub(super) fn reason(s: &str) -> Result<String, String> {
    let line = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if line.is_empty() {
        return Err("reason is required: one line saying what the key is for".to_owned());
    }
    if line.chars().any(char::is_control) {
        return Err("reason must be plain text".to_owned());
    }
    Ok(line.chars().take(REASON_MAX).collect())
}

/// What a person typed. A line break would end a `security -i` command line, so control characters are refused.
pub(super) fn value(s: &str) -> Result<(), String> {
    if s.is_empty() {
        return Err("the value is empty".to_owned());
    }
    if s.len() > VALUE_MAX {
        return Err(format!("the value is longer than {VALUE_MAX} bytes"));
    }
    if s.chars().any(char::is_control) {
        return Err("the value has a line break or control character".to_owned());
    }
    Ok(())
}

pub(super) fn wanted(args: &Value) -> Result<Wanted, String> {
    let text = |key: &str| match args.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) => Ok(Some(s.as_str())),
        Some(_) => Err(format!("{key} must be a string")),
    };
    let name = name(text("name")?.ok_or("name is required")?)?.to_owned();
    let reason = reason(text("reason")?.ok_or("reason is required")?)?;
    let env = text("env")?.map(|e| env_name(e).map(str::to_owned)).transpose()?;
    Ok(Wanted { name, reason, env })
}
