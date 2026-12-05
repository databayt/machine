//! Raw RFC 822 bytes → the page's shapes. Pure: no network, no store, nothing logged.

use std::collections::HashMap;

use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use mail_parser::{Address, Message, MessageParser, MimeHeaders};

use super::{
    clean,
    model::{Attachment, FolderRole, MailFolder, MailMessage, MailSummary, Party, SNIPPET_CHARS},
};

/// One inline picture and all of them together are capped (bytes) so a message cannot fill memory.
const MAX_INLINE_IMAGE_BYTES: usize = 2_000_000;
const MAX_INLINE_TOTAL_BYTES: usize = 8_000_000;
const MAX_INVITE_BYTES: usize = 256_000;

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

fn bracket_all(v: &mail_parser::HeaderValue<'_>) -> Vec<String> {
    v.as_text_list()
        .map(|l| l.iter().map(|s| bracket(s)).collect())
        .or_else(|| v.as_text().map(|s| vec![bracket(s)]))
        .unwrap_or_default()
}

/// One list row from (the start of) a message. `has_attachments` comes from the server's
/// BODYSTRUCTURE: the start of the message cannot tell.
#[must_use]
pub fn summarize(uid: u32, seen: bool, answered: bool, has_attachments: bool, raw: &[u8]) -> MailSummary {
    let Some(m) = MessageParser::default().parse(raw) else {
        return MailSummary {
            uid,
            from: Party::default(),
            to: Vec::new(),
            subject: String::new(),
            date: None,
            seen,
            answered,
            snippet: String::new(),
            message_id: None,
            in_reply_to: None,
            references: Vec::new(),
            has_attachments,
        };
    };
    MailSummary {
        uid,
        from: parties(m.from()).into_iter().next().unwrap_or_default(),
        to: parties(m.to()),
        subject: m.subject().unwrap_or_default().trim().to_owned(),
        date: date_of(&m),
        seen,
        answered,
        snippet: snippet(&text_of(&m)),
        message_id: m.message_id().map(bracket),
        in_reply_to: bracket_all(m.in_reply_to()).pop(),
        references: bracket_all(m.references()),
        has_attachments,
    }
}

fn mime_of(p: &mail_parser::MessagePart<'_>) -> String {
    p.content_type().map_or_else(
        || "application/octet-stream".to_owned(),
        |c| format!("{}/{}", c.ctype(), c.subtype().unwrap_or("octet-stream")).to_ascii_lowercase(),
    )
}

/// Pictures a message carries inline (`Content-ID`), as `data:` URIs the cleaned HTML can show.
fn inline_images(m: &Message<'_>) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let mut total = 0usize;
    for p in m.attachments() {
        let (Some(id), mime) = (p.content_id(), mime_of(p)) else { continue };
        if !mime.starts_with("image/") || p.contents().len() > MAX_INLINE_IMAGE_BYTES || total > MAX_INLINE_TOTAL_BYTES {
            continue;
        }
        total += p.contents().len();
        out.insert(clean::cid_key(id), format!("data:{mime};base64,{}", BASE64.encode(p.contents())));
    }
    out
}

/// The message's own HTML parts, joined; `None` when it has none (a text-only message).
fn html_of(m: &Message<'_>) -> Option<String> {
    let parts: Vec<&str> = m.html_bodies().filter(|p| p.is_text_html()).filter_map(|p| p.text_contents()).collect();
    (!parts.is_empty()).then(|| parts.join("<hr>"))
}

/// The raw calendar part of an invitation, if the message has one.
fn invite_of(m: &Message<'_>) -> Option<String> {
    m.parts.iter().find_map(|p| {
        let c = p.content_type()?;
        let is_ics = c.ctype().eq_ignore_ascii_case("text") && c.subtype().is_some_and(|s| s.eq_ignore_ascii_case("calendar"));
        if !is_ics || p.contents().len() > MAX_INVITE_BYTES {
            return None;
        }
        let text = p.text_contents().map_or_else(|| String::from_utf8_lossy(p.contents()).into_owned(), str::to_owned);
        text.contains("BEGIN:VCALENDAR").then_some(text)
    })
}

