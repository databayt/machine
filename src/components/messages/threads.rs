//! Conversations: the rows of a list grouped by who answered whom, newest first. Moved from the page (`pure.ts`);
//! `threads.fixture.json` holds what the page's version answered for each case, and the test makes this one answer the same.

use std::{collections::HashMap, sync::LazyLock};

use regex::Regex;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::{
    model::MailSummary,
    text::{JS_SPACE, collapse_space, js_trim},
};

/// A message row that remembers its mailbox and folder, so the reader acts on the right box.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "messages/types.ts")]
pub(super) struct MailRow {
    #[serde(flatten)]
    pub summary: MailSummary,
    pub address: String,
    pub folder: String,
}

/// One conversation. `items` are newest first and `latest` is the first of them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "messages/types.ts")]
pub(super) struct Thread {
    /// Stable for the list: the newest message's uid.
    pub key: u32,
    pub items: Vec<MailRow>,
    pub latest: MailRow,
    pub unread: u32,
    pub has_attachments: bool,
}

static PREFIX: LazyLock<Regex> = LazyLock::new(|| {
    // `\d` is ASCII on the page, so it is here; the space class is the page's too.
    Regex::new(&format!(r"(?i)^[{JS_SPACE}]*(?:re|fwd?|fw|رد|ردّ|رد على|إعادة توجيه|اعادة توجيه)[{JS_SPACE}]*(?:\[[0-9]+\])?[{JS_SPACE}]*[:：][{JS_SPACE}]*"))
        .expect("the prefix pattern is valid")
});

/// A subject without its reply and forward prefixes (Re:, Fwd:, ردّ:, إعادة توجيه:), lower-cased, spaces collapsed.
#[must_use]
pub(super) fn normalize_subject(subject: &str) -> String {
    let mut s = js_trim(subject).to_owned();
    loop {
        let next = PREFIX.replace(&s, "").into_owned();
        if next == s {
            break;
        }
        s = next;
    }
    js_trim(&collapse_space(&s)).to_lowercase()
}

/// True when the subject starts with a reply or forward prefix.
#[must_use]
pub(super) fn has_reply_prefix(subject: &str) -> bool {
    normalize_subject(subject) != js_trim(&collapse_space(subject)).to_lowercase()
}

/// The message's moment in milliseconds; 0 when it has none or it cannot be read.
fn stamp(m: &MailSummary) -> i64 {
    m.date
        .as_deref()
        .and_then(|d| mailcraft_time::iso_to_timestamp(d, 0))
        .map_or(0, |s| s.saturating_mul(1000))
}

pub(super) fn newest_first(a: &MailSummary, b: &MailSummary) -> std::cmp::Ordering {
    stamp(b).cmp(&stamp(a)).then_with(|| b.uid.cmp(&a.uid))
}

fn blank(s: Option<&String>) -> bool {
    s.is_none_or(String::is_empty)
}

fn find(parent: &mut [usize], mut i: usize) -> usize {
    while parent[i] != i {
        parent[i] = parent[parent[i]];
        i = parent[i];
    }
    i
}

fn union(parent: &mut [usize], a: usize, b: usize) {
    let (ra, rb) = (find(parent, a), find(parent, b));
    if ra != rb {
        parent[ra.max(rb)] = ra.min(rb);
    }
}

/// Groups messages into conversations: two messages are one when one's Message-ID is the other's In-Reply-To or in its
/// References (a chain joins everything it touches). A reply that lost its headers (its subject starts with `Re:`/`Fwd:` and it
/// names no parent) joins the messages with the same normalized subject. Newest conversation first.
#[must_use]
pub(super) fn threads(rows: &[MailRow]) -> Vec<Thread> {
    let mut parent: Vec<usize> = (0..rows.len()).collect();
    let mut by_id: HashMap<&str, usize> = HashMap::new();
    for (i, r) in rows.iter().enumerate() {
        let m = &r.summary;
        let ids = m.message_id.iter().chain(m.in_reply_to.iter()).chain(m.references.iter());
        for id in ids.filter(|x| !x.is_empty()) {
            match by_id.get(id.as_str()) {
                Some(&seen) => union(&mut parent, i, seen),
                None => {
                    by_id.insert(id, i);
                }
            }
        }
    }
    let mut by_subject: HashMap<String, usize> = HashMap::new();
    for (i, r) in rows.iter().enumerate() {
        let m = &r.summary;
        let key = normalize_subject(&m.subject);
        if key.is_empty() {
            continue;
        }
        match by_subject.get(&key) {
            None => {
                by_subject.insert(key, i);
            }
            Some(&first) => {
                let f = &rows[first].summary;
                let headerless = |x: &MailSummary| has_reply_prefix(&x.subject) && blank(x.in_reply_to.as_ref()) && x.references.is_empty();
                if headerless(m) || headerless(f) {
                    union(&mut parent, i, first);
                }
            }
        }
    }
    // Groups in the order their first message appears.
    let mut order: Vec<usize> = Vec::new();
    let mut groups: HashMap<usize, Vec<&MailRow>> = HashMap::new();
    for (i, r) in rows.iter().enumerate() {
        let root = find(&mut parent, i);
        groups
            .entry(root)
            .or_insert_with(|| {
                order.push(root);
                Vec::new()
            })
            .push(r);
    }
    let mut out: Vec<Thread> = order
        .into_iter()
        .filter_map(|root| groups.remove(&root))
        .map(|mut g| {
            g.sort_by(|a, b| newest_first(&a.summary, &b.summary));
            let items: Vec<MailRow> = g.into_iter().cloned().collect();
            Thread {
                key: items[0].summary.uid,
                latest: items[0].clone(),
                unread: u32::try_from(items.iter().filter(|m| !m.summary.seen).count()).unwrap_or(u32::MAX),
                has_attachments: items.iter().any(|m| m.summary.has_attachments),
                items,
            }
        })
        .collect();
    out.sort_by(|a, b| newest_first(&a.latest.summary, &b.latest.summary));
    out
}

/// Conversations of merged rows: grouped within a folder of a mailbox (uids repeat across mailboxes), newest first, a tie in
/// time and uid going to the address.
#[must_use]
pub(super) fn threads_across(rows: &[MailRow]) -> Vec<Thread> {
    let mut order: Vec<(&str, &str)> = Vec::new();
    let mut by_box: HashMap<(&str, &str), Vec<MailRow>> = HashMap::new();
    for r in rows {
        let key = (r.address.as_str(), r.folder.as_str());
        by_box
            .entry(key)
            .or_insert_with(|| {
                order.push(key);
                Vec::new()
            })
            .push(r.clone());
    }
    let mut out: Vec<Thread> = order.into_iter().filter_map(|k| by_box.remove(&k)).flat_map(|g| threads(&g)).collect();
    out.sort_by(|a, b| newest_first(&a.latest.summary, &b.latest.summary).then_with(|| a.latest.address.cmp(&b.latest.address)));
    out
}

#[cfg(test)]
#[path = "threads_test.rs"]
mod tests;
