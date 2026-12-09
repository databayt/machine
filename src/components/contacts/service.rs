//! The contacts logic, generic over the wire and the secret store, so the tests run on fakes and
//! never touch a network or a Keychain.
//!
//! The company mailboxes' address books are `CardDAV` collections on `SabreDAV`
//! (`/dav.php/addressbooks/<address>/<id>/`). They are read whole (a few hundred cards at most),
//! kept in memory per mailbox for ten minutes, and searched there: autocomplete never waits on the
//! network after the first call.

use std::collections::HashSet;

use mailcraft_dav::{
    answer::{Entry, Multistatus},
    http::Secret,
    href::TrustedOrigin,
    request::{Endpoint, Kind, MAX_MULTIGET},
};

use crate::profile::SecretStore;

pub use super::{
    cache::Cache,
    card::{card, clean_email},
    search::{fold, rank},
};
use super::{
    card::{clean_name, new_uuid},
    model::{BOOKS_HOME, ConError, Contact, Creds, DAV_ORIGIN, DEFAULT_LIMIT, MAX_LIMIT, MAX_TEXT},
    wire::{Req, Resp, Wire},
};

fn password(store: &impl SecretStore, address: &str) -> Option<String> {
    // The same key the mail feature keeps the mailbox password under: one login, three protocols.
    store.get(&crate::messages::model::secret_account(address)).ok().flatten().filter(|p| !p.is_empty())
}

fn creds(store: &impl SecretStore, address: &str) -> Result<Creds, ConError> {
    let m = crate::messages::model::mailbox(address).map_err(|_| ConError::BadAddress)?;
    let password = password(store, m.address).ok_or(ConError::NotConnected)?;
    Ok(Creds { address: m.address.to_owned(), password })
}

fn endpoint(c: &Creds) -> Result<Endpoint, ConError> {
    let origin = TrustedOrigin::from_account_settings(DAV_ORIGIN).map_err(|_| ConError::Failed)?;
    let secret = Secret::basic(&c.address, &c.password).map_err(|_| ConError::BadAddress)?;
    Ok(Endpoint::new(origin, Some(secret)))
}

fn home_of(address: &str) -> String {
    format!("{BOOKS_HOME}{address}/")
}

/// The statuses that mean the call worked.
fn ok(r: Resp) -> Result<Resp, ConError> {
    match r.status {
        200..=299 => Ok(r),
        401 => Err(ConError::BadPassword),
        403 => Err(ConError::Forbidden),
        404 | 410 => Err(ConError::NotFound),
        _ => Err(ConError::Failed),
    }
}

fn req_of(r: Result<mailcraft_dav::http::HttpRequest, mailcraft_dav::request::RequestError>) -> Result<Req, ConError> {
    r.map(|r| Req::of(&r)).map_err(|_| ConError::Invalid)
}


// ---- reading ----

/// An address book of a mailbox.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Book {
    pub href: String,
    pub read_only: bool,
    /// The server takes vCard 4.0 (or did not say what it takes).
    pub v4: bool,
}

fn book_of(e: &Entry) -> Book {
    // `supported-address-data` reads `type;version`. Only 3.0 reported: write 3.0.
    let v4 = e.address_data.is_empty() || e.address_data.iter().any(|d| d.ends_with(";4.0"));
    Book { href: e.href.clone(), read_only: e.read_only.unwrap_or(false), v4 }
}

/// The cards of a vCard resource, as contacts.
fn contacts_of(data: &str, href: &str, book: &str, mailbox: &str) -> Vec<Contact> {
    mailcraft_vcard::parse(data)
        .into_iter()
        .enumerate()
        .map(|(i, c)| {
            let mut seen = HashSet::new();
            let emails: Vec<String> = c
                .emails
                .iter()
                .map(|e| e.value.trim().to_owned())
                .filter(|e| !e.is_empty() && seen.insert(e.to_lowercase()))
                .collect();
            let name = Some(c.name()).filter(|n| !n.trim().is_empty()).or_else(|| emails.first().cloned()).unwrap_or_default();
            Contact {
                uid: if c.uid.trim().is_empty() { format!("{href}#{i}") } else { c.uid.trim().to_owned() },
                name,
                emails,
                org: Some(c.company.trim().to_owned()).filter(|o| !o.is_empty()),
                book: book.to_owned(),
                mailbox: mailbox.to_owned(),
            }
        })
        .collect()
}