/// An opened message. `allow_remote` lets remote images load (the reader's "show images").
#[must_use]
pub fn open(uid: u32, raw: &[u8], allow_remote: bool) -> MailMessage {
    let Some(m) = MessageParser::default().parse(raw) else {
        return MailMessage {
            uid,
            from: Party::default(),
            to: Vec::new(),
            cc: Vec::new(),
            subject: String::new(),
            date: None,
            body: String::new(),
            html: None,
            remote_blocked: false,
            attachments: Vec::new(),
            invite_ics: None,
        };
    };
    let source = html_of(&m).filter(|h| h.len() <= clean::MAX_HTML_BYTES);
    let cleaned = source.as_deref().map(|h| clean::clean(h, &inline_images(&m), allow_remote));
    let lowered = source.as_deref().map(str::to_ascii_lowercase).unwrap_or_default();
    let attachments = m
        .attachments()
        .enumerate()
        // A picture the HTML shows by `cid:` is part of the page, not a file to list.
        .filter(|(_, p)| !p.content_id().is_some_and(|id| lowered.contains(&format!("cid:{}", clean::cid_key(id)))))
        .map(|(i, p)| Attachment {
            part: u32::try_from(i).unwrap_or(u32::MAX),
            name: p.attachment_name().unwrap_or("attachment").to_owned(),
            size: u32::try_from(p.len()).unwrap_or(u32::MAX),
            mime: mime_of(p),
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
        remote_blocked: cleaned.as_ref().is_some_and(|c| c.remote_blocked),
        html: cleaned.map(|c| c.html),
        attachments,
        invite_ics: invite_of(&m),
    }
}

/// The bytes and name of one attachment (`part` as `open` numbered it).
#[must_use]
pub fn attachment(raw: &[u8], part: u32) -> Option<(String, Vec<u8>)> {
    let m = MessageParser::default().parse(raw)?;
    let p = m.attachment(part)?;
    let name = p.attachment_name().unwrap_or("attachment").to_owned();
    Some((name, p.contents().to_vec()))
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

/// The role a special-use flag names (`\\Sent`, as the server wrote it).
fn role_from_flag(attrs: &[String]) -> Option<FolderRole> {
    attrs.iter().find_map(|a| match a.to_ascii_lowercase().as_str() {
        "\\sent" => Some(FolderRole::Sent),
        "\\trash" => Some(FolderRole::Trash),
        "\\drafts" => Some(FolderRole::Drafts),
        "\\archive" | "\\all" => Some(FolderRole::Archive),
        "\\junk" => Some(FolderRole::Junk),
        _ => None,
    })
}

/// The role a well-known name suggests.
fn role_from_name(name: &str) -> Option<FolderRole> {
    let n = name.to_lowercase();
    let n = n.strip_prefix("inbox.").or_else(|| n.strip_prefix("inbox/")).unwrap_or(&n);
    match n {
        "inbox" => Some(FolderRole::Inbox),
        "sent" | "sent items" | "sent messages" | "sent mail" => Some(FolderRole::Sent),
        "trash" | "deleted items" | "deleted messages" | "bin" => Some(FolderRole::Trash),
        "drafts" | "draft" => Some(FolderRole::Drafts),
        "archive" | "archives" => Some(FolderRole::Archive),
        "junk" | "spam" | "junk email" | "junk e-mail" | "bulk mail" => Some(FolderRole::Junk),
        _ => None,
    }
}

/// Decodes IMAP's modified UTF-7 (`&AOk-` is `é`) so a folder reads in its own letters.
#[must_use]
pub fn decode_utf7(name: &str) -> String {
    let mut out = String::new();
    let mut rest = name;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        let tail = &rest[i + 1..];
        let Some(end) = tail.find('-') else {
            return name.to_owned();
        };
        let enc = &tail[..end];
        if enc.is_empty() {
            out.push('&');
        } else {
            let std: String = enc.replace(',', "/");
            let padded = format!("{std}{}", "=".repeat((4 - std.len() % 4) % 4));
            let Ok(bytes) = BASE64.decode(padded) else {
                return name.to_owned();
            };
            let units: Vec<u16> = bytes.as_chunks::<2>().0.iter().map(|c| u16::from_be_bytes(*c)).collect();
            out.push_str(&String::from_utf16_lossy(&units));
        }
        rest = &tail[end + 1..];
    }
    out.push_str(rest);
    out
}

/// The folders of a LIST (`\\Noselect` ones left out). A special-use flag decides a role; a
/// well-known name decides it only when no folder carries that role by flag.
#[must_use]
pub fn folders_of(names: &[(Vec<String>, String)]) -> Vec<MailFolder> {
    let usable: Vec<&(Vec<String>, String)> =
        names.iter().filter(|(attrs, _)| !attrs.iter().any(|a| a.eq_ignore_ascii_case("\\Noselect"))).collect();
    let by_flag: Vec<Option<FolderRole>> = usable.iter().map(|(a, _)| role_from_flag(a)).collect();
    let mut out: Vec<MailFolder> = Vec::new();
    for (i, (_, name)) in usable.iter().enumerate() {
        let label = decode_utf7(name);
        let guess = role_from_name(&label);
        let role = by_flag[i].or(match guess {
            Some(r) if r == FolderRole::Inbox || !by_flag.contains(&Some(r)) => Some(r),
            _ => None,
        });
        out.push(MailFolder { name: (*name).clone(), label, role: role.unwrap_or(FolderRole::Other) });
    }
    // INBOX first, then the rest in the order of their roles, then the others by name.
    let rank = |r: FolderRole| match r {
        FolderRole::Inbox => 0,
        FolderRole::Drafts => 1,
        FolderRole::Sent => 2,
        FolderRole::Archive => 3,
        FolderRole::Junk => 4,
        FolderRole::Trash => 5,
        FolderRole::Other => 6,
    };
    out.sort_by(|a, b| rank(a.role).cmp(&rank(b.role)).then_with(|| a.label.to_lowercase().cmp(&b.label.to_lowercase())));
    out
}

/// The server's name for the folder with `role`.
#[must_use]
pub fn pick_role(folders: &[MailFolder], role: FolderRole) -> Option<String> {
    folders.iter().find(|f| f.role == role).map(|f| f.name.clone())
}
