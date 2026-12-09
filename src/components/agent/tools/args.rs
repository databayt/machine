//! Reading a tool's JSON input without panicking: every miss becomes an `is_error` result.

use serde_json::Value;

use crate::agent::tool::ToolOutput;

/// Unwraps an `Ok`, or returns the `ToolOutput` error from the surrounding async block.
macro_rules! tri {
    ($e:expr) => {
        match $e {
            Ok(v) => v,
            Err(out) => return out,
        }
    };
}
pub(crate) use tri;

/// A required string field.
///
/// # Errors
/// A `ToolOutput` error naming the field when it is missing or not a string.
pub fn req_str<'a>(input: &'a Value, key: &str) -> Result<&'a str, ToolOutput> {
    input.get(key).and_then(Value::as_str).ok_or_else(|| ToolOutput::error(format!("`{key}` is required and must be a string")))
}

#[must_use]
pub fn opt_str<'a>(input: &'a Value, key: &str) -> Option<&'a str> {
    input.get(key).and_then(Value::as_str)
}

#[must_use]
pub fn opt_usize(input: &Value, key: &str) -> Option<usize> {
    input.get(key).and_then(Value::as_u64).and_then(|n| usize::try_from(n).ok())
}

#[must_use]
pub fn opt_bool(input: &Value, key: &str) -> Option<bool> {
    input.get(key).and_then(Value::as_bool)
}

/// The text of a result, for tests and previews.
#[must_use]
pub fn text_of(out: &ToolOutput) -> String {
    out.content
        .iter()
        .filter_map(|c| if let crate::agent::model::ResultBlock::Text { text } = c { Some(text.as_str()) } else { None })
        .collect::<Vec<_>>()
        .join("\n")
}
