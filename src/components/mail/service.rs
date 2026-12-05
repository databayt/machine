//! The mail logic, generic over the two wires (`Imap`, `Smtp`) and the secret store, so the tests
//! run on fakes and never touch a network or a Keychain.

use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use std::path::{Path, PathBuf};

use lettre::{
    Message,
    message::{Attachment as MailFile, Mailbox as MailAddr, MultiPart, SinglePart, header::ContentType},
};

use crate::profile::SecretStore;

use super::{
    files::{self, OutFile},
    model::{
        Creds, FolderCount, FolderRole, MAILBOXES, MAX_BODY_BYTES, MAX_RECIPIENTS, MAX_SUBJECT_CHARS, MailAccount, MailError,
        MailFolder, MailMessage, MailPage, MailSummary, PAGE_SIZE, SendOutcome, SendRequest, clean_folder,
        clean_password, mailbox, secret_account,
    },
    parse, search,
};

/// One raw message off the server.
#[derive(Debug, Clone)]
pub struct Raw {
    pub uid: u32,
    pub seen: bool,
    pub answered: bool,
    /// The server's BODYSTRUCTURE says a file is attached (the list cannot tell from the first bytes).
    pub attach: bool,
    pub bytes: Vec<u8>,
}

/// A page of raw messages, newest first, and how many the folder holds.
#[derive(Debug, Clone, Default)]
pub struct RawPage {
    pub total: u32,
    pub items: Vec<Raw>,
}

/// One folder's `(total, unseen)`, or why its STATUS failed.
pub type FolderStatus = (String, Result<(u32, u32), MailError>);

