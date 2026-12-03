//! The contacts logic, generic over the wire and the secret store, so the tests run on fakes and
//! never touch a network or a Keychain.
//!
//! The company mailboxes' address books are `CardDAV` collections on `SabreDAV`
//! (`/dav.php/addressbooks/<address>/<id>/`). They are read whole (a few hundred cards at most),
//! kept in memory per mailbox for ten minutes, and searched there: autocomplete never waits on the
//! network after the first call.

use std::{
    collections::{HashMap, HashSet},
    fmt::Write as _,
    sync::{
        Mutex, PoisonError,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};

use mailcraft_dav::{
    answer::{Entry, Multistatus},
    http::Secret,
    href::TrustedOrigin,
    request::{Endpoint, Kind, MAX_MULTIGET},
};
use sha2::{Digest, Sha256};

use crate::profile::SecretStore;

use super::{
    model::{BOOKS_HOME, CACHE_SECS, ConError, Contact, Creds, DAV_ORIGIN, DEFAULT_LIMIT, MAX_LIMIT, MAX_TEXT, PRODID},
    wire::{Req, Resp, Wire},
};

fn password(store: &impl SecretStore, address: &str) -> Option<String> {
    // The same key the mail feature keeps the mailbox password under: one login, three protocols.
    store.get(&crate::mail::model::secret_account(address)).ok().flatten().filter(|p| !p.is_empty())
}

fn creds(store: &impl SecretStore, address: &str) -> Result<Creds, ConError> {
    let m = crate::mail::model::mailbox(address).map_err(|_| ConError::BadAddress)?;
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

// ---- the cache ----

/// Each mailbox's contacts, kept in memory. One load at a time, so a burst of searches while the
/// first read is still running does not read the books again and again.
pub struct Cache {
    lists: Mutex<HashMap<String, (Instant, Vec<Contact>)>>,
    gate: tokio::sync::Mutex<()>,
    ttl: Duration,
}

impl Default for Cache {
    fn default() -> Self {
        Self::with_ttl(Duration::from_secs(CACHE_SECS))
    }
}

impl Cache {
    #[must_use]
    pub fn with_ttl(ttl: Duration) -> Self {
        Self { lists: Mutex::default(), gate: tokio::sync::Mutex::new(()), ttl }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<String, (Instant, Vec<Contact>)>> {
        self.lists.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn fresh(&self, mailbox: &str) -> Option<Vec<Contact>> {
        self.lock().get(mailbox).filter(|(at, _)| at.elapsed() < self.ttl).map(|(_, l)| l.clone())
    }

    /// Whatever is held, however old.
    fn any(&self, mailbox: &str) -> Option<Vec<Contact>> {
        self.lock().get(mailbox).map(|(_, l)| l.clone())
    }

    fn put(&self, mailbox: &str, list: Vec<Contact>) {
        self.lock().insert(mailbox.to_owned(), (Instant::now(), list));
    }

    fn push(&self, mailbox: &str, c: Contact) {
        if let Some((_, list)) = self.lock().get_mut(mailbox) {
            list.push(c);
        }
    }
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

/// Case-insensitive and Arabic-safe: lower case, no marks (tashkeel), no tatweel, one alef, one yaa
/// and one haa, so «أحمد» finds «احمد».
#[must_use]
pub fn fold(s: &str) -> String {
    s.chars()
        .filter(|c| !matches!(*c, '\u{064B}'..='\u{065F}' | '\u{0670}' | '\u{0640}'))
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'أ' | 'إ' | 'آ' => 'ا',
            'ى' => 'ي',
            'ة' => 'ه',
            other => other,
        })
        .collect()
}

/// How well folded `text` answers folded `q`: 0 starts with it, 1 a word of it starts with it,
/// 2 holds it; none otherwise.
fn grade(text: &str, q: &str) -> Option<u8> {
    if text.starts_with(q) {
        Some(0)
    } else if text.split(|c: char| !c.is_alphanumeric()).any(|w| !w.is_empty() && w.starts_with(q)) {
        Some(1)
    } else if text.contains(q) {
        Some(2)
    } else {
        None
    }
}

/// The best `limit` suggestions for `query` among `contacts`: prefix of a name or an address, then
/// word prefix, then contains; one row per address (the best), each narrowed to that address.
#[must_use]
pub fn rank(contacts: &[Contact], query: &str, limit: usize) -> Vec<Contact> {
    let q = fold(query.trim());
    if q.is_empty() {
        return Vec::new();
    }
    let mut hits: Vec<(u8, String, Contact)> = Vec::new();
    for c in contacts {
        let name = fold(&c.name);
        let by_name = grade(&name, &q);
        let by_org = c.org.as_deref().and_then(|o| fold(o).contains(&q).then_some(2));
        for e in &c.emails {
            let best = [by_name, by_org, grade(&fold(e), &q)].into_iter().flatten().min();
            if let Some(score) = best {
                let mut one = c.clone();
                one.emails = vec![e.clone()];
                hits.push((score, name.clone(), one));
            }
        }
    }
    // Stable: the best grade first, then the name, then the address; among equals, the first held.
    hits.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)).then_with(|| a.2.emails.cmp(&b.2.emails)));
    let mut seen = HashSet::new();
    hits.into_iter().filter(|(_, _, c)| seen.insert(c.emails[0].to_lowercase())).map(|(_, _, c)| c).take(limit).collect()
}

