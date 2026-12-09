//! No network, no Keychain: the glue runs on fixtures and an in-memory wire and store.
//! The one live test (`contacts_live`) is ignored; it asks the real server and prints counts only.
#![allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right; the lint's `assert_eq!(x, [] as [T; 0])` needs Debug + PartialEq on every element type
#![allow(clippy::unused_async_trait_impl)] // the fakes implement async trait methods, so `async` is forced and nothing awaits

use std::{collections::HashMap, sync::Mutex, time::Duration};

use super::{
    model::{ConError, Contact},
    service::{self, Cache},
    wire::{Req, Resp, Wire},
};
use crate::{messages::model::secret_account, profile::SecretStore};

const HI: &str = "hi@databayt.org";
const SALES: &str = "sales@databayt.org";
const SECRET: &str = "s3cret-pass";

// ---- fakes ----

#[derive(Default)]
struct Store(Mutex<HashMap<String, String>>);

impl Store {
    fn with(addresses: &[&str]) -> Self {
        let s = Self::default();
        for a in addresses {
            s.set(&secret_account(a), SECRET).unwrap();
        }
        s
    }
}

impl SecretStore for Store {
    fn set(&self, account: &str, value: &str) -> Result<(), String> {
        self.0.lock().unwrap().insert(account.to_owned(), value.to_owned());
        Ok(())
    }
    fn get(&self, account: &str) -> Result<Option<String>, String> {
        Ok(self.0.lock().unwrap().get(account).cloned())
    }
}