/// One session: the endpoint, the mailbox and the wire.
struct Session<'w, W: Wire> {
    wire: &'w W,
    ep: Endpoint,
    me: String,
}

impl<'w, W: Wire> Session<'w, W> {
    fn open(store: &impl SecretStore, wire: &'w W, address: &str) -> Result<Self, ConError> {
        let c = creds(store, address)?;
        Ok(Self { wire, ep: endpoint(&c)?, me: c.address })
    }

    async fn call(&self, req: Result<Req, ConError>) -> Result<Resp, ConError> {
        ok(self.wire.send(&req?).await?)
    }

    /// The address books of this mailbox, found by asking its home, never by a remembered id.
    async fn books(&self) -> Result<Vec<Book>, ConError> {
        let home = self.ep.resolve(&home_of(&self.me)).map_err(|_| ConError::Invalid)?;
        let r = self.call(req_of(self.ep.propfind_collections(&home))).await?;
        let ms = Multistatus::parse(&r.body, self.ep.origin(), &home).map_err(|_| ConError::Failed)?;
        let root = self.ep.origin().path(&home).map_err(|_| ConError::Invalid)?;
        // Only books that sit under this mailbox's own home.
        let inside = |e: &&Entry| self.ep.resolve(&e.href).ok().and_then(|u| self.ep.origin().path(&u).ok()).is_some_and(|p| p.starts_with(&root));
        Ok(ms.members().filter(|e| e.is_addressbook && e.is_collection).filter(inside).map(book_of).collect())
    }

    async fn cards(&self, book: &Book) -> Result<Vec<Contact>, ConError> {
        let url = self.ep.resolve(&book.href).map_err(|_| ConError::Invalid)?;
        let listing = self.call(req_of(self.ep.propfind_members(&url))).await?;
        let ms = Multistatus::parse(&listing.body, self.ep.origin(), &url).map_err(|_| ConError::Failed)?;
        let hrefs: Vec<String> = ms.members().filter(|e| !e.is_collection).map(|e| e.href.clone()).collect();
        let mut out = Vec::new();
        for batch in hrefs.chunks(MAX_MULTIGET) {
            let refs: Vec<&str> = batch.iter().map(String::as_str).collect();
            let r = self.call(req_of(self.ep.multiget(Kind::AddressBook, &url, &refs))).await?;
            let got = Multistatus::parse(&r.body, self.ep.origin(), &url).map_err(|_| ConError::Failed)?;
            for e in got.members() {
                if let Some(data) = e.data.as_deref() {
                    out.extend(contacts_of(data, &e.href, &book.href, &self.me));
                }
            }
        }
        Ok(out)
    }

    async fn read_all(&self) -> Result<Vec<Contact>, ConError> {
        let mut out = Vec::new();
        for book in self.books().await? {
            out.extend(self.cards(&book).await?);
        }
        out.sort_by_cached_key(|c| (fold(&c.name), c.uid.clone()));
        Ok(out)
    }

    async fn put_card(&self, book: &Book, uid: &str, body: &str) -> Result<(), ConError> {
        let url = self.ep.resolve(&book.href).map_err(|_| ConError::Invalid)?;
        let (_, req) = self.ep.put_create(Kind::AddressBook, &url, uid, body).map_err(|_| ConError::Invalid)?;
        self.call(Ok(Req::of(&req))).await.map(|_| ())
    }

    async fn remove_card(&self, book: &Book, name: &str) -> Result<(), ConError> {
        let url = self.ep.resolve(&book.href).map_err(|_| ConError::Invalid)?;
        let card = format!("{}/{name}.vcf", url.trim_end_matches('/'));
        let got = self.call(req_of(self.ep.get(&card))).await?;
        let etag = got.etag.ok_or(ConError::Failed)?;
        let req = self.ep.delete(&url, &card, &etag).map_err(|_| ConError::Invalid)?;
        self.call(Ok(Req::of(&req))).await.map(|_| ())
    }
}

