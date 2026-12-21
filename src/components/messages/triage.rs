//! The mail triage file: what an agent decided about each message of the two mailboxes (a label, whether it needs an answer,
//! the school it is from, whether a draft answer waits). The job writes it on the owner's Mac; this reads it, tolerantly, so
//! the list can show a label and a "Needs an answer" filter. A computer without the file simply has no triage.
//!
//! The file is the writer's, not ours: every field is optional, `camelCase` and `snake_case` both count, the root may be a list or
//! an object that holds one, and an entry that makes no sense is skipped without costing the others.

use std::{fs, io::Read as _, path::Path};

use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

use super::{model::mailbox, parse::bracket};

/// Where the file is, under the home folder.
const TRIAGE_FILE: &str = "hogwarts/scripts/crm/.data/mail-triage.json";
/// The CRM page of a company; the same link the funnel scripts put in their messages.
const CRM_COMPANY: &str = "https://hogwarts.databayt.org/object/company/";
/// A file bigger than this is not read.
const MAX_BYTES: u64 = 8_000_000;
const MAX_ITEMS: usize = 5000;
const MAX_TEXT: usize = 60;
/// A Message-ID is long (Outlook's pass 80 characters) and must match whole; this is a mail header line's limit.
const MAX_ID: usize = 998;
/// Keys a wrapped list may sit under.
const LISTS: [&str; 6] = ["items", "messages", "entries", "threads", "triage", "rows"];

/// What the triage says about one message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "messages/types.ts")]
pub(super) struct TriageItem {
    /// One of the two company mailboxes, as an address.
    pub address: String,
    /// `<id@host>`: how a list row finds its triage. Absent only when the file named a uid alone.
    pub message_id: Option<String>,
    /// The uid the writer saw; only a hint, since a uid belongs to one folder.
    pub uid: Option<u32>,
    pub label: String,
    /// The writer says it needs an answer and nobody has answered it.
    pub needs_answer: bool,
    /// RFC 3339 text as the writer wrote it; the list orders by the message's own date, this is for the filter's order.
    pub received_at: Option<String>,
    /// The company's page in the CRM, only for a well-formed company id.
    pub crm_url: Option<String>,
    /// The state of the draft answer (`ready`, `none`, ...), as the writer named it.
    pub draft: Option<String>,
}

fn pick<'a>(v: &'a Value, keys: &[&str]) -> Option<&'a Value> {
    keys.iter().find_map(|k| v.get(*k)).filter(|x| !x.is_null())
}

fn text(v: &Value, keys: &[&str]) -> Option<String> {
    text_to(v, keys, MAX_TEXT)
}

fn text_to(v: &Value, keys: &[&str], max: usize) -> Option<String> {
    let s: String = pick(v, keys)?.as_str()?.chars().filter(|c| !c.is_control()).collect();
    let s = s.trim();
    (!s.is_empty()).then(|| s.chars().take(max).collect())
}

fn flag(v: &Value, keys: &[&str]) -> Option<bool> {
    match pick(v, keys)? {
        Value::Bool(b) => Some(*b),
        Value::String(s) => match s.trim().to_ascii_lowercase().as_str() {
            "true" | "yes" | "1" => Some(true),
            "false" | "no" | "0" => Some(false),
            _ => None,
        },
        Value::Number(n) => n.as_u64().map(|n| n != 0),
        _ => None,
    }
}

fn uid(v: &Value) -> Option<u32> {
    match pick(v, &["uid", "imapUid", "imap_uid"])? {
        Value::Number(n) => n.as_u64().and_then(|n| u32::try_from(n).ok()),
        Value::String(s) => s.trim().parse().ok(),
        _ => None,
    }
    .filter(|u| *u > 0)
}

/// `sales`, `hi`, `general` or the address itself, as one of the two addresses.
fn address(v: &Value) -> Option<String> {
    let raw = text(v, &["mailbox", "address", "account", "box"])?.to_lowercase();
    let full = match raw.as_str() {
        "sales" => "sales@databayt.org",
        "hi" | "general" | "support" => "hi@databayt.org",
        other => other,
    };
    mailbox(full).ok().map(|m| m.address.to_owned())
}

/// The draft's state: a word, or an object holding one; `true` is a draft that waits.
fn draft_state(v: &Value) -> Option<String> {
    let d = pick(v, &["draft", "draftState", "draft_state", "draftStatus"])?;
    match d {
        Value::Bool(b) => Some(if *b { "ready" } else { "none" }.to_owned()),
        Value::Object(_) => text(d, &["state", "status"]),
        _ => text(v, &["draft", "draftState", "draft_state", "draftStatus"]),
    }
}

/// A company id as Twenty writes it: a UUID (hex and dashes, 36 characters), the sales feature's rule.
fn crm_url(v: &Value) -> Option<String> {
    let id = text(v, &["companyId", "company_id", "company"])?;
    (id.len() == 36 && id.chars().all(|c| c.is_ascii_hexdigit() || c == '-')).then(|| format!("{CRM_COMPANY}{id}"))
}

fn item(v: &Value) -> Option<TriageItem> {
    let address = address(v)?;
    let message_id = text_to(v, &["messageId", "message_id", "msgId", "messageID"], MAX_ID).map(|m| bracket(&m));
    let uid = uid(v);
    if message_id.is_none() && uid.is_none() {
        return None;
    }
    let answered = flag(v, &["answered", "replied"]).unwrap_or(false);
    Some(TriageItem {
        address,
        message_id,
        uid,
        label: text(v, &["label", "category", "class", "kind"]).unwrap_or_default(),
        needs_answer: flag(v, &["needsAnswer", "needs_answer", "needsReply", "needs_reply"]).unwrap_or(false) && !answered,
        received_at: text(v, &["receivedAt", "received_at", "date"]),
        crm_url: crm_url(v),
        draft: draft_state(v),
    })
}

/// The entries of the file's root: a list, an object that holds a list or a keyed object of entries (what the job writes),
/// or an object of entries.
fn entries(root: &Value) -> Vec<&Value> {
    match root {
        Value::Array(a) => a.iter().collect(),
        Value::Object(o) => match LISTS.iter().find_map(|k| o.get(*k)) {
            Some(Value::Array(a)) => a.iter().collect(),
            Some(Value::Object(m)) => m.values().collect(),
            _ => o.values().filter(|v| v.is_object()).collect(),
        },
        _ => Vec::new(),
    }
}

/// The triage in `text`; nothing when it is not JSON.
#[must_use]
pub(super) fn parse(text: &str) -> Vec<TriageItem> {
    let Ok(root) = serde_json::from_str::<Value>(text) else {
        return Vec::new();
    };
    entries(&root).into_iter().take(MAX_ITEMS).filter_map(item).collect()
}

/// The triage in the file at `path`; nothing when it is missing, too big or unreadable.
#[must_use]
pub(super) fn read_at(path: &Path) -> Vec<TriageItem> {
    let Ok(file) = fs::File::open(path) else {
        return Vec::new();
    };
    let mut text = String::new();
    if file.take(MAX_BYTES + 1).read_to_string(&mut text).is_err() || u64::try_from(text.len()).map_or(true, |n| n > MAX_BYTES) {
        return Vec::new();
    }
    parse(&text)
}

/// The triage on this computer.
#[must_use]
pub(super) fn load() -> Vec<TriageItem> {
    dirs::home_dir().map(|h| read_at(&h.join(TRIAGE_FILE))).unwrap_or_default()
}

#[cfg(test)]
#[path = "triage_test.rs"]
mod tests;