/// Answers by (method, the end of the url); records what it was asked.
struct FakeWire {
    routes: Vec<(&'static str, String, Result<Resp, ConError>)>,
    seen: Mutex<Vec<Req>>,
}

impl FakeWire {
    fn new(routes: Vec<(&'static str, &str, Result<Resp, ConError>)>) -> Self {
        Self { routes: routes.into_iter().map(|(m, u, r)| (m, u.to_owned(), r)).collect(), seen: Mutex::default() }
    }
    fn seen(&self) -> Vec<Req> {
        self.seen.lock().unwrap().clone()
    }
    fn calls(&self, method: &str) -> usize {
        self.seen().iter().filter(|r| r.method == method).count()
    }
}

impl Wire for FakeWire {
    async fn send(&self, req: &Req) -> Result<Resp, ConError> {
        self.seen.lock().unwrap().push(req.clone());
        self.routes.iter().find(|(m, u, _)| *m == req.method && req.url.ends_with(u.as_str())).map_or(Err(ConError::Failed), |(_, _, r)| r.clone())
    }
}

#[allow(clippy::unnecessary_wraps)] // the fake's routes hold `Result`s
fn resp(status: u16, body: &str) -> Result<Resp, ConError> {
    Ok(Resp { status, etag: None, body: body.as_bytes().to_vec() })
}

fn header<'a>(r: &'a Req, name: &str) -> Option<&'a str> {
    r.headers.iter().find(|(n, _)| n.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
}

// ---- fixtures ----

const NS: &str = "xmlns:d=\"DAV:\" xmlns:card=\"urn:ietf:params:xml:ns:carddav\" xmlns:cs=\"http://calendarserver.org/ns/\"";

/// The home of `hi@`: two books (32 takes 3.0 and 4.0, 51 only 3.0 and is read-only), a plain
/// collection that is not a book.
fn home_xml(v: (&str, &str)) -> String {
    format!(
        r#"<?xml version="1.0" encoding="utf-8"?>
<d:multistatus {NS}>
 <d:response><d:href>/dav.php/addressbooks/hi@databayt.org/</d:href>
  <d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
 <d:response><d:href>/dav.php/addressbooks/hi@databayt.org/32/</d:href>
  <d:propstat><d:prop><d:resourcetype><d:collection/><card:addressbook/></d:resourcetype><d:displayname>Company</d:displayname>
   <card:supported-address-data>{}</card:supported-address-data>
   <d:current-user-privilege-set><d:privilege><d:all/></d:privilege></d:current-user-privilege-set></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
 <d:response><d:href>/dav.php/addressbooks/hi@databayt.org/51/</d:href>
  <d:propstat><d:prop><d:resourcetype><d:collection/><card:addressbook/></d:resourcetype><d:displayname>Shared</d:displayname>
   <card:supported-address-data>{}</card:supported-address-data>
   <d:current-user-privilege-set><d:privilege><d:read/></d:privilege></d:current-user-privilege-set></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
 <d:response><d:href>/dav.php/addressbooks/hi@databayt.org/trash/</d:href>
  <d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
</d:multistatus>"#,
        v.0, v.1
    )
}

fn types(versions: &[&str]) -> String {
    versions.iter().map(|v| format!("<card:address-data-type content-type=\"text/vcard\" version=\"{v}\"/>")).collect::<Vec<_>>().concat()
}

/// The default home: book 32 takes both, book 51 (read-only) takes 3.0 only.
fn home() -> String {
    home_xml((&types(&["3.0", "4.0"]), &types(&["3.0"])))
}

fn members(book: &str, names: &[&str]) -> String {
    let rows: String = names
        .iter()
        .map(|n| {
            format!(
                "<d:response><d:href>/dav.php/addressbooks/hi@databayt.org/{book}/{n}.vcf</d:href><d:propstat><d:prop><d:resourcetype/><d:getetag>\"e-{n}\"</d:getetag></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>"
            )
        })
        .collect::<Vec<_>>()
        .concat();
    format!(
        "<?xml version=\"1.0\"?><d:multistatus {NS}><d:response><d:href>/dav.php/addressbooks/hi@databayt.org/{book}/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/><card:addressbook/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>{rows}</d:multistatus>"
    )
}

fn with_cards(book: &str, items: &[(&str, &str)]) -> String {
    let rows: String = items
        .iter()
        .map(|(n, vcf)| {
            format!(
                "<d:response><d:href>/dav.php/addressbooks/hi@databayt.org/{book}/{n}.vcf</d:href><d:propstat><d:prop><d:getetag>\"e-{n}\"</d:getetag><card:address-data><![CDATA[{vcf}]]></card:address-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>"
            )
        })
        .collect::<Vec<_>>()
        .concat();
    format!("<?xml version=\"1.0\"?><d:multistatus {NS}>{rows}</d:multistatus>")
}

/// Two emails, an organisation.
const ADA: &str = "BEGIN:VCARD\r\nVERSION:3.0\r\nUID:ada-1\r\nFN:Ada Lovelace\r\nN:Lovelace;Ada;;;\r\nORG:Analytical Engines\r\n\
EMAIL;TYPE=INTERNET,WORK:ada@school.example\r\nEMAIL;TYPE=INTERNET,HOME:ada.l@home.example\r\nEND:VCARD\r\n";

/// No FN, only N.
const NO_FN: &str = "BEGIN:VCARD\r\nVERSION:3.0\r\nUID:grace-1\r\nN:Hopper;Grace;;;\r\nEMAIL:grace@navy.example\r\nEND:VCARD\r\n";

/// An Arabic name, vCard 4.0, no UID.
const AHMED: &str = "BEGIN:VCARD\r\nVERSION:4.0\r\nFN:أحمد بهاء\r\nEMAIL:ahmed@school.example\r\nEND:VCARD\r\n";

/// The same address as `ada` in another book.
const ADA_AGAIN: &str = "BEGIN:VCARD\r\nVERSION:3.0\r\nUID:ada-2\r\nFN:A. Lovelace\r\nEMAIL:ADA@school.example\r\nEND:VCARD\r\n";

type Routes = Vec<(&'static str, &'static str, Result<Resp, ConError>)>;

/// The standard server for `hi@`: the home, book 32 holds Ada, Grace and Ahmed, book 51 holds Ada's twin.
fn server(extra: Routes) -> FakeWire {
    let mut routes: Vec<(&'static str, String, Result<Resp, ConError>)> = vec![
        ("PROPFIND", "hi@databayt.org/".to_owned(), resp(207, &home())),
        ("PROPFIND", "/32/".to_owned(), resp(207, &members("32", &["ada", "grace", "ahmed"]))),
        ("REPORT", "/32/".to_owned(), resp(207, &with_cards("32", &[("ada", ADA), ("grace", NO_FN), ("ahmed", AHMED)]))),
        ("PROPFIND", "/51/".to_owned(), resp(207, &members("51", &["twin"]))),
        ("REPORT", "/51/".to_owned(), resp(207, &with_cards("51", &[("twin", ADA_AGAIN)]))),
    ];
    routes.extend(extra.into_iter().map(|(m, u, r)| (m, u.to_owned(), r)));
    FakeWire { routes, seen: Mutex::default() }
}

fn contact(name: &str, emails: &[&str], org: Option<&str>) -> Contact {
    Contact {
        uid: format!("u-{name}"),
        name: name.to_owned(),
        emails: emails.iter().map(|e| (*e).to_owned()).collect(),
        org: org.map(str::to_owned),
        book: "/b/".to_owned(),
        mailbox: HI.to_owned(),
    }
}

// ---- discovery ----

#[tokio::test]
async fn books_are_found_by_asking_the_home() {
    let (store, wire) = (Store::with(&[HI]), server(vec![]));
    let books = service::books(&store, &wire, HI).await.unwrap();
    let seen = wire.seen();
    assert_eq!(seen.len(), 1);
    assert_eq!(seen[0].method, "PROPFIND");
    assert_eq!(seen[0].url, "https://dav.privateemail.com/dav.php/addressbooks/hi@databayt.org/");
    assert_eq!(header(&seen[0], "depth"), Some("1"));
    assert!(header(&seen[0], "authorization").unwrap().starts_with("Basic "));
    // Two books; the plain collection and the home itself are not books.
    let hrefs: Vec<&str> = books.iter().map(|b| b.href.as_str()).collect();
    assert_eq!(hrefs, ["https://dav.privateemail.com/dav.php/addressbooks/hi@databayt.org/32/", "https://dav.privateemail.com/dav.php/addressbooks/hi@databayt.org/51/"]);
    assert_eq!(books.iter().map(|b| b.read_only).collect::<Vec<_>>(), [false, true]);
    assert_eq!(books.iter().map(|b| b.v4).collect::<Vec<_>>(), [true, false]);
}

#[tokio::test]
async fn a_mailbox_that_is_not_ours_or_not_connected_never_reaches_the_server() {
    let wire = server(vec![]);
    let store = Store::with(&[HI]);
    assert_eq!(service::books(&store, &wire, "someone@else.org").await.unwrap_err(), ConError::BadAddress);
    assert_eq!(service::books(&store, &wire, SALES).await.unwrap_err(), ConError::NotConnected);
    assert!(wire.seen().is_empty());
}

#[tokio::test]
async fn a_wrong_password_is_a_stable_code() {
    let (store, wire) = (Store::with(&[HI]), FakeWire::new(vec![("PROPFIND", "hi@databayt.org/", resp(401, ""))]));
    assert_eq!(service::list(&store, &wire, &Cache::default(), HI, false).await.unwrap_err(), ConError::BadPassword);
}

// ---- cards ----

#[tokio::test]
async fn list_reads_every_card_of_every_book() {
    let (store, wire, cache) = (Store::with(&[HI]), server(vec![]), Cache::default());
    let all = service::list(&store, &wire, &cache, HI, false).await.unwrap();
    // home + 2 × (members listing + multiget)
    assert_eq!(wire.calls("PROPFIND"), 3);
    assert_eq!(wire.calls("REPORT"), 2);
    let report = wire.seen().into_iter().find(|r| r.method == "REPORT").unwrap();
    assert!(String::from_utf8_lossy(&report.body).contains("addressbook-multiget"));
    assert_eq!(all.len(), 4);
    let by = |uid: &str| all.iter().find(|c| c.uid == uid).unwrap();
    // Several EMAIL lines, an organisation, the book it came from, the mailbox.
    let ada = by("ada-1");
    assert_eq!(ada.name, "Ada Lovelace");
    assert_eq!(ada.emails, ["ada@school.example", "ada.l@home.example"]);
    assert_eq!(ada.org.as_deref(), Some("Analytical Engines"));
    assert_eq!(ada.book, "https://dav.privateemail.com/dav.php/addressbooks/hi@databayt.org/32/");
    assert_eq!(ada.mailbox, HI);
    // FN missing: the name comes from N.
    assert_eq!(by("grace-1").name, "Grace Hopper");
    assert_eq!(by("grace-1").org, None);
    // Arabic, and a card with no UID gets one from where it lives.
    let ahmed = all.iter().find(|c| c.name == "أحمد بهاء").unwrap();
    assert_eq!(ahmed.emails, ["ahmed@school.example"]);
    assert!(ahmed.uid.contains("ahmed.vcf"));
    // The second book's card is read too.
    assert_eq!(by("ada-2").book, "https://dav.privateemail.com/dav.php/addressbooks/hi@databayt.org/51/");
}

#[tokio::test]
async fn a_card_with_no_name_and_no_n_is_named_by_its_address() {
    let bare = "BEGIN:VCARD\r\nVERSION:3.0\r\nUID:b\r\nEMAIL:only@x.example\r\nEND:VCARD\r\n";
    let (store, cache) = (Store::with(&[HI]), Cache::default());
    let wire = FakeWire::new(vec![
        ("PROPFIND", "hi@databayt.org/", resp(207, &home_xml((&types(&["3.0"]), "")))),
        ("PROPFIND", "/32/", resp(207, &members("32", &["b"]))),
        ("REPORT", "/32/", resp(207, &with_cards("32", &[("b", bare)]))),
        ("PROPFIND", "/51/", resp(207, &members("51", &[]))),
    ]);
    let all = service::list(&store, &wire, &cache, HI, false).await.unwrap();
    assert_eq!(all[0].name, "only@x.example");
}

#[tokio::test]
async fn the_list_is_kept_ten_minutes_unless_forced() {
    let (store, wire, cache) = (Store::with(&[HI]), server(vec![]), Cache::default());
    service::list(&store, &wire, &cache, HI, false).await.unwrap();
    let after_first = wire.seen().len();
    service::list(&store, &wire, &cache, HI, false).await.unwrap();
    assert_eq!(wire.seen().len(), after_first, "the second call is served from memory");
    service::list(&store, &wire, &cache, HI, true).await.unwrap();
    assert_eq!(wire.seen().len(), after_first * 2, "force reads again");

    // An old list is read again.
    let stale = Cache::with_ttl(Duration::ZERO);
    let wire = server(vec![]);
    service::list(&store, &wire, &stale, HI, false).await.unwrap();
    let n = wire.seen().len();
    service::list(&store, &wire, &stale, HI, false).await.unwrap();
    assert_eq!(wire.seen().len(), n * 2);
}

#[tokio::test]
async fn an_unreachable_server_serves_the_old_list() {
    let (store, cache) = (Store::with(&[HI]), Cache::with_ttl(Duration::ZERO));
    service::list(&store, &server(vec![]), &cache, HI, false).await.unwrap();
    let down = FakeWire::new(vec![("PROPFIND", "hi@databayt.org/", Err(ConError::Unreachable))]);
    let old = service::list(&store, &down, &cache, HI, false).await.unwrap();
    assert_eq!(old.len(), 4);
    // Nothing held and nothing reachable: the code.
    let empty = Cache::default();
    assert_eq!(service::list(&store, &down, &empty, HI, false).await.unwrap_err(), ConError::Unreachable);
}

// ---- search ----

#[test]
fn search_ranks_prefix_then_word_prefix_then_contains() {
    let people = vec![
        contact("Zed Ali", &["zed@x.example"], None),         // word prefix on "ali"
        contact("Alice Brown", &["alice@x.example"], None),   // name prefix
        contact("Natalie Wood", &["nw@x.example"], None),     // contains
        contact("Bob", &["ali.baba@x.example"], None),        // address prefix
        contact("Carol", &["c@x.example"], Some("Valiant")), // organisation contains
        contact("Nobody", &["nobody@x.example"], None),
    ];
    let names: Vec<String> = service::rank(&people, "ali", 8).into_iter().map(|c| c.name).collect();
    // Prefix (name or address) first, by name; then the word prefix; then the "contains" ones.
    assert_eq!(names, ["Alice Brown", "Bob", "Zed Ali", "Carol", "Natalie Wood"]);
}

#[test]
fn search_is_case_and_arabic_safe() {
    let people = vec![contact("أحمد بهاء", &["ahmed@school.example"], None), contact("مَحمّد الأمين", &["m@school.example"], None)];
    // The alef with a hamza and the plain one meet; so do upper and lower case.
    assert_eq!(service::rank(&people, "احمد", 8)[0].name, "أحمد بهاء");
    assert_eq!(service::rank(&people, "AHMED", 8)[0].name, "أحمد بهاء");
    // A word prefix, tashkeel and hamza ignored.
    assert_eq!(service::rank(&people, "الأمين", 8)[0].name, "مَحمّد الأمين");
    assert!(service::rank(&people, "", 8).is_empty());
    assert!(service::rank(&people, "   ", 8).is_empty());
}

#[test]
fn search_gives_one_row_per_address_and_narrows_each() {
    let people = vec![
        contact("Ada Lovelace", &["ada@school.example", "ada.l@home.example"], None),
        // The same address again, in another case, from another book: one row.
        contact("A. Lovelace", &["ADA@school.example"], None),
    ];
    let hits = service::rank(&people, "ada", 8);
    let addrs: Vec<String> = hits.iter().map(|c| c.emails[0].to_lowercase()).collect();
    assert_eq!(addrs, ["ada@school.example", "ada.l@home.example"]);
    assert!(hits.iter().all(|c| c.emails.len() == 1));
    // Equal grades go by name, so the first of the two cards sharing an address is the one kept.
    assert_eq!(hits[0].name, "A. Lovelace");
    assert_eq!(service::rank(&people, "ada", 1).len(), 1);
}

#[tokio::test]
async fn search_reads_the_mailboxes_that_have_a_password_and_skips_the_rest() {
    // Only hi@ is connected: sales@ is never called, and nothing errors.
    let (store, wire, cache) = (Store::with(&[HI]), server(vec![]), Cache::default());
    let hits = service::search(&store, &wire, &cache, "grace", None).await;
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].name, "Grace Hopper");
    assert!(wire.seen().iter().all(|r| r.url.contains("hi@databayt.org")));
    // Nothing connected at all: empty, no calls.
    let none = Store::default();
    let quiet = server(vec![]);
    assert!(service::search(&none, &quiet, &Cache::default(), "grace", None).await.is_empty());
    assert!(quiet.seen().is_empty());
    // A mailbox that fails does not fail the search.
    let broken = FakeWire::new(vec![]);
    assert!(service::search(&store, &broken, &Cache::default(), "grace", None).await.is_empty());
    // The default limit is 8.
    let many: Vec<Contact> = (0..20).map(|i| contact(&format!("Sam {i}"), &[&format!("sam{i}@x.example")], None)).collect();
    assert_eq!(service::rank(&many, "sam", 8).len(), 8);
}

