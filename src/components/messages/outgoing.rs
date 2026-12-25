use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use lettre::{
    Message,
    Address,
    message::{Attachment as MailFile, Mailbox as MailAddr, MultiPart, SinglePart, header::ContentType},
};

use crate::profile::SecretStore;

use super::{
    draftsend,
    editdraft::Held,
    files::OutFile,
    model::{MAX_BODY_BYTES, MAX_RECIPIENTS, MAX_SUBJECT_CHARS, MailError, SendOutcome, SendRequest, clean_folder},
    outhtml,
    parse,
    service::{creds, smtp_creds},
    wire::{Imap, Smtp},
};

fn recipients(list: &[String]) -> Result<Vec<MailAddr>, MailError> {
    list.iter()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| s.parse::<MailAddr>().map_err(|_| MailError::BadAddress))
        .collect()
}

/// The From header: the address, with the display name from the mailbox's settings when there is one (control characters
/// and angle brackets cannot ride in a name).
fn sender(address: &str, name: Option<&str>) -> Result<MailAddr, MailError> {
    let addr = address.parse::<Address>().map_err(|_| MailError::BadAddress)?;
    let name: String = name.unwrap_or_default().chars().filter(|c| !c.is_control() && !matches!(c, '<' | '>')).collect();
    let name = name.trim();
    Ok(MailAddr::new((!name.is_empty()).then(|| name.to_owned()), addr))
}

static COUNTER: AtomicU64 = AtomicU64::new(0);

/// A new id on the sender's own domain: another domain there reads as forged to a spam filter.
fn message_id(from: &str) -> String {
    let domain = from.rsplit_once('@').map_or("databayt.org", |(_, d)| d);
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    format!("<{nanos:x}.{:x}@{domain}>", COUNTER.fetch_add(1, Ordering::Relaxed))
}

/// Builds the outgoing message. `origin` is the message being answered, if any; `files` are attached.
///
/// # Errors
/// `bad_address`, `empty`, `too_large`.
pub fn build(from: &str, req: &SendRequest, origin: Option<&parse::Origin>, files: &[OutFile]) -> Result<Message, MailError> {
    build_in(from, req, origin, None, files)
}

