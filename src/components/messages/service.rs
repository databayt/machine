//! The mail logic, generic over the two wires (`Imap`, `Smtp`) and the secret store, so the tests
//! run on fakes and never touch a network or a Keychain.

use std::path::{Path, PathBuf};

use crate::profile::SecretStore;

use super::{
    files,
    model::{
        Creds, FolderCount, FolderRole, MAILBOXES, MailAccount, MailError, MailFolder, MailMessage, MailPage, MailSummary, PAGE_SIZE,
        clean_folder, clean_password, mailbox, secret_account, smtp_secret_account,
    },
    parse, search,
};

pub use super::outgoing::{build, send};
pub use super::wire::{FolderStatus, Imap, Raw, RawPage, Smtp};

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

/// The login for SMTP only: the `smtp/<address>` secret when there is one, else the mailbox password (Namecheap uses
/// one for both, but a mailbox may have a separate sending password).
///
/// # Errors
/// `bad_address`, `not_connected`.
pub fn smtp_creds(store: &impl SecretStore, address: &str) -> Result<Creds, MailError> {
    let m = mailbox(address)?;
    let password = store
        .get(&smtp_secret_account(m.address))
        .ok()
        .flatten()
        .filter(|p| !p.is_empty())
        .or_else(|| password(store, m.address))
        .ok_or(MailError::NotConnected)?;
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
    // The sending password goes with it; a store that cannot delete it blanks it, and readers treat that as absent.
    let _ = store.delete(&smtp_secret_account(m.address));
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
    let parsing = std::time::Instant::now();
    let items: Vec<MailSummary> = raw.items.iter().map(|r| parse::summarize(r.uid, r.seen, r.answered, r.attach, &r.bytes)).collect();
    tracing::debug!(
        "mail list {folder} page {page}: connect {} ms, fetch {} ms, parse {} ms ({} rows)",
        raw.connect_ms,
        raw.fetch_ms,
        parsing.elapsed().as_millis(),
        items.len()
    );
    let has_more = u64::from(page + 1) * u64::from(PAGE_SIZE) < u64::from(raw.total);
    Ok(MailPage { items, total: raw.total, page, has_more })
}

/// One message: text, cleaned HTML, attachments; marks it read unless `peek`.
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
    peek: bool,
) -> Result<MailMessage, MailError> {
    let c = creds(store, address)?;
    let raw = imap.fetch(&c, &clean_folder(folder)?, uid, !peek).await?;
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