// ---- add ----

#[tokio::test]
async fn add_puts_a_new_card_in_the_first_writable_book() {
    let (store, cache) = (Store::with(&[HI]), Cache::default());
    let wire = server(vec![("PUT", "", resp(201, ""))]);
    let made = service::add(&store, &wire, &cache, HI, "  Linus  Torvalds ", "linus@kernel.example").await.unwrap();
    assert_eq!(made.name, "Linus Torvalds");
    assert_eq!(made.emails, ["linus@kernel.example"]);
    assert_eq!((made.mailbox.as_str(), made.book.as_str()), (HI, "https://dav.privateemail.com/dav.php/addressbooks/hi@databayt.org/32/"));

    let put = wire.seen().into_iter().find(|r| r.method == "PUT").unwrap();
    assert_eq!(put.url, format!("https://dav.privateemail.com/dav.php/addressbooks/hi@databayt.org/32/{}.vcf", made.uid));
    assert_eq!(header(&put, "if-none-match"), Some("*"));
    assert!(header(&put, "content-type").unwrap().starts_with("text/vcard"));
    assert!(header(&put, "authorization").unwrap().starts_with("Basic "));
    // A UUID: 8-4-4-4-12, version 4.
    let parts: Vec<usize> = made.uid.split('-').map(str::len).collect();
    assert_eq!(parts, [8, 4, 4, 4, 12]);
    assert!(made.uid.split('-').nth(2).unwrap().starts_with('4'));

    // Book 32 takes 4.0: the body is a v4 card with our PRODID, the uid and the address.
    let body = String::from_utf8(put.body.clone()).unwrap();
    assert!(body.starts_with("BEGIN:VCARD\r\nVERSION:4.0\r\n"), "{body}");
    assert!(body.contains("PRODID:-//Databayt//Kun Machine//EN\r\n"));
    assert!(body.contains(&format!("UID:{}\r\n", made.uid)));
    assert!(body.contains("FN:Linus Torvalds\r\n") && body.contains("N:Torvalds;Linus;;;\r\n"));
    assert!(body.contains("EMAIL:linus@kernel.example\r\n") && body.ends_with("END:VCARD\r\n"));
    // What was written reads back as the contact we returned.
    let back = mailcraft_vcard::parse(&body);
    assert_eq!((back[0].name().as_str(), back[0].uid.as_str()), ("Linus Torvalds", made.uid.as_str()));
    assert_eq!(back[0].primary_email(), Some("linus@kernel.example"));

    // It is in memory now: the next search finds it without another read.
    let calls = wire.seen().len();
    let hits = service::search(&store, &wire, &cache, "linus", None).await;
    assert_eq!(hits.len(), 1);
    assert_eq!(wire.seen().len(), calls);
}