/// `build`, and the thread headers of a draft being sent (`held`): kept as the draft wrote them, the subject left as typed.
///
/// # Errors
/// `bad_address`, `empty`, `too_large`.
pub(super) fn build_in(
    from: &str,
    req: &SendRequest,
    origin: Option<&parse::Origin>,
    held: Option<&Held>,
    files: &[OutFile],
) -> Result<Message, MailError> {
    let to = recipients(&req.to)?;
    let cc = recipients(&req.cc)?;
    let bcc = recipients(&req.bcc)?;
    let reply_to = req.reply_to.as_deref().map(str::trim).filter(|r| !r.is_empty()).map(|r| r.parse::<MailAddr>().map_err(|_| MailError::BadAddress)).transpose()?;
    if to.is_empty() {
        return Err(MailError::Empty);
    }
    if to.len() + cc.len() + bcc.len() > MAX_RECIPIENTS {
        return Err(MailError::TooLarge);
    }
    let html = req.html.as_deref().map(str::trim).filter(|h| !h.is_empty());
    if req.body.len() > MAX_BODY_BYTES || html.is_some_and(|h| h.len() > MAX_BODY_BYTES) || req.subject.chars().count() > MAX_SUBJECT_CHARS {
        return Err(MailError::TooLarge);
    }
    let html = html.map(outhtml::sanitize);
    // The plain alternative: what the composer wrote, else the text of the HTML.
    let text = if req.body.trim().is_empty() { html.as_deref().map(outhtml::plain_of).unwrap_or_default() } else { req.body.clone() };
    let flat: String = req.subject.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let mut subject = flat.trim().to_owned();
    if subject.is_empty() && text.trim().is_empty() && files.is_empty() {
        return Err(MailError::Empty);
    }
    let mut b = Message::builder()
        .from(sender(from, req.from_name.as_deref())?)
        .message_id(Some(message_id(from)));
    for t in to {
        b = b.to(t);
    }
    for c in cc {
        b = b.cc(c);
    }
    // lettre keeps a Bcc out of the formatted headers but in the envelope.
    for c in bcc {
        b = b.bcc(c);
    }
    if let Some(r) = reply_to {
        b = b.reply_to(r);
    }
    if let Some(o) = origin {
        subject = parse::reply_subject(&subject);
        if let Some(id) = &o.message_id {
            b = b.in_reply_to(id.clone());
            let mut refs = o.references.clone();
            refs.push(id.clone());
            b = b.references(refs.join(" "));
        }
    }
    if let (None, Some(h)) = (origin, held) {
        if let Some(id) = &h.in_reply_to {
            b = b.in_reply_to(id.clone());
            let mut refs = h.references.clone();
            if !refs.contains(id) {
                refs.push(id.clone());
            }
            b = b.references(refs.join(" "));
        } else if !h.references.is_empty() {
            b = b.references(h.references.join(" "));
        }
    }
    let b = b.subject(subject);
    let rich = html.map(|h| MultiPart::alternative_plain_html(text.clone(), h));
    if files.is_empty() {
        return match rich {
            Some(alt) => b.multipart(alt),
            None => b.body(text),
        }
        .map_err(|_| MailError::Failed);
    }
    let mut parts = match rich {
        Some(alt) => MultiPart::mixed().multipart(alt),
        None => MultiPart::mixed().singlepart(SinglePart::plain(text)),
    };
    for f in files {
        let ty = ContentType::parse(&f.mime)
            .or_else(|_| ContentType::parse("application/octet-stream"))
            .map_err(|_| MailError::Failed)?;
        parts = parts.singlepart(MailFile::new(f.name.clone()).body(f.bytes.clone(), ty));
    }
    b.multipart(parts).map_err(|_| MailError::Failed)
}

/// Sends as the mailbox, then files a copy in Sent.
///
/// # Errors
/// `not_connected`, `bad_address`, `empty`, `too_large`, `bad_password`, `send_password`, `unreachable`, `rejected`, and
/// `draft_changed` (before anything is sent) when the draft being sent is no longer on the server as it was opened.
///
/// A message sent from a draft deletes that draft afterwards; a failed send leaves it.
pub async fn send(
    store: &impl SecretStore,
    imap: &impl Imap,
    smtp: &impl Smtp,
    req: &SendRequest,
    files: &[OutFile],
) -> Result<SendOutcome, MailError> {
    let c = creds(store, &req.address)?;
    let mut answered = None;
    let origin = match req.in_reply_to {
        Some(uid) => {
            let folder = clean_folder(req.in_reply_folder.as_deref().unwrap_or("INBOX"))?;
            let origin = parse::origin(&imap.fetch(&c, &folder, uid, false).await?.bytes);
            answered = Some((folder, uid));
            Some(origin)
        }
        None => None,
    };
    // A draft is read back and checked before it is trusted for its headers; a changed mailbox stops the send here.
    let held = match &req.replace {
        Some(r) => draftsend::verify(store, imap, r).await?,
        None => None,
    };
    let message = build_in(&c.address, req, origin.as_ref(), held.as_ref(), files)?;
    let copy = message.formatted();
    smtp.send(&smtp_creds(store, &req.address)?, message).await?;
    // The mail is gone; a failed copy must not look like a failed send.
    let copied = imap.file_sent(&c, &copy).await.is_ok();
    // Best effort too: the reply is out whether or not the original gets its flag.
    if let Some((folder, uid)) = answered {
        let _ = imap.set_answered(&c, &folder, uid).await;
    }
    // Last, and checked again: the mail is out whether or not the draft goes.
    let draft_kept = match &req.replace {
        Some(r) => !draftsend::remove(store, imap, r).await,
        None => false,
    };
    Ok(SendOutcome { filed: copied, draft_kept })
}
