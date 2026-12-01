//! The mail logic, generic over the two wires (`Imap`, `Smtp`) and the secret store, so the tests
//! run on fakes and never touch a network or a Keychain.

use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use lettre::{Message, message::Mailbox as MailAddr};

use crate::profile::SecretStore;

use super::{
    model::{
        Creds, Folder, MAILBOXES, MAX_BODY_BYTES, MAX_RECIPIENTS, MAX_SUBJECT_CHARS, MailAccount, MailError, MailMessage,
        MailPage, MailSummary, PAGE_SIZE, SendOutcome, SendRequest, clean_password, mailbox, secret_account,
    },
    parse,
};

/// One raw message off the server.
#[derive(Debug, Clone)]
pub struct Raw {
    pub uid: u32,
    pub seen: bool,
    pub bytes: Vec<u8>,
}

/// A page of raw messages, newest first, and how many the folder holds.
#[derive(Debug, Clone, Default)]
pub struct RawPage {
    pub total: u32,
    pub items: Vec<Raw>,
}

/// The IMAP wire. Each call opens, does one job, and closes; each is bounded by a timeout.
#[allow(async_fn_in_trait)]
pub trait Imap {
    /// LOGIN only: proves the password.
    async fn login(&self, c: &Creds) -> Result<(), MailError>;
    /// One page of `folder`, newest first, each message's first bytes only.
    async fn page(&self, c: &Creds, folder: Folder, page: u32) -> Result<RawPage, MailError>;
    /// One whole message; `mark_seen` sets `\Seen`.
    async fn fetch(&self, c: &Creds, folder: Folder, uid: u32, mark_seen: bool) -> Result<Raw, MailError>;
    /// `STATUS INBOX (UNSEEN)`.
    async fn unseen(&self, c: &Creds) -> Result<u32, MailError>;
    /// APPEND a copy to the Sent folder (found by LIST), flagged `\Seen`.
    async fn file_sent(&self, c: &Creds, raw: &[u8]) -> Result<(), MailError>;
}

/// The SMTP wire.
#[allow(async_fn_in_trait)]
pub trait Smtp {
    async fn send(&self, c: &Creds, message: Message) -> Result<(), MailError>;
}

/// Both mailboxes and whether this computer holds their passwords.
pub fn accounts(store: &impl SecretStore) -> Vec<MailAccount> {
    MAILBOXES
        .iter()
        .map(|m| MailAccount {
            address: m.address.to_owned(),
            role: m.role.to_owned(),
            connected: password(store, m.address).is_some(),
        })
        .collect()
}

fn password(store: &impl SecretStore, address: &str) -> Option<String> {
    store.get(&secret_account(address)).ok().flatten().filter(|p| !p.is_empty())
}

fn creds(store: &impl SecretStore, address: &str) -> Result<Creds, MailError> {
    let m = mailbox(address)?;
    let password = password(store, m.address).ok_or(MailError::NotConnected)?;
    Ok(Creds { address: m.address.to_owned(), password })
}

/// Checks the password by an IMAP LOGIN, then keeps it in the credential store.
///
/// # Errors
/// `bad_address`, `bad_password`, `unreachable`, or `store` when the credential store refuses.
pub async fn connect(
    store: &impl SecretStore,
    imap: &impl Imap,
    address: &str,
    password: &str,
) -> Result<(), MailError> {
    let m = mailbox(address)?;
    let c = Creds { address: m.address.to_owned(), password: clean_password(password)? };
    imap.login(&c).await?;
    store.set(&secret_account(m.address), &c.password).map_err(|_| MailError::Store)
}

/// Forgets the password.
///
/// # Errors
/// `bad_address`, or `store` when the credential store refuses.
pub fn disconnect(store: &impl SecretStore, address: &str) -> Result<(), MailError> {
    let m = mailbox(address)?;
    store.delete(&secret_account(m.address)).map_err(|_| MailError::Store)
}

/// A page of a folder, newest first.
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
pub async fn list(
    store: &impl SecretStore,
    imap: &impl Imap,
    address: &str,
    folder: Folder,
    page: u32,
) -> Result<MailPage, MailError> {
    let c = creds(store, address)?;
    let raw = imap.page(&c, folder, page).await?;
    let items: Vec<MailSummary> = raw.items.iter().map(|r| parse::summarize(r.uid, r.seen, &r.bytes)).collect();
    let has_more = u64::from(page + 1) * u64::from(PAGE_SIZE) < u64::from(raw.total);
    Ok(MailPage { items, total: raw.total, page, has_more })
}

/// One message, text only; marks it read.
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
pub async fn read(
    store: &impl SecretStore,
    imap: &impl Imap,
    address: &str,
    folder: Folder,
    uid: u32,
) -> Result<MailMessage, MailError> {
    let c = creds(store, address)?;
    let raw = imap.fetch(&c, folder, uid, true).await?;
    Ok(parse::open(raw.uid, &raw.bytes))
}

/// Unseen mail across the connected mailboxes; an unreachable one counts 0.
pub async fn unread(store: &impl SecretStore, imap: &impl Imap) -> u32 {
    let mut total = 0u32;
    for m in &MAILBOXES {
        if let Ok(c) = creds(store, m.address) {
            total = total.saturating_add(imap.unseen(&c).await.unwrap_or(0));
        }
    }
    total
}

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

/// Builds the outgoing message. `origin` is the message being answered, if any.
///
/// # Errors
/// `bad_address`, `empty`, `too_large`.
pub fn build(from: &str, req: &SendRequest, origin: Option<&parse::Origin>) -> Result<Message, MailError> {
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
    if subject.is_empty() && req.body.trim().is_empty() {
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
    b.subject(subject).body(req.body.clone()).map_err(|_| MailError::Failed)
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
) -> Result<SendOutcome, MailError> {
    let c = creds(store, &req.address)?;
    let origin = match req.in_reply_to {
        Some(uid) => Some(parse::origin(&imap.fetch(&c, Folder::Inbox, uid, false).await?.bytes)),
        None => None,
    };
    let message = build(&c.address, req, origin.as_ref())?;
    let copy = message.formatted();
    smtp.send(&c, message).await?;
    // The mail is gone; a failed copy must not look like a failed send.
    let filed = imap.file_sent(&c, &copy).await.is_ok();
    Ok(SendOutcome { filed })
}