#[tokio::test]
async fn add_writes_vcard_3_when_the_book_takes_only_that() {
    let store = Store::with(&[HI]);
    let wire = FakeWire::new(vec![
        ("PROPFIND", "hi@databayt.org/", resp(207, &home_xml((&types(&["3.0"]), &types(&["3.0"]))))),
        ("PROPFIND", "/32/", resp(207, &members("32", &[]))),
        ("PROPFIND", "/51/", resp(207, &members("51", &[]))),
        ("PUT", "", resp(201, "")),
    ]);
    service::add(&store, &wire, &Cache::default(), HI, "Grace", "grace@navy.example").await.unwrap();
    let put = wire.seen().into_iter().find(|r| r.method == "PUT").unwrap();
    let body = String::from_utf8(put.body).unwrap();
    assert!(body.contains("VERSION:3.0\r\n") && body.contains("EMAIL;TYPE=INTERNET:grace@navy.example\r\n"), "{body}");
    // A single word is the family name.
    assert!(body.contains("FN:Grace\r\n") && body.contains("N:Grace;;;;\r\n"));
}

#[tokio::test]
async fn add_returns_the_existing_contact_for_a_known_address_and_writes_nothing() {
    let (store, wire, cache) = (Store::with(&[HI]), server(vec![]), Cache::default());
    // Another case of Ada's second address.
    let found = service::add(&store, &wire, &cache, HI, "Someone Else", "ADA.L@home.example").await.unwrap();
    assert_eq!((found.uid.as_str(), found.name.as_str()), ("ada-1", "Ada Lovelace"));
    assert_eq!(wire.calls("PUT"), 0);
}

