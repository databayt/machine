//! The report judge's label for one user report (kun's `checkReport`), as the server and the 2B give it.

use serde::Serialize;
use serde_json::Value;

use super::clip;

/// kun's `REPORT_CLASSES` (`.claude/scripts/lib/local.mjs`).
pub const REPORT_CLASSES: [&str; 7] = ["bug", "support", "feature", "question", "spam", "destructive", "unclear"];

/// A class from `REPORT_CLASSES`, a confidence 0-10, one sentence each way.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Report {
    pub class: String,
    pub confidence: u8,
    pub reason_en: String,
    pub reason_ar: String,
}

/// A label outside the classes, or with a confidence that is not an integer, is refused; a whole number outside 0-10 is clamped
/// (kun's `checkReport`).
#[must_use]
pub fn report_of(v: &Value) -> Option<Report> {
    let class = v["class"].as_str().filter(|c| REPORT_CLASSES.contains(c))?.to_owned();
    let confidence = u8::try_from(v["confidence"].as_i64()?.clamp(0, 10)).ok()?;
    Some(Report { class, confidence, reason_en: clip(v["reason_en"].as_str().unwrap_or(""), 300), reason_ar: clip(v["reason_ar"].as_str().unwrap_or(""), 300) })
}
