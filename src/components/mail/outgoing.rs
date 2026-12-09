use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use lettre::{
    Message,
    message::{Attachment as MailFile, Mailbox as MailAddr, MultiPart, SinglePart, header::ContentType},
};

use crate::profile::SecretStore;

use super::{
    files::OutFile,
    model::{MAX_BODY_BYTES, MAX_RECIPIENTS, MAX_SUBJECT_CHARS, MailError, SendOutcome, SendRequest, clean_folder},
    parse,
    service::creds,
    wire::{Imap, Smtp},
};

fn recipients(list: &[String]) -> Result<Vec<MailAddr>, MailError> {
    list.iter()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| s.parse::<MailAddr>().map_err(|_| MailError::BadAddress))
        .collect()
}

static COUNTER: AtomicU64 = AtomicU64::new(0);

fn message_id() -> String {
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    format!("<{nanos:x}.{:x}@databayt.org>", COUNTER.fetch_add(1, Ordering::Relaxed))
}

/// Builds the outgoing message. `origin` is the message being answered, if any; `files` are attached.
///
/// # Errors
/// `bad_address`, `empty`, `too_large`.
pub fn build(
    from: &str,
    req: &SendRequest,
    origin: Option<&parse::Origin>,
    files: &[OutFile],
) -> Result<Message, MailError> {
    let to = recipients(&req.to)?;
    let cc = recipients(&req.cc)?;
    if to.is_empty() {
        return Err(MailError::Empty);
    }
    if to.len() + cc.len() > MAX_RECIPIENTS {
        return Err(MailError::TooLarge);
    }
    if req.body.len() > MAX_BODY_BYTES || req.subject.chars().count() > MAX_SUBJECT_CHARS {
        return Err(MailError::TooLarge);
    }
    let flat: String = req.subject.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let mut subject = flat.trim().to_owned();
    if subject.is_empty() && req.body.trim().is_empty() && files.is_empty() {
        return Err(MailError::Empty);
    }
    let mut b = Message::builder()
        .from(from.parse::<MailAddr>().map_err(|_| MailError::BadAddress)?)
        .message_id(Some(message_id()));
    for t in to {
        b = b.to(t);
    }
    for c in cc {
        b = b.cc(c);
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
    let b = b.subject(subject);
    if files.is_empty() {
        return b.body(req.body.clone()).map_err(|_| MailError::Failed);
    }
    let mut parts = MultiPart::mixed().singlepart(SinglePart::plain(req.body.clone()));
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
/// `not_connected`, `bad_address`, `empty`, `too_large`, `bad_password`, `unreachable`, `rejected`.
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
    let message = build(&c.address, req, origin.as_ref(), files)?;
    let copy = message.formatted();
    smtp.send(&c, message).await?;
    // The mail is gone; a failed copy must not look like a failed send.
    let copied = imap.file_sent(&c, &copy).await.is_ok();
    // Best effort too: the reply is out whether or not the original gets its flag.
    if let Some((folder, uid)) = answered {
        let _ = imap.set_answered(&c, &folder, uid).await;
    }
    Ok(SendOutcome { filed: copied })
}