#[tokio::test]
async fn add_refuses_a_bad_address_before_any_call_and_a_read_only_mailbox() {
    let (store, cache) = (Store::with(&[HI]), Cache::default());
    let wire = server(vec![]);
    for bad in ["", "no-at.example", "a@b", "a b@c.example", "a@@c.example", "x@c.example\r\nBCC:y@z.example", "<a@c.example>", "a@-c.example", "a@c..example", "@c.example"] {
        assert_eq!(service::add(&store, &wire, &cache, HI, "N", bad).await.unwrap_err(), ConError::Invalid, "{bad:?}");
    }
    assert!(wire.seen().is_empty());

    // Every book read-only.
    let only_read = FakeWire::new(vec![
        ("PROPFIND", "hi@databayt.org/", resp(207, &home_xml((&types(&["3.0"]), &types(&["3.0"]))).replace("<d:all/>", "<d:read/>"))),
        ("PROPFIND", "/32/", resp(207, &members("32", &[]))),
        ("PROPFIND", "/51/", resp(207, &members("51", &[]))),
    ]);
    assert_eq!(service::add(&store, &only_read, &Cache::default(), HI, "N", "n@x.example").await.unwrap_err(), ConError::Forbidden);
    assert_eq!(only_read.calls("PUT"), 0);
}