/// The IMAP wire. Each call opens, does one job, and closes; each is bounded by a timeout.
#[allow(async_fn_in_trait)]
pub trait Imap {
    /// LOGIN only: proves the password.
    async fn login(&self, c: &Creds) -> Result<(), MailError>;
    /// Every selectable folder (LIST), with its role.
    async fn folders(&self, c: &Creds) -> Result<Vec<MailFolder>, MailError>;
    /// One page of `folder`, newest first, each message's first bytes only. `criteria` is an IMAP
    /// SEARCH (see `search`); without it the page is the folder in order.
    async fn page(&self, c: &Creds, folder: &str, page: u32, criteria: Option<&str>) -> Result<RawPage, MailError>;
    /// One whole message; `mark_seen` sets `\Seen`.
    async fn fetch(&self, c: &Creds, folder: &str, uid: u32, mark_seen: bool) -> Result<Raw, MailError>;
    /// One session: LIST the folders, then `STATUS (MESSAGES UNSEEN)` each. A folder whose STATUS
    /// fails comes back as its error, so the caller can skip it. Rows are `(name, (total, unseen))`.
    async fn counts(&self, c: &Creds) -> Result<Vec<FolderStatus>, MailError>;
    /// `STATUS INBOX (UNSEEN)`.
    async fn unseen(&self, c: &Creds) -> Result<u32, MailError>;
    /// Sets or clears `\Seen`.
    async fn set_seen(&self, c: &Creds, folder: &str, uid: u32, seen: bool) -> Result<(), MailError>;
    /// Sets `\Answered`.
    async fn set_answered(&self, c: &Creds, folder: &str, uid: u32) -> Result<(), MailError>;
    /// Moves a message to the folder with `to` (found by LIST): UID MOVE, or COPY then delete.
    async fn move_to(&self, c: &Creds, folder: &str, uid: u32, to: FolderRole) -> Result<(), MailError>;
    /// Deletes a message for good (`\Deleted` then EXPUNGE of that uid).
    async fn remove(&self, c: &Creds, folder: &str, uid: u32) -> Result<(), MailError>;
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

/// The mailbox's login from the credential store.
///
/// # Errors
/// `bad_address`, `not_connected`.
pub fn creds(store: &impl SecretStore, address: &str) -> Result<Creds, MailError> {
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

/// Every folder of a mailbox.
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
pub async fn folders(store: &impl SecretStore, imap: &impl Imap, address: &str) -> Result<Vec<MailFolder>, MailError> {
    imap.folders(&creds(store, address)?).await
}

/// Message and unread counts per folder, in the server's LIST order. A folder that cannot be
/// counted (a `\Noselect` parent, say) is left out rather than failing the lot.
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
pub async fn counts(store: &impl SecretStore, imap: &impl Imap, address: &str) -> Result<Vec<FolderCount>, MailError> {
    let rows = imap.counts(&creds(store, address)?).await?;
    Ok(rows
        .into_iter()
        .filter_map(|(name, r)| r.ok().map(|(total, unseen)| FolderCount { name, total, unseen }))
        .collect())
}

/// A page of a folder, newest first. `query` is the search box; a box that asks for nothing is
/// the plain folder.
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
pub async fn list(
    store: &impl SecretStore,
    imap: &impl Imap,
    address: &str,
    folder: &str,
    page: u32,
    query: Option<&str>,
) -> Result<MailPage, MailError> {
    let c = creds(store, address)?;
    let folder = clean_folder(folder)?;
    let criteria = query.and_then(search::criteria);
    let raw = imap.page(&c, &folder, page, criteria.as_deref()).await?;
    let items: Vec<MailSummary> = raw.items.iter().map(|r| parse::summarize(r.uid, r.seen, r.answered, r.attach, &r.bytes)).collect();
    let has_more = u64::from(page + 1) * u64::from(PAGE_SIZE) < u64::from(raw.total);
    Ok(MailPage { items, total: raw.total, page, has_more })
}

/// One message: text, cleaned HTML, attachments; marks it read.
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
pub async fn read(
    store: &impl SecretStore,
    imap: &impl Imap,
    address: &str,
    folder: &str,
    uid: u32,
    allow_remote: bool,
) -> Result<MailMessage, MailError> {
    let c = creds(store, address)?;
    let raw = imap.fetch(&c, &clean_folder(folder)?, uid, true).await?;
    Ok(parse::open(raw.uid, &raw.bytes, allow_remote))
}

/// Marks a message read or unread.
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
pub async fn set_seen(
    store: &impl SecretStore,
    imap: &impl Imap,
    address: &str,
    folder: &str,
    uid: u32,
    seen: bool,
) -> Result<(), MailError> {
    imap.set_seen(&creds(store, address)?, &clean_folder(folder)?, uid, seen).await
}

/// Moves a message to Trash, Archive or Junk (or back to the Inbox).
///
/// # Errors
/// `not_connected`, `failed` (no such folder, or `to` is `other`), `bad_password`, `unreachable`.
pub async fn move_to(
    store: &impl SecretStore,
    imap: &impl Imap,
    address: &str,
    folder: &str,
    uid: u32,
    to: FolderRole,
) -> Result<(), MailError> {
    if to == FolderRole::Other {
        return Err(MailError::Failed);
    }
    imap.move_to(&creds(store, address)?, &clean_folder(folder)?, uid, to).await
}

/// Deletes a message for good.
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
pub async fn delete(store: &impl SecretStore, imap: &impl Imap, address: &str, folder: &str, uid: u32) -> Result<(), MailError> {
    imap.remove(&creds(store, address)?, &clean_folder(folder)?, uid).await
}

/// Saves one attachment into `dir` (the Downloads folder) and says where it went. The bytes go from
/// the server to the disk in Rust; the page only hears the path.
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed` (no such attachment, or the disk refused).
pub async fn download(
    store: &impl SecretStore,
    imap: &impl Imap,
    address: &str,
    folder: &str,
    uid: u32,
    part: u32,
    dir: &Path,
) -> Result<PathBuf, MailError> {
    let c = creds(store, address)?;
    let raw = imap.fetch(&c, &clean_folder(folder)?, uid, false).await?;
    let (name, bytes) = parse::attachment(&raw.bytes, part).ok_or(MailError::Failed)?;
    files::save_into(dir, &name, &bytes)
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
