//! The compose form's starting point for a reply, a reply to all and a forward: who it goes to, its subject and the original
//! quoted. Moved from the page (`pure.ts`); `drafts.fixture.json` holds what its version answered. The one thing the page still
//! brings is `stamp`, the message's date in the viewer's own zone and language (`Intl`), which a draft quotes as it reads there.

use std::{collections::HashSet, sync::LazyLock};

use regex::Regex;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::{
    model::Party,
    text::{JS_SPACE, js_trim},
};

/// What the compose form starts with.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "messages/types.ts")]
pub(super) struct Draft {
    pub to: String,
    pub subject: String,
    pub body: String,
    /// Reply all keeps the others on copy.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub cc: Option<String>,
}

/// Which draft the reader asks for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "messages/types.ts", rename_all = "camelCase")]
pub(super) enum DraftKind {
    Reply,
    ReplyAll,
    Forward,
}

/// The open message, as much of it as a draft quotes (the page sends the whole `MailMessage`; the rest is ignored).
#[derive(Debug, Clone, Deserialize)]
pub(super) struct Quoted {
    pub from: Party,
    #[serde(default)]
    pub to: Vec<Party>,
    #[serde(default)]
    pub cc: Vec<Party>,
    pub subject: String,
    pub body: String,
}

static FORWARDED: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"(?i)^(?:fwd?|fw)[{JS_SPACE}]*:")).expect("the forward pattern is valid"));

/// `Re: subject`, once.
#[must_use]
pub(super) fn reply_subject(subject: &str) -> String {
    let s = js_trim(subject);
    if s.get(..3).is_some_and(|p| p.eq_ignore_ascii_case("re:")) {
        return s.to_owned();
    }
    js_trim(&format!("Re: {s}")).to_owned()
}

/// `Fwd: subject`, once.
#[must_use]
pub(super) fn forward_subject(subject: &str) -> String {
    let s = js_trim(subject);
    if FORWARDED.is_match(s) {
        return s.to_owned();
    }
    js_trim(&format!("Fwd: {s}")).to_owned()
}

fn party(p: &Party) -> String {
    let name = js_trim(&p.name);
    if name.is_empty() { p.addr.clone() } else { format!("{name} <{}>", p.addr) }
}

/// The reply form's starting point: to the sender, "Re:" subject, the original quoted.
fn reply(m: &Quoted, stamp: &str) -> Draft {
    let quoted = m.body.split('\n').map(|l| format!("> {l}")).collect::<Vec<_>>().join("\n");
    let who = if m.from.name.is_empty() { &m.from.addr } else { &m.from.name };
    let wrote = format!("{who} wrote");
    let head = [stamp, wrote.as_str()].into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join(", ");
    Draft { to: m.from.addr.clone(), subject: reply_subject(&m.subject), body: format!("\n\n{head}:\n{quoted}"), cc: None }
}

/// Reply to everyone: the sender in To, the other recipients on Cc, never the own address and never twice.
fn reply_all(m: &Quoted, own: &str, stamp: &str) -> Draft {
    let me = js_trim(own).to_lowercase();
    let mut seen: HashSet<String> = HashSet::from([me.clone()]);
    let mut pick = |list: Vec<&str>| -> Vec<String> {
        list.into_iter()
            .filter(|a| {
                let k = js_trim(a).to_lowercase();
                !k.is_empty() && seen.insert(k)
            })
            .map(str::to_owned)
            .collect()
    };
    let from_me = js_trim(&m.from.addr).to_lowercase() == me;
    let to = pick(if from_me { m.to.iter().map(|p| p.addr.as_str()).collect() } else { vec![m.from.addr.as_str()] });
    let cc = pick((if from_me { Vec::new() } else { m.to.iter().map(|p| p.addr.as_str()).collect() }).into_iter().chain(m.cc.iter().map(|p| p.addr.as_str())).collect());
    Draft { to: to.join(", "), cc: Some(cc.join(", ")), ..reply(m, stamp) }
}

/// The forward form: nobody in To, "Fwd:" subject, a quoted header (From, Date, Subject, To, Cc) and the original text.
fn forward(m: &Quoted, stamp: &str) -> Draft {
    let mut lines = vec!["---------- Forwarded message ----------".to_owned(), format!("From: {}", party(&m.from))];
    if !stamp.is_empty() {
        lines.push(format!("Date: {stamp}"));
    }
    lines.push(format!("Subject: {}", m.subject));
    if !m.to.is_empty() {
        lines.push(format!("To: {}", m.to.iter().map(party).collect::<Vec<_>>().join(", ")));
    }
    if !m.cc.is_empty() {
        lines.push(format!("Cc: {}", m.cc.iter().map(party).collect::<Vec<_>>().join(", ")));
    }
    Draft { to: String::new(), subject: forward_subject(&m.subject), body: format!("\n\n{}\n\n{}", lines.join("\n"), m.body), cc: None }
}

/// The draft of `kind` for the open message. `own` is the mailbox it is answered from; `stamp` its date as the viewer reads it.
#[must_use]
pub(super) fn draft_of(kind: DraftKind, m: &Quoted, own: &str, stamp: &str) -> Draft {
    match kind {
        DraftKind::Reply => reply(m, stamp),
        DraftKind::ReplyAll => reply_all(m, own, stamp),
        DraftKind::Forward => forward(m, stamp),
    }
}

#[cfg(test)]
#[path = "drafts_test.rs"]
mod tests;