#[test]
fn clean_email_takes_plain_addresses() {
    for good in ["a@b.co", "first.last+tag@sub.example.org", " x@y.example ", "اسم@مثال.كوم"] {
        assert!(service::clean_email(good).is_ok(), "{good:?}");
    }
    assert_eq!(service::clean_email(" x@y.example ").unwrap(), "x@y.example");
}

#[test]
fn a_card_escapes_and_folds() {
    let long = "N".repeat(200);
    let text = service::card("u-1", &format!("Smith, Jr; {long}"), "a@b.example", true);
    assert!(text.contains("FN:Smith\\, Jr\\; "));
    assert!(text.split("\r\n").all(|l| l.len() <= 75), "no line is longer than 75 octets");
    // Folded lines join back into the card they came from.
    let back = mailcraft_vcard::parse(&text);
    assert_eq!(back[0].name(), format!("Smith, Jr; {long}"));
}

// ---- live ----

/// The app's own store when `hi@` is connected on this computer, else the login the operator keeps
/// in the Keychain for scripts (service `privateemail-imap`), held in memory only and never printed.
fn live_store() -> Store {
    use crate::profile::OsStore;

    let s = Store::default();
    let own = OsStore.get(&secret_account(HI)).ok().flatten().filter(|p| !p.is_empty());
    let pass = own.or_else(|| {
        let out = std::process::Command::new("security").args(["find-generic-password", "-s", "privateemail-imap", "-a", HI, "-w"]).output().ok()?;
        out.status.success().then(|| String::from_utf8_lossy(&out.stdout).trim_end_matches(['\r', '\n']).to_owned()).filter(|p| !p.is_empty())
    });
    if let Some(p) = pass {
        s.set(&secret_account(HI), &p).unwrap();
    }
    s
}

