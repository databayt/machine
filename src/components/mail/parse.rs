//! Raw RFC 822 bytes → the page's shapes. Pure: no network, no store, nothing logged.

use mail_parser::{Address, Message, MessageParser, MimeHeaders};

use super::model::{Attachment, MailMessage, MailSummary, Party, SNIPPET_CHARS};

fn parties(a: Option<&Address<'_>>) -> Vec<Party> {
    a.map(|a| {
        a.iter()
            .filter_map(|x| {
                let addr = x.address.as_deref().unwrap_or_default().trim().to_owned();
                let name = x.name.as_deref().unwrap_or_default().trim().to_owned();
                (!addr.is_empty() || !name.is_empty()).then_some(Party { name, addr })
            })
            .collect()
    })
    .unwrap_or_default()
}

/// The text of a message: its text/plain parts, or its HTML turned into text. Never HTML.
fn text_of(m: &Message<'_>) -> String {
    let mut out = String::new();
    for i in 0..m.text_body_count() {
        if let Some(t) = m.body_text(i) {
            if !out.is_empty() {
                out.push_str("\n\n");
            }
            out.push_str(t.trim());
        }
    }
    out
}

/// First `SNIPPET_CHARS` characters, whitespace collapsed to single spaces.
#[must_use]
pub fn snippet(text: &str) -> String {
    let mut out = String::new();
    let mut count = 0;
    for word in text.split_whitespace() {
        if count > 0 {
            out.push(' ');
            count += 1;
        }
        for c in word.chars() {
            if count >= SNIPPET_CHARS {
                return out;
            }
            out.push(c);
            count += 1;
        }
    }
    out
}

fn date_of(m: &Message<'_>) -> Option<String> {
    m.date().map(mail_parser::DateTime::to_rfc3339)
}

/// One list row from (the start of) a message.
#[must_use]
pub fn summarize(uid: u32, seen: bool, raw: &[u8]) -> MailSummary {
    let Some(m) = MessageParser::default().parse(raw) else {
        return MailSummary {
            uid,
            from: Party::default(),
            to: Vec::new(),
            subject: String::new(),
            date: None,
            seen,
            snippet: String::new(),
        };
    };
    MailSummary {
        uid,
        from: parties(m.from()).into_iter().next().unwrap_or_default(),
        to: parties(m.to()),
        subject: m.subject().unwrap_or_default().trim().to_owned(),
        date: date_of(&m),
        seen,
        snippet: snippet(&text_of(&m)),
    }
}

/// An opened message.
#[must_use]
pub fn open(uid: u32, raw: &[u8]) -> MailMessage {
    let Some(m) = MessageParser::default().parse(raw) else {
        return MailMessage {
            uid,
            from: Party::default(),
            to: Vec::new(),
            cc: Vec::new(),
            subject: String::new(),
            date: None,
            body: String::new(),
            attachments: Vec::new(),
        };
    };
    let attachments = m
        .attachments()
        .map(|p| Attachment {
            name: p.attachment_name().unwrap_or("attachment").to_owned(),
            size: u32::try_from(p.len()).unwrap_or(u32::MAX),
        })
        .collect();
    MailMessage {
        uid,
        from: parties(m.from()).into_iter().next().unwrap_or_default(),
        to: parties(m.to()),
        cc: parties(m.cc()),
        subject: m.subject().unwrap_or_default().trim().to_owned(),
        date: date_of(&m),
        body: text_of(&m),
        attachments,
    }
}

/// What a reply needs from the message it answers.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Origin {
    /// `<id@host>`, with the angle brackets.
    pub message_id: Option<String>,
    /// The ids of the thread so far, with brackets.
    pub references: Vec<String>,
    pub subject: String,
    pub reply_to: Option<String>,
}

fn bracket(id: &str) -> String {
    format!("<{}>", id.trim().trim_start_matches('<').trim_end_matches('>'))
}

/// The thread headers of a message.
#[must_use]
pub fn origin(raw: &[u8]) -> Origin {
    let Some(m) = MessageParser::default().parse(raw) else {
        return Origin::default();
    };
    let references: Vec<String> = m
        .references()
        .as_text_list()
        .map(|l| l.iter().map(|s| bracket(s)).collect())
        .or_else(|| m.references().as_text().map(|s| vec![bracket(s)]))
        .unwrap_or_default();
    let reply_to = m
        .reply_to()
        .and_then(|a| a.first())
        .or_else(|| m.from().and_then(Address::first))
        .and_then(|a| a.address.as_deref())
        .map(str::to_owned);
    Origin {
        message_id: m.message_id().map(bracket),
        references,
        subject: m.subject().unwrap_or_default().trim().to_owned(),
        reply_to,
    }
}

/// `Re: subject`, once.
#[must_use]
pub fn reply_subject(subject: &str) -> String {
    let s = subject.trim();
    let has = s.get(..3).is_some_and(|p| p.eq_ignore_ascii_case("re:"));
    if has { s.to_owned() } else { format!("Re: {s}").trim_end().to_owned() }
}

/// Picks the Sent folder out of a LIST: the `\Sent` special-use one, else a well-known name.
#[must_use]
pub fn pick_sent(names: &[(Vec<String>, String)]) -> Option<String> {
    if let Some((_, n)) = names.iter().find(|(attrs, _)| attrs.iter().any(|a| a.eq_ignore_ascii_case("\\Sent"))) {
        return Some(n.clone());
    }
    for want in ["Sent", "Sent Items", "Sent Messages", "INBOX.Sent"] {
        if let Some((_, n)) = names.iter().find(|(_, n)| n.eq_ignore_ascii_case(want)) {
            return Some(n.clone());
        }
    }
    None
}