// ---- add ----

/// A plausible address: one `@`, a local part, a dotted domain, nothing a header or a card would
/// choke on. The server is the real judge; this keeps junk and injected lines out of a card.
///
/// # Errors
/// `invalid`.
pub fn clean_email(raw: &str) -> Result<String, ConError> {
    let e = raw.trim();
    let bad = |c: char| c.is_whitespace() || c.is_control() || matches!(c, '<' | '>' | ',' | ';' | ':' | '"' | '(' | ')' | '[' | ']' | '\\');
    if e.is_empty() || e.chars().count() > 254 || e.chars().any(bad) {
        return Err(ConError::Invalid);
    }
    let (local, domain) = e.split_once('@').ok_or(ConError::Invalid)?;
    let label_ok = |l: &str| !l.is_empty() && !l.starts_with('-') && !l.ends_with('-') && l.chars().all(|c| c.is_alphanumeric() || c == '-');
    let domain_ok = domain.contains('.') && domain.split('.').all(label_ok);
    if local.is_empty() || local.chars().count() > 64 || domain.contains('@') || !domain_ok {
        return Err(ConError::Invalid);
    }
    Ok(e.to_owned())
}

/// A one-line name, or the address's local part when there is none.
fn clean_name(raw: &str, email: &str) -> String {
    let one: String = raw.chars().filter(|c| !c.is_control() || c.is_whitespace()).collect();
    let one = one.split_whitespace().collect::<Vec<_>>().join(" ");
    let one: String = one.chars().take(MAX_TEXT).collect();
    if one.is_empty() { email.split('@').next().unwrap_or(email).to_owned() } else { one }
}

/// A fresh id in UUID form (version 4 bits), from the clock, a counter and the process.
fn new_uuid(seed: &str) -> String {
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, Ordering::Relaxed);
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    let mut h = Sha256::new();
    h.update(format!("{seed}|{now}|{n}|{}", std::process::id()));
    let digest = h.finalize();
    let mut b = [0u8; 16];
    b.copy_from_slice(&digest[..16]);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    let hex = b.iter().fold(String::new(), |mut acc, x| {
        let _ = write!(acc, "{x:02x}");
        acc
    });
    format!("{}-{}-{}-{}-{}", &hex[..8], &hex[8..12], &hex[12..16], &hex[16..20], &hex[20..])
}

fn escape(text: &str) -> String {
    text.replace('\\', "\\\\").replace(';', "\\;").replace(',', "\\,")
}

/// One line, folded at 75 octets on a character boundary (RFC 6350 §3.2), CRLF-ended.
fn fold_line(line: &str, out: &mut String) {
    let mut width = 0;
    for c in line.chars() {
        let n = c.len_utf8();
        if width + n > 74 {
            out.push_str("\r\n ");
            width = 1;
        }
        out.push(c);
        width += n;
    }
    out.push_str("\r\n");
}

/// The card for a new contact: vCard 4.0, or 3.0 for a server that takes only that.
#[must_use]
pub fn card(uid: &str, name: &str, email: &str, v4: bool) -> String {
    // The last word is the family name, the rest the given names: enough for sorting; FN is the truth.
    let (given, family) = name.rsplit_once(' ').unwrap_or(("", name));
    let mut out = String::new();
    let mut line = |l: &str| fold_line(l, &mut out);
    line("BEGIN:VCARD");
    line(if v4 { "VERSION:4.0" } else { "VERSION:3.0" });
    line(&format!("PRODID:{PRODID}"));
    line(&format!("UID:{uid}"));
    line(&format!("FN:{}", escape(name)));
    line(&format!("N:{};{};;;", escape(family), escape(given)));
    line(&if v4 { format!("EMAIL:{email}") } else { format!("EMAIL;TYPE=INTERNET:{email}") });
    line("END:VCARD");
    out
}

// ---- the commands' bodies ----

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
    for m in crate::mail::model::MAILBOXES {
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