/// Against the real server with the `hi@` login. Prints counts only, never a name, an
/// address or a password. `cargo test contacts_live -- --ignored --nocapture`
#[tokio::test]
#[ignore = "talks to dav.privateemail.com with the Keychain login of hi@databayt.org"]
async fn contacts_live() {
    use super::wire::RealWire;

    let (store, wire, cache) = (live_store(), RealWire, Cache::default());
    let books = service::books(&store, &wire, HI).await.expect("books");
    let writable = books.iter().filter(|b| !b.read_only).count();
    let all = service::list(&store, &wire, &cache, HI, true).await.expect("list");
    let with_email = all.iter().filter(|c| !c.emails.is_empty()).count();
    println!("contacts_live: books={} writable={writable} cards={} with_email={with_email}", books.len(), all.len());

    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs();
    let email = format!("kun-test+{stamp}@databayt.org");
    let made = service::add(&store, &wire, &cache, HI, "Kun Test", &email).await.expect("add");
    let found = service::search(&store, &wire, &cache, &format!("kun-test+{stamp}"), None).await;
    println!("contacts_live: added=1 found_by_search={}", found.len());
    // Read back from the server, not from memory.
    let again = service::list(&store, &wire, &cache, HI, true).await.expect("list again");
    println!("contacts_live: cards_after_add={}", again.len());
    let removed = service::remove(&store, &wire, &cache, &made).await;
    let after = service::list(&store, &wire, &cache, HI, true).await.expect("list after");
    println!("contacts_live: deleted={} cards_after_delete={}", removed.is_ok(), after.len());
    removed.expect("delete");
    assert_eq!(again.len(), all.len() + 1);
    assert_eq!(after.len(), all.len());
    assert_eq!(found.len(), 1);
}
