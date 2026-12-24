//! sales — the Queue screen's shapes and the words that reach `scripts/funnel/email-queue.ts`: every argument
//! checked here, the script's one JSON line read here. No name, address or text is ever logged.

use std::path::Path;

use base64::{Engine, engine::general_purpose::STANDARD};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use ts_rs::TS;

use super::{
    parse::bad,
    scripts::{funnel_args, script_answer},
    types::SalesError,
    validation::valid_company_id,
};
use crate::profile;

const SCRIPT: &str = "email-queue";
pub(super) const MAX_SUBJECT: usize = 150;
pub(super) const MAX_BODY: usize = 4000;

/// A `null` from the script reads as the empty value.
fn or_default<'de, D: Deserializer<'de>, T: Deserialize<'de> + Default>(d: D) -> Result<T, D::Error> {
    Ok(Option::<T>::deserialize(d)?.unwrap_or_default())
}

/// One email of the queue.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "sales/email-queue-types.ts")]
#[serde(rename_all = "camelCase")]
#[allow(clippy::struct_excessive_bools)]
pub struct EmailQueueRow {
    /// `hogwarts:<uuid>` or `databayt:<uuid>`.
    pub id: String,
    pub brand: String,
    /// `opener` or `followup`.
    pub kind: String,
    #[serde(default, deserialize_with = "or_default")]
    pub name: String,
    pub to: String,
    #[serde(default, deserialize_with = "or_default")]
    pub subject: String,
    #[serde(default, deserialize_with = "or_default")]
    pub body: String,
    /// `queued`, `held`, `sent`, `failed` or `bounced`.
    pub status: String,
    #[serde(default)]
    pub edited: bool,
    #[serde(default)]
    pub can_edit: bool,
    #[serde(default)]
    pub can_hold: bool,
    #[serde(default)]
    pub can_top: bool,
    #[serde(default, deserialize_with = "or_default")]
    pub note: String,
    #[serde(default)]
    pub sent_at: Option<String>,
}

/// Where one brand's sending stands.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "sales/email-queue-types.ts")]
#[serde(rename_all = "camelCase")]
pub struct EmailQueueBrand {
    pub brand: String,
    /// `None` when the script could not tell.
    #[serde(default)]
    pub on: Option<bool>,
    #[serde(default)]
    pub waiting: u32,
    #[serde(default, deserialize_with = "or_default")]
    pub why: String,
    #[serde(default)]
    pub needs_person: bool,
}

/// The whole queue. `away` says this computer is not the one that sends, so there is nothing to show.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "sales/email-queue-types.ts")]
#[serde(rename_all = "camelCase")]
pub struct EmailQueue {
    #[serde(default)]
    pub away: bool,
    #[serde(default)]
    pub as_of: Option<String>,
    #[serde(default, deserialize_with = "or_default")]
    pub day: String,
    #[serde(default, deserialize_with = "or_default")]
    pub tz: String,
    pub cap: u32,
    pub sent_today: u32,
    pub brands: Vec<EmailQueueBrand>,
    /// In the script's order: waiting in sending order, then held, then sent newest first.
    pub rows: Vec<EmailQueueRow>,
}

fn valid_id(id: &str) -> bool {
    id.split_once(':').is_some_and(|(brand, uuid)| matches!(brand, "hogwarts" | "databayt") && valid_company_id(uuid))
}

/// `... email-queue.ts list`.
pub(super) fn list_args(hogwarts: &Path) -> Vec<String> {
    funnel_args(hogwarts, SCRIPT, &["list".to_owned()])
}

/// `... email-queue.ts <verb> <id> <extra...> --by=<login>`.
fn act_args(hogwarts: &Path, verb: &str, id: &str, extra: Vec<String>, login: &str) -> Result<Vec<String>, SalesError> {
    if !valid_id(id) {
        return Err(bad("not an email id"));
    }
    if !profile::valid_login(login) {
        return Err(bad("this machine has no valid login to change the queue with"));
    }
    let mut rest = vec![verb.to_owned(), id.to_owned()];
    rest.extend(extra);
    rest.push(format!("--by={login}"));
    Ok(funnel_args(hogwarts, SCRIPT, &rest))
}

/// `hold`, `release` or `top` one email.
pub(super) fn move_args(hogwarts: &Path, verb: &str, id: &str, login: &str) -> Result<Vec<String>, SalesError> {
    act_args(hogwarts, verb, id, Vec::new(), login)
}

/// New words for one email; both travel as base64, so no line of them can read as an argument.
pub(super) fn save_args(hogwarts: &Path, id: &str, subject: &str, body: &str, login: &str) -> Result<Vec<String>, SalesError> {
    if subject.trim().is_empty() || subject.chars().count() > MAX_SUBJECT {
        return Err(bad("the subject is empty or longer than 150 characters"));
    }
    if subject.chars().any(|c| c.is_control() || matches!(c, '\u{2028}' | '\u{2029}')) {
        return Err(bad("the subject must be one line"));
    }
    if body.trim().is_empty() || body.chars().count() > MAX_BODY {
        return Err(bad("the email is empty or longer than 4000 characters"));
    }
    if body.contains('\0') {
        return Err(bad("the email has a character that cannot be saved"));
    }
    let words = vec![format!("--subject={}", STANDARD.encode(subject)), format!("--body={}", STANDARD.encode(body))];
    act_args(hogwarts, "save", id, words, login)
}

/// `list`'s one JSON line. A row that cannot be read fails the list: an email must never be left out quietly.
pub(super) fn parse_list(stdout: &str) -> Result<EmailQueue, SalesError> {
    let v = script_answer(stdout, SCRIPT)?;
    let mut queue: EmailQueue = serde_json::from_value(v).map_err(|_| SalesError::Run("the email-queue answer could not be read".to_owned()))?;
    queue.away = false;
    Ok(queue)
}

/// The changed row an act answers with.
pub(super) fn parse_row(stdout: &str) -> Result<EmailQueueRow, SalesError> {
    let mut v = script_answer(stdout, SCRIPT)?;
    let row = v.get_mut("row").map(Value::take).unwrap_or_default();
    serde_json::from_value(row).map_err(|_| SalesError::Run("the email-queue answer could not be read".to_owned()))
}