/// A mailbox's contacts: from memory while they are younger than the cache's age and `force` is
/// off, else read from the server (and, when the server cannot be reached, the older list).
async fn load(store: &impl SecretStore, wire: &impl Wire, cache: &Cache, address: &str, force: bool) -> Result<Vec<Contact>, ConError> {
    let session = Session::open(store, wire, address)?;
    let me = session.me.clone();
    if !force && let Some(l) = cache.fresh(&me) {
        return Ok(l);
    }
    let _one_at_a_time = cache.gate.lock().await;
    // Whoever held the gate may have just loaded it.
    if !force && let Some(l) = cache.fresh(&me) {
        return Ok(l);
    }
    match session.read_all().await {
        Ok(list) => {
            cache.put(&me, list.clone());
            Ok(list)
        }
        Err(ConError::Unreachable) => cache.any(&me).ok_or(ConError::Unreachable),
        Err(e) => Err(e),
    }
}

// ---- search ----

/// Every contact of a mailbox, in every one of its address books.
///
/// # Errors
/// `not_connected`, `bad_address`, `bad_password`, `unreachable`, `failed`.
pub async fn list(store: &impl SecretStore, wire: &impl Wire, cache: &Cache, address: &str, force: bool) -> Result<Vec<Contact>, ConError> {
    load(store, wire, cache, address, force).await
}

/// The best suggestions for `query` across every mailbox that has a stored password. A mailbox
/// that is not connected, or cannot be read just now, is skipped: autocomplete never errors.
pub async fn search(store: &impl SecretStore, wire: &impl Wire, cache: &Cache, query: &str, limit: Option<usize>) -> Vec<Contact> {
    let query: String = query.chars().take(MAX_TEXT).collect();
    if query.trim().is_empty() {
        return Vec::new();
    }
    let mut all: Vec<Contact> = Vec::new();
    for m in crate::messages::model::MAILBOXES {
        if password(store, m.address).is_none() {
            continue;
        }
        if let Ok(list) = load(store, wire, cache, m.address, false).await {
            all.extend(list);
        }
    }
    rank(&all, &query, limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT))
}

/// Files `name <email>` in the mailbox's first writable address book; an address the mailbox
/// already holds is returned as it is, nothing written.
///
/// # Errors
/// `invalid` for an address that is not one, `forbidden` when every book is read-only, plus the
/// connection codes.
pub async fn add(store: &impl SecretStore, wire: &impl Wire, cache: &Cache, address: &str, name: &str, email: &str) -> Result<Contact, ConError> {
    let email = clean_email(email)?;
    let existing = load(store, wire, cache, address, false).await?;
    if let Some(c) = existing.into_iter().find(|c| c.emails.iter().any(|e| e.eq_ignore_ascii_case(&email))) {
        return Ok(c);
    }
    let session = Session::open(store, wire, address)?;
    let book = session.books().await?.into_iter().find(|b| !b.read_only).ok_or(ConError::Forbidden)?;
    let (uid, name) = (new_uuid(&session.me), clean_name(name, &email));
    session.put_card(&book, &uid, &card(&uid, &name, &email, book.v4)).await?;
    let made = Contact { uid, name, emails: vec![email], org: None, book: book.href, mailbox: session.me.clone() };
    cache.push(&session.me, made.clone());
    Ok(made)
}

/// The address books of a mailbox (their count is what the live test reports).
///
/// # Errors
/// The connection codes.
pub async fn books(store: &impl SecretStore, wire: &impl Wire, address: &str) -> Result<Vec<Book>, ConError> {
    Session::open(store, wire, address)?.books().await
}

/// Takes a contact's card out of its address book and forgets the mailbox's cached list, so the next
/// read sees it gone.
///
/// # Errors
/// The connection codes, `not_found` when the card is gone, `forbidden` when the book is read-only.
pub async fn remove(store: &impl SecretStore, wire: &impl Wire, cache: &Cache, c: &Contact) -> Result<(), ConError> {
    let session = Session::open(store, wire, &c.mailbox)?;
    let book = Book { href: c.book.clone(), read_only: false, v4: true };
    session.remove_card(&book, &c.uid).await?;
    cache.lock().remove(&c.mailbox);
    Ok(())
}
