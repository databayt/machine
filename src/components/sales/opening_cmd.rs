//! sales — one line a person writes for one school, and the price of its country, from kun's
//! `/api/machine/sales/line-note`. Every computer asks kun, the owner's Mac too: the CRM holds the line.

use std::sync::LazyLock;

use regex::Regex;
use serde_json::{Value, json};

use super::{
    actions::kun,
    parse::{bad, opt_text, parse_json, text_of},
    remote::run,
    types::{OpeningNote, OpeningSaved, SalesError},
    validation::valid_company_id,
};
use crate::network::api::{Api, ApiError};

const PATH: &str = "/api/machine/sales/line-note";
/// The longest line, counted as kun counts it (UTF-16 units).
pub(super) const MAX_LINE: usize = 160;
const UNREADABLE: &str = "kun's answer could not be read";

// `(?-u:\b)` and the spelled-out class keep JavaScript's ASCII meaning of `\b` and `\w`.
static LINK: LazyLock<Option<Regex>> = LazyLock::new(|| Regex::new(r"(?i)https?:|www\.|[A-Za-z0-9_-]+\.(com|org|net|io|me|sd|sa|ae|eg|qa)(?-u:\b)").ok());
static PRICE: LazyLock<Option<Regex>> = LazyLock::new(|| Regex::new(r"(?i)[$€£]|(?-u:\b)(SAR|AED|USD|EGP|SDG|QAR)(?-u:\b)|ريال|دولار|درهم|جنيه").ok());

fn matches(re: &LazyLock<Option<Regex>>, s: &str) -> bool {
    // A pattern that did not build refuses the line rather than letting it through.
    re.as_ref().is_none_or(|r| r.is_match(s))
}

/// Why this line may not go into a message, or `None`. The twin of hogwarts `lineProblem` (src/lib/funnel/personal.ts) and of
/// `opening-pure.ts`.
#[must_use]
pub(super) fn line_problem(text: &str) -> Option<&'static str> {
    let s = text.trim();
    if s.is_empty() {
        None
    } else if s.contains(['\r', '\n']) {
        Some("one line only")
    } else if s.encode_utf16().count() > MAX_LINE {
        Some("over 160 characters")
    } else if matches(&LINK, s) {
        Some("no links")
    } else if s.contains(['{', '}']) {
        Some("no placeholders")
    } else if matches(&PRICE, s) {
        Some("no prices")
    } else {
        None
    }
}

/// kun's answer to the read.
pub(super) fn parse_note(text: &str) -> Result<OpeningNote, SalesError> {
    let v = parse_json(text).filter(|v| v.get("line").is_some_and(Value::is_string)).ok_or_else(|| bad(UNREADABLE))?;
    let price = v.get("price").ok_or_else(|| bad(UNREADABLE))?;
    Ok(OpeningNote {
        available: true,
        line: text_of(&v, "line"),
        by: opt_text(&v, "by").unwrap_or_default(),
        locked: v.get("locked").and_then(Value::as_bool).ok_or_else(|| bad(UNREADABLE))?,
        price_ar: text_of(price, "ar"),
        price_en: text_of(price, "en"),
    })
}

/// kun's answer to a save.
pub(super) fn parse_saved(text: &str) -> Result<OpeningSaved, SalesError> {
    let v = parse_json(text).filter(|v| v.get("line").is_some_and(Value::is_string)).ok_or_else(|| bad(UNREADABLE))?;
    Ok(OpeningSaved { line: text_of(&v, "line"), by: opt_text(&v, "by").unwrap_or_default(), locked: false })
}

/// The `error` code or sentence of a refusal; empty for an answer that is not kun's JSON (a kun without the route).
fn code(body: &str) -> String {
    parse_json(body).map(|v| text_of(&v, "error")).unwrap_or_default()
}

/// What a refused call says to a person.
pub(super) fn refused(e: &ApiError) -> SalesError {
    let ApiError::Status { status, body } = e else { return run(e) };
    let why: String = code(body).chars().take(80).collect();
    SalesError::Run(match (*status, why.as_str()) {
        (400, "") => "kun refused the line".to_owned(),
        (400, w) => format!("kun refused the line: {w}"),
        (404, "" | "Not Found") => "adding a line is not available yet".to_owned(),
        (404, _) => "kun does not know this school".to_owned(),
        (409, _) => "the first message already left, so the line is locked".to_owned(),
        _ => return run(e),
    })
}

/// The school's line and price. A kun without the route answers `available: false`, not an error.
pub(super) async fn note(api: &impl Api, company_id: &str) -> Result<OpeningNote, SalesError> {
    if !valid_company_id(company_id) {
        return Err(bad("not a company id"));
    }
    match api.get(&format!("{PATH}?companyId={company_id}")).await {
        Ok(text) => parse_note(&text),
        Err(ApiError::Status { status: 404, body }) if matches!(code(&body).as_str(), "" | "Not Found") => Ok(OpeningNote::default()),
        Err(e) => Err(refused(&e)),
    }
}

/// Writes the school's line ("" clears it). A locked school comes back as data.
pub(super) async fn save(api: &impl Api, company_id: &str, line: &str) -> Result<OpeningSaved, SalesError> {
    if !valid_company_id(company_id) {
        return Err(bad("not a company id"));
    }
    if let Some(why) = line_problem(line) {
        return Err(bad(why));
    }
    let line = line.trim();
    match api.put(PATH, json!({ "companyId": company_id, "line": line }).to_string()).await {
        Ok(text) => parse_saved(&text),
        Err(ApiError::Status { status: 409, .. }) => Ok(OpeningSaved { locked: true, ..OpeningSaved::default() }),
        Err(e) => Err(refused(&e)),
    }
}

/// `sales_opening` — the line a person wrote for a school and its country's price.
///
/// # Errors
/// For a bad id, or when kun cannot be reached or refuses.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_opening(company_id: String) -> Result<OpeningNote, SalesError> {
    note(&kun()?, &company_id).await
}

/// `sales_opening_save` — writes or clears that line.
///
/// # Errors
/// For a bad id or line, or when kun cannot be reached or refuses.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_opening_save(company_id: String, line: String) -> Result<OpeningSaved, SalesError> {
    save(&kun()?, &company_id, &line).await
}

#[cfg(test)]
#[path = "opening_test.rs"]
mod tests;
