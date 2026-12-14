//! sales — linking a `WhatsApp` number to the line: what may be asked, and the answer rebuilt field by field. The number is
//! sent to kun and dropped: never stored, logged or put in an event.

use serde::Serialize;
use serde_json::{Value, json};
use ts_rs::TS;

use super::{
    parse::{bad, parse_json, text_of},
    types::SalesError,
};

const MAX_QR: usize = 40_000;

/// Whether a number is linked to the line, and while linking the code to type or the QR to scan.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct LinePair {
    /// `open` (linked), `close`, `connecting`, `missing` or `unknown`.
    pub state: String,
    /// Eight characters typed on the phone, or empty.
    pub code: String,
    /// A `data:image/...` URL, or empty.
    pub qr: String,
}

/// The body of a link request: nothing for a QR, or the phone's number (international digits) for a typed code.
///
/// # Errors
/// When what was typed is not an international number.
pub fn pair_body(number: Option<&str>) -> Result<Value, SalesError> {
    let Some(typed) = number.map(str::trim).filter(|n| !n.is_empty()) else { return Ok(json!({})) };
    let plain: String = typed.chars().filter(|c| !matches!(c, ' ' | '-' | '(' | ')' | '+')).collect();
    let digits = plain.strip_prefix("00").unwrap_or(&plain);
    let ok = (8..=15).contains(&digits.len()) && digits.bytes().all(|b| b.is_ascii_digit()) && !digits.starts_with('0');
    if ok { Ok(json!({ "number": digits })) } else { Err(bad("write the number with its country code")) }
}

/// The answer out of kun's `{ "pair": {...} }`; anything unreadable is `unknown` with nothing to show.
#[must_use]
pub fn parse_pair(text: &str) -> LinePair {
    let v = parse_json(text).unwrap_or_default();
    let p = v.get("pair").unwrap_or(&v);
    let state = text_of(p, "state");
    let code = text_of(p, "code");
    let qr = text_of(p, "qr");
    LinePair {
        state: if matches!(state.as_str(), "open" | "close" | "connecting" | "missing") { state } else { "unknown".to_owned() },
        code: if code.len() == 8 && code.bytes().all(|b| b.is_ascii_alphanumeric()) { code } else { String::new() },
        qr: if qr.len() <= MAX_QR && qr.starts_with("data:image/") { qr } else { String::new() },
    }
}

#[cfg(test)]
#[path = "pair_test.rs"]
mod tests;
