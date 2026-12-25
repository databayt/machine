//! Per-mailbox sending settings: the name on the From line and the signature the composer appends. They live in
//! `mail-settings.json` in the app's data folder, keyed by address; a mailbox that was never set has the defaults.

use std::{collections::BTreeMap, fs, path::Path, sync::{Mutex, PoisonError}};

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::{
    cache::{root, write_atomic},
    model::{MAILBOXES, MailError, mailbox},
    outhtml,
};

/// One writer at a time: a write reads the file, changes one entry and puts it back.
static WRITING: Mutex<()> = Mutex::new(());
const FILE: &str = "mail-settings.json";
const MAX_NAME_CHARS: usize = 100;
const MAX_SIGNATURE_BYTES: usize = 50_000;

/// How one mailbox sends. A blank `displayName` means the mailbox's default (see [`default_name`]).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", default)]
#[ts(export, export_to = "messages/types.ts")]
pub struct MailSettings {
    pub display_name: String,
    /// Cleaned HTML, the same rules as an outgoing body.
    pub signature_html: String,
    pub signature_text: String,
    /// Put the signature on a new message.
    pub use_on_new: bool,
    /// Put the signature on a reply or forward.
    pub use_on_reply: bool,
}

impl Default for MailSettings {
    fn default() -> Self {
        Self { display_name: String::new(), signature_html: String::new(), signature_text: String::new(), use_on_new: true, use_on_reply: true }
    }
}

/// A mailbox's settings and whether this computer holds its password.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "messages/types.ts")]
pub struct AccountSettings {
    pub address: String,
    #[serde(flatten)]
    #[ts(flatten)]
    pub settings: MailSettings,
    pub connected: bool,
}

/// The name a mailbox sends under until someone sets another.
#[must_use]
pub fn default_name(address: &str) -> &'static str {
    match key(address).as_str() {
        "sales@databayt.org" => "Databayt Sales",
        "hi@sajiyah.com" => "Sajiyah",
        _ => "Databayt",
    }
}

/// The signature of a mailbox nobody has set up yet, so mail from sales@ is signed the same on every computer.
const SALES_SIGNATURE: &str = "فريق «بالقلم» · The Balqalam team\nDatabayt\nsales@databayt.org · balqalam.com";

/// What a mailbox starts with. One that was saved keeps what was saved, an empty signature too.
fn starting(address: &str) -> MailSettings {
    let sales = key(address) == "sales@databayt.org";
    MailSettings { signature_text: if sales { SALES_SIGNATURE.to_owned() } else { String::new() }, ..MailSettings::default() }
}

fn key(address: &str) -> String {
    address.trim().to_ascii_lowercase()
}

/// A missing or unreadable file is no settings.
fn load_map(path: &Path) -> BTreeMap<String, MailSettings> {
    fs::read(path).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

/// `address`'s settings with the default name filled in, and the starting signature when nothing was saved.
#[must_use]
pub fn resolved(path: &Path, address: &str) -> MailSettings {
    let mut s = load_map(path).remove(&key(address)).unwrap_or_else(|| starting(address));
    if s.display_name.trim().is_empty() {
        default_name(address).clone_into(&mut s.display_name);
    }
    s
}

/// Cleans and keeps `s` for `address`; what was kept is returned.
///
/// # Errors
/// `bad_address`, `too_large`, `failed` (the disk refused).
pub fn store(path: &Path, address: &str, s: &MailSettings) -> Result<MailSettings, MailError> {
    let m = mailbox(address)?;
    if s.display_name.chars().count() > MAX_NAME_CHARS || s.signature_html.len() > MAX_SIGNATURE_BYTES || s.signature_text.len() > MAX_SIGNATURE_BYTES {
        return Err(MailError::TooLarge);
    }
    let name: String = s.display_name.chars().filter(|c| !c.is_control() && !matches!(c, '<' | '>')).collect();
    let kept = MailSettings {
        display_name: name.trim().to_owned(),
        signature_html: outhtml::sanitize(&s.signature_html),
        signature_text: s.signature_text.clone(),
        ..s.clone()
    };
    let guard = WRITING.lock().unwrap_or_else(PoisonError::into_inner);
    let mut all = load_map(path);
    all.insert(key(m.address), kept);
    let bytes = serde_json::to_vec_pretty(&all).map_err(|_| MailError::Failed)?;
    write_atomic(path, &bytes).map_err(|_| MailError::Failed)?;
    drop(guard);
    Ok(resolved(path, m.address))
}

/// Every mailbox with their settings.
#[must_use]
pub fn all(path: &Path, connected: impl Fn(&str) -> bool) -> Vec<AccountSettings> {
    MAILBOXES
        .iter()
        .map(|m| AccountSettings { address: m.address.to_owned(), settings: resolved(path, m.address), connected: connected(m.address) })
        .collect()
}

/// Where the settings file is.
pub(super) fn path() -> Option<std::path::PathBuf> {
    root().map(|r| r.join(FILE))
}

/// The From-line name for `address`, from disk (the default when nothing is set or the folder is unavailable).
#[must_use]
pub fn display_name(address: &str) -> String {
    path().map_or_else(|| default_name(address).to_owned(), |p| resolved(&p, address).display_name)
}
