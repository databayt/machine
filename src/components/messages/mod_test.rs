//! No network, no Keychain: the logic runs on in-memory fakes of the store and the two wires.
#![allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right; the lint's `assert_eq!(x, [] as [T; 0])` needs Debug + PartialEq on every element type
#![allow(clippy::unused_async_trait_impl)] // the fakes implement async trait methods, so `async` is forced and nothing awaits

use std::{collections::HashMap, sync::Mutex};

use lettre::Message;

use super::{
    clean,
    files::{self, Allowed, OutFile},
    model::{
        Creds, FolderCount, FolderRole, IMAP_HOST, IMAP_PORT, MailError, MailFolder, PAGE_SIZE, SMTP_HOST, SMTP_PORT, SendRequest,
        clean_folder, clean_password, mailbox, secret_account,
    },
    parse, search,
    service::{self, FolderStatus, Imap, Raw, RawPage, Smtp},
    watch,
};
use crate::profile::SecretStore;

const HI: &str = "hi@databayt.org";
const SALES: &str = "sales@databayt.org";
const SECRET: &str = "s3cret-pass";

#[derive(Default)]
struct Store(Mutex<HashMap<String, String>>);

impl Store {
    fn with(address: &str) -> Self {
        let s = Self::default();
        s.set(&secret_account(address), SECRET).unwrap();
        s
    }
    fn has(&self, account: &str) -> bool {
        self.0.lock().unwrap().contains_key(account)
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

#[derive(Default)]
struct FakeImap {
    login: Option<MailError>,
    inbox: HashMap<u32, Vec<u8>>,
    folders: Vec<MailFolder>,
    page: Mutex<RawPage>,
    unseen: HashMap<String, Result<u32, MailError>>,
    counts: Vec<FolderStatus>,
    filing_fails: bool,
    answering_fails: bool,
    calls: Mutex<Vec<String>>,
    filed: Mutex<Vec<Vec<u8>>>,
}

impl FakeImap {
    fn log(&self, s: impl Into<String>) {
        self.calls.lock().unwrap().push(s.into());
    }
    fn calls(&self) -> Vec<String> {
        self.calls.lock().unwrap().clone()
    }
}

impl Imap for FakeImap {
    async fn login(&self, c: &Creds) -> Result<(), MailError> {
        self.log(format!("login {}", c.address));
        self.login.map_or(Ok(()), Err)
    }
    async fn folders(&self, _: &Creds) -> Result<Vec<MailFolder>, MailError> {
        self.log("folders");
        Ok(self.folders.clone())
    }
    async fn page(&self, _: &Creds, folder: &str, page: u32, criteria: Option<&str>) -> Result<RawPage, MailError> {
        self.log(format!("page {folder} {page} {}", criteria.unwrap_or("-")));
        Ok(self.page.lock().unwrap().clone())
    }
    async fn fetch(&self, _: &Creds, folder: &str, uid: u32, mark_seen: bool) -> Result<Raw, MailError> {
        self.log(format!("fetch {folder} {uid} seen={mark_seen}"));
        let bytes = self.inbox.get(&uid).cloned().ok_or(MailError::Failed)?;
        Ok(Raw { uid, seen: mark_seen, answered: false, attach: false, bytes })
    }
    async fn counts(&self, _: &Creds) -> Result<Vec<FolderStatus>, MailError> {
        self.log("counts");
        Ok(self.counts.clone())
    }
    async fn unseen(&self, c: &Creds) -> Result<u32, MailError> {
        self.unseen.get(&c.address).copied().unwrap_or(Ok(0))
    }
    async fn set_seen(&self, _: &Creds, folder: &str, uid: u32, seen: bool) -> Result<(), MailError> {
        self.log(format!("set_seen {folder} {uid} {seen}"));
        Ok(())
    }
    async fn set_answered(&self, _: &Creds, folder: &str, uid: u32) -> Result<(), MailError> {
        self.log(format!("set_answered {folder} {uid}"));
        if self.answering_fails { Err(MailError::Failed) } else { Ok(()) }
    }
    async fn move_to(&self, _: &Creds, folder: &str, uid: u32, to: FolderRole) -> Result<(), MailError> {
        self.log(format!("move {folder} {uid} {to:?}"));
        Ok(())
    }
    async fn remove(&self, _: &Creds, folder: &str, uid: u32) -> Result<(), MailError> {
        self.log(format!("remove {folder} {uid}"));
        Ok(())
    }
    async fn file_sent(&self, _: &Creds, raw: &[u8]) -> Result<(), MailError> {
        self.log("file_sent");
        if self.filing_fails {
            return Err(MailError::Failed);
        }
        self.filed.lock().unwrap().push(raw.to_vec());
        Ok(())
    }
}

#[derive(Default)]
struct FakeSmtp {
    fail: Option<MailError>,
    sent: Mutex<Vec<Vec<u8>>>,
}

impl Smtp for FakeSmtp {
    async fn send(&self, _: &Creds, message: Message) -> Result<(), MailError> {
        if let Some(e) = self.fail {
            return Err(e);
        }
        self.sent.lock().unwrap().push(message.formatted());
        Ok(())
    }
}

fn run<F: Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn request(to: &[&str], subject: &str, body: &str, reply: Option<u32>) -> SendRequest {
    SendRequest {
        address: HI.into(),
        to: to.iter().map(|s| (*s).to_owned()).collect(),
        cc: Vec::new(),
        bcc: Vec::new(),
        reply_to: None,
        subject: subject.into(),
        body: body.into(),
        html: None,
        from_name: None,
        in_reply_to: reply,
        in_reply_folder: None,
        attachments: Vec::new(),
        replace: None,
    }
}

const PLAIN: &[u8] = b"From: Sara Ali <sara@example.com>\r\nTo: hi@databayt.org\r\nSubject: =?UTF-8?B?2YXYsdit2KjYpyDYqNmD2YU=?=\r\nDate: Mon, 30 Nov 2026 10:00:00 +0000\r\nMessage-ID: <orig-1@example.com>\r\nReferences: <root@example.com>\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nHello   there,\r\n\r\nthis is the body of the message.\r\n";

const HTML_ONLY: &[u8] = b"From: a@example.com\r\nTo: hi@databayt.org\r\nSubject: Promo\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<html><head><style>p{color:red}</style></head><body><script>alert(1)</script><p>Hi &amp; welcome</p><p>Second line</p></body></html>\r\n";

const WITH_FILE: &[u8] = b"From: a@example.com\r\nTo: hi@databayt.org\r\nSubject: Invoice\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=\"B\"\r\n\r\n--B\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nSee attached.\r\n--B\r\nContent-Type: application/pdf; name=\"invoice.pdf\"\r\nContent-Disposition: attachment; filename=\"invoice.pdf\"\r\nContent-Transfer-Encoding: base64\r\n\r\nJVBERi0xLjQK\r\n--B--\r\n";

#[test]
fn the_host_and_ports_are_namecheap_private_email() {
    assert_eq!((IMAP_HOST, IMAP_PORT), ("mail.privateemail.com", 993));
    assert_eq!((SMTP_HOST, SMTP_PORT), ("mail.privateemail.com", 465));
}

#[test]
fn only_our_mailboxes_exist() {
    assert_eq!(mailbox("hi@databayt.org").unwrap().role, "general");
    assert_eq!(mailbox(" Sales@Databayt.org ").unwrap().address, SALES);
    assert_eq!(mailbox("hi@sajiyah.com").unwrap().role, "sajiyah");
    assert_eq!(mailbox("parent@sajiyah.com").unwrap_err(), MailError::BadAddress);
    assert_eq!(mailbox("someone@gmail.com").unwrap_err(), MailError::BadAddress);
}

#[test]
fn accounts_say_which_mailbox_has_a_password() {
    let store = Store::with(SALES);
    let a = service::accounts(&store);
    assert_eq!(a.len(), 3);
    assert!(!a[2].connected, "hi@databayt.org's twin on another domain has its own password");
    assert_eq!((a[0].address.as_str(), a[0].connected), (HI, false));
    assert_eq!((a[1].address.as_str(), a[1].connected), (SALES, true));
    // A blank value (a store that cannot delete) is not connected.
    store.set(&secret_account(SALES), "").unwrap();
    assert!(!service::accounts(&store)[1].connected);
}

#[test]
fn connect_stores_the_password_only_after_the_login_works() {
    let store = Store::default();
    let imap = FakeImap { login: Some(MailError::BadPassword), ..FakeImap::default() };
    assert_eq!(run(service::connect(&store, &imap, HI, "wrong")).unwrap_err(), MailError::BadPassword);
    assert!(!store.has("mail/hi@databayt.org"));

    let imap = FakeImap::default();
    run(service::connect(&store, &imap, HI, "good\n")).unwrap();
    assert_eq!(store.get("mail/hi@databayt.org").unwrap().as_deref(), Some("good"));
    assert_eq!(imap.calls(), vec!["login hi@databayt.org"]);
}

#[test]
fn connect_refuses_other_addresses_and_odd_passwords_without_calling_the_server() {
    let store = Store::default();
    let imap = FakeImap::default();
    assert_eq!(run(service::connect(&store, &imap, "x@y.com", "pw")).unwrap_err(), MailError::BadAddress);
    assert_eq!(run(service::connect(&store, &imap, HI, "")).unwrap_err(), MailError::BadPassword);
    assert_eq!(run(service::connect(&store, &imap, HI, "a\u{7}b")).unwrap_err(), MailError::BadPassword);
    assert!(imap.calls().is_empty());
    assert_eq!(clean_password("pa ss\r\n").unwrap(), "pa ss");
}

#[test]
fn an_unreachable_server_is_unreachable_not_a_bad_password() {
    let store = Store::default();
    let imap = FakeImap { login: Some(MailError::Unreachable), ..FakeImap::default() };
    assert_eq!(run(service::connect(&store, &imap, HI, "pw")).unwrap_err(), MailError::Unreachable);
}

#[test]
fn disconnect_forgets_the_password() {
    let store = Store::with(HI);
    service::disconnect(&store, HI).unwrap();
    assert!(!service::accounts(&store)[0].connected);
    assert_eq!(service::disconnect(&store, "x@y.com").unwrap_err(), MailError::BadAddress);
}

#[test]
fn a_mailbox_that_is_not_connected_cannot_list_read_or_send() {
    let store = Store::default();
    let imap = FakeImap::default();
    let smtp = FakeSmtp::default();
    assert_eq!(run(service::list(&store, &imap, HI, "INBOX", 0, None)).unwrap_err(), MailError::NotConnected);
    assert_eq!(run(service::read(&store, &imap, HI, "INBOX", 1, false, false)).unwrap_err(), MailError::NotConnected);
    assert_eq!(run(service::send(&store, &imap, &smtp, &request(&["a@b.com"], "s", "b", None), &[])).unwrap_err(), MailError::NotConnected);
    assert!(imap.calls().is_empty());
}

#[test]
fn the_list_summarizes_each_message_and_knows_when_there_is_more() {
    let store = Store::with(HI);
    let imap = FakeImap::default();
    *imap.page.lock().unwrap() = RawPage {
        total: PAGE_SIZE + 3,
        items: vec![Raw { uid: 9, seen: false, answered: true, attach: true, bytes: PLAIN.to_vec() }, Raw { uid: 4, seen: true, answered: false, attach: false, bytes: HTML_ONLY.to_vec() }],
        ..RawPage::default()
    };
    let p = run(service::list(&store, &imap, HI, "INBOX", 0, None)).unwrap();
    assert!(p.has_more);
    assert_eq!(p.items.len(), 2);
    let first = &p.items[0];
    assert_eq!((first.uid, first.seen, first.answered), (9, false, true));
    assert!(!p.items[1].answered);
    assert_eq!((first.from.name.as_str(), first.from.addr.as_str()), ("Sara Ali", "sara@example.com"));
    assert_eq!(first.subject, "مرحبا بكم");
    assert_eq!(first.snippet, "Hello there, this is the body of the message.");
    assert!(first.date.as_deref().unwrap().starts_with("2026-11-30T10:00:00"));
    let last = run(service::list(&store, &imap, HI, "Sent", 1, None)).unwrap();
    assert!(!last.has_more);
    assert_eq!(imap.calls(), vec!["page INBOX 0 -", "page Sent 1 -"]);
}

#[test]
fn a_snippet_is_about_140_characters_of_collapsed_text() {
    let s = parse::snippet(&format!("{}\n\n  tail", "word ".repeat(100)));
    assert_eq!(s.chars().count(), 140);
    assert!(!s.contains("  ") && !s.contains('\n'));
    assert_eq!(parse::snippet("  a \n b  "), "a b");
    assert_eq!(parse::snippet("مرحبا   بكم"), "مرحبا بكم");
}

#[test]
fn a_peek_read_leaves_the_message_unseen() {
    let store = Store::with(HI);
    let imap = FakeImap { inbox: HashMap::from([(7, PLAIN.to_vec())]), ..FakeImap::default() };
    run(service::read(&store, &imap, HI, "INBOX", 7, false, true)).unwrap();
    assert_eq!(imap.calls(), vec!["fetch INBOX 7 seen=false"]);
}

#[test]
fn reading_returns_text_only_and_marks_the_message_seen() {
    let store = Store::with(HI);
    let imap = FakeImap { inbox: HashMap::from([(1, HTML_ONLY.to_vec()), (2, WITH_FILE.to_vec())]), ..FakeImap::default() };
    let m = run(service::read(&store, &imap, HI, "INBOX", 1, false, false)).unwrap();
    let html = m.html.as_deref().unwrap();
    assert!(!html.contains("alert") && !html.contains("<script") && !html.contains("<style") && html.contains("Hi &amp; welcome"), "{html}");
    assert!(!m.body.contains('<') && !m.body.contains("alert") && !m.body.contains("color:red"), "{}", m.body);
    assert!(m.body.contains("Hi & welcome") && m.body.contains("Second line"));
    let m = run(service::read(&store, &imap, HI, "INBOX", 2, false, false)).unwrap();
    assert_eq!(m.body, "See attached.");
    assert_eq!(m.attachments.len(), 1);
    assert_eq!(m.attachments[0].name, "invoice.pdf");
    assert!(m.attachments[0].size > 0);
    assert_eq!(imap.calls(), vec!["fetch INBOX 1 seen=true", "fetch INBOX 2 seen=true"]);
}

#[test]
fn a_plain_part_wins_over_html_in_an_alternative() {
    let raw = b"From: a@b.com\r\nSubject: x\r\nContent-Type: multipart/alternative; boundary=\"X\"\r\n\r\n--X\r\nContent-Type: text/plain\r\n\r\nplain wins\r\n--X\r\nContent-Type: text/html\r\n\r\n<b>html loses</b>\r\n--X--\r\n";
    assert_eq!(parse::open(1, raw, false).body, "plain wins");
}

#[test]
fn a_reply_threads_to_its_original_and_says_re() {
    let store = Store::with(HI);
    let imap = FakeImap { inbox: HashMap::from([(7, PLAIN.to_vec())]), ..FakeImap::default() };
    let smtp = FakeSmtp::default();
    let req = request(&["sara@example.com"], "hello", "Thanks, Sara.", Some(7));
    let out = run(service::send(&store, &imap, &smtp, &req, &[])).unwrap();
    assert!(out.filed);
    let sent = String::from_utf8(smtp.sent.lock().unwrap()[0].clone()).unwrap();
    assert!(sent.contains("In-Reply-To: <orig-1@example.com>"), "{sent}");
    assert!(sent.contains("References: <root@example.com> <orig-1@example.com>"), "{sent}");
    assert!(sent.contains("Subject: Re: hello"), "{sent}");
    assert!(sent.contains("From: hi@databayt.org"));
    assert!(sent.contains("@databayt.org>"), "message id on our domain: {sent}");
    // The original is read without marking it seen, and the copy lands in Sent.
    assert_eq!(imap.calls(), vec!["fetch INBOX 7 seen=false", "file_sent", "set_answered INBOX 7"]);
    assert_eq!(imap.filed.lock().unwrap().len(), 1);
}

#[test]
fn a_failed_answered_flag_never_fails_the_send() {
    let store = Store::with(HI);
    let imap = FakeImap { inbox: HashMap::from([(7, PLAIN.to_vec())]), answering_fails: true, ..FakeImap::default() };
    let smtp = FakeSmtp::default();
    let req = request(&["sara@example.com"], "hello", "Thanks.", Some(7));
    let out = run(service::send(&store, &imap, &smtp, &req, &[])).unwrap();
    assert!(out.filed);
    assert_eq!(imap.calls().last().unwrap(), "set_answered INBOX 7");
}

#[test]
fn a_new_message_flags_nothing_answered() {
    let store = Store::with(HI);
    let imap = FakeImap::default();
    let smtp = FakeSmtp::default();
    run(service::send(&store, &imap, &smtp, &request(&["a@b.com"], "s", "b", None), &[])).unwrap();
    assert!(!imap.calls().iter().any(|c| c.starts_with("set_answered")));
}

#[test]
fn re_is_never_doubled() {
    assert_eq!(parse::reply_subject("Re: hi"), "Re: hi");
    assert_eq!(parse::reply_subject("RE: hi"), "RE: hi");
    assert_eq!(parse::reply_subject("hi"), "Re: hi");
}

#[test]
fn a_new_message_has_no_thread_headers() {
    let store = Store::with(SALES);
    let imap = FakeImap::default();
    let smtp = FakeSmtp::default();
    let mut req = request(&["a@b.com", "Name <c@d.com>"], "Quote", "Here it is", None);
    req.address = SALES.into();
    req.cc = vec!["e@f.com".into()];
    run(service::send(&store, &imap, &smtp, &req, &[])).unwrap();
    let sent = String::from_utf8(smtp.sent.lock().unwrap()[0].clone()).unwrap();
    assert!(!sent.contains("In-Reply-To") && sent.contains("Subject: Quote") && sent.contains("Cc: e@f.com"), "{sent}");
    assert!(sent.contains("From: sales@databayt.org"));
}

#[test]
fn an_arabic_message_survives_the_wire() {
    let store = Store::with(HI);
    let imap = FakeImap::default();
    let smtp = FakeSmtp::default();
    run(service::send(&store, &imap, &smtp, &request(&["a@b.com"], "عرض سعر", "مرحبا، هذا عرضنا.", None), &[])).unwrap();
    let wire = smtp.sent.lock().unwrap()[0].clone();
    let back = parse::open(1, &wire, false);
    assert_eq!(back.subject, "عرض سعر");
    assert_eq!(back.body, "مرحبا، هذا عرضنا.");
}

#[test]
fn sending_validates_before_it_touches_the_wire() {
    let store = Store::with(HI);
    let imap = FakeImap::default();
    let smtp = FakeSmtp::default();
    let go = |r: SendRequest| run(service::send(&store, &imap, &smtp, &r, &[])).unwrap_err();
    assert_eq!(go(request(&["not an address"], "s", "b", None)), MailError::BadAddress);
    assert_eq!(go(request(&[], "s", "b", None)), MailError::Empty);
    assert_eq!(go(request(&["a@b.com"], " ", " ", None)), MailError::Empty);
    assert_eq!(go(request(&["a@b.com"], "s", &"x".repeat(200_001), None)), MailError::TooLarge);
    assert_eq!(go(request(&["a@b.com"], &"s".repeat(301), "b", None)), MailError::TooLarge);
    let many: Vec<String> = (0..21).map(|i| format!("u{i}@b.com")).collect();
    let many: Vec<&str> = many.iter().map(String::as_str).collect();
    assert_eq!(go(request(&many, "s", "b", None)), MailError::TooLarge);
    assert!(smtp.sent.lock().unwrap().is_empty() && imap.calls().is_empty());
}

#[test]
fn a_header_injection_in_the_subject_stays_one_line() {
    let msg = service::build(HI, &request(&["a@b.com"], "hi\r\nBcc: evil@x.com", "b", None), None, &[]).unwrap();
    let wire = String::from_utf8(msg.formatted()).unwrap();
    assert!(!wire.contains("\r\nBcc:"), "{wire}");
}

#[test]
fn a_refused_send_reports_the_code_and_files_nothing() {
    let store = Store::with(HI);
    let imap = FakeImap::default();
    for code in [MailError::BadPassword, MailError::Unreachable, MailError::Rejected] {
        let smtp = FakeSmtp { fail: Some(code), ..FakeSmtp::default() };
        assert_eq!(run(service::send(&store, &imap, &smtp, &request(&["a@b.com"], "s", "b", None), &[])).unwrap_err(), code);
    }
    assert!(imap.calls().is_empty());
}

#[test]
fn a_failed_copy_does_not_turn_a_sent_mail_into_an_error() {
    let store = Store::with(HI);
    let imap = FakeImap { filing_fails: true, ..FakeImap::default() };
    let smtp = FakeSmtp::default();
    let out = run(service::send(&store, &imap, &smtp, &request(&["a@b.com"], "s", "b", None), &[])).unwrap();
    assert!(!out.filed);
    assert_eq!(smtp.sent.lock().unwrap().len(), 1);
}

#[test]
fn unread_adds_up_the_connected_mailboxes_and_ignores_a_broken_one() {
    let store = Store::with(HI);
    store.set(&secret_account(SALES), SECRET).unwrap();
    let imap = FakeImap {
        unseen: HashMap::from([(HI.to_owned(), Ok(3)), (SALES.to_owned(), Ok(4))]),
        ..FakeImap::default()
    };
    assert_eq!(run(service::unread(&store, &imap)), 7);
    let imap = FakeImap {
        unseen: HashMap::from([(HI.to_owned(), Ok(3)), (SALES.to_owned(), Err(MailError::Unreachable))]),
        ..FakeImap::default()
    };
    assert_eq!(run(service::unread(&store, &imap)), 3);
    assert_eq!(run(service::unread(&Store::default(), &imap)), 0);
}

#[test]
fn counts_list_each_folder_and_skip_one_whose_status_fails() {
    let store = Store::with(HI);
    let imap = FakeImap {
        counts: vec![
            ("INBOX".to_owned(), Ok((12, 3))),
            ("Parent".to_owned(), Err(MailError::Failed)),
            ("Sent".to_owned(), Ok((5, 0))),
        ],
        ..FakeImap::default()
    };
    let got = run(service::counts(&store, &imap, HI)).unwrap();
    assert_eq!(
        got,
        vec![
            FolderCount { name: "INBOX".to_owned(), total: 12, unseen: 3 },
            FolderCount { name: "Sent".to_owned(), total: 5, unseen: 0 },
        ]
    );
    assert_eq!(imap.calls(), vec!["counts"]);
}

#[test]
fn counts_need_a_connected_mailbox() {
    let imap = FakeImap::default();
    assert_eq!(run(service::counts(&Store::default(), &imap, HI)).unwrap_err(), MailError::NotConnected);
    assert_eq!(imap.calls(), Vec::<String>::new());
}

#[test]
fn errors_and_credentials_never_carry_the_password() {
    let c = Creds { address: HI.into(), password: SECRET.into() };
    assert!(!format!("{c:?}").contains(SECRET));
    for e in [MailError::BadPassword, MailError::Unreachable, MailError::NotConnected, MailError::BadAddress, MailError::Store] {
        assert!(!format!("{e} {e:?}").contains(SECRET));
    }
    assert_eq!(serde_json::to_string(&MailError::BadPassword).unwrap(), "\"bad_password\"");
    assert_eq!(serde_json::to_string(&FolderRole::Inbox).unwrap(), "\"inbox\"");
    assert_eq!(serde_json::from_str::<FolderRole>("\"trash\"").unwrap(), FolderRole::Trash);
}

// ---------------------------------------------------------------------------------------------
// search box

#[test]
fn the_search_box_becomes_one_imap_search() {
    let c = |q: &str| search::criteria(q);
    assert_eq!(c("   "), None);
    assert_eq!(c("invoice").as_deref(), Some("TEXT \"invoice\""));
    assert_eq!(
        c("from:sara to:hi@databayt.org subject:\"price list\" budget").as_deref(),
        Some("FROM \"sara\" TO \"hi@databayt.org\" SUBJECT \"price list\" TEXT \"budget\"")
    );
    assert_eq!(c("has:attachment").as_deref(), Some("HEADER Content-Type \"multipart/mixed\""));
    assert_eq!(c("after:2026-01-05 before:2026-12-31").as_deref(), Some("SINCE 5-Jan-2026 BEFORE 31-Dec-2026"));
    // A space after the colon still reads as a filter; keys are case-insensitive.
    assert_eq!(c("FROM: sara").as_deref(), Some("FROM \"sara\""));
    // "words in quotes" stay one term.
    assert_eq!(c("\"two words\" x").as_deref(), Some("TEXT \"two words\" TEXT \"x\""));
}

#[test]
fn a_bad_date_or_unknown_filter_is_just_text() {
    assert_eq!(search::criteria("after:2026-13-01").as_deref(), Some("TEXT \"after:2026-13-01\""));
    assert_eq!(search::criteria("before:2026-02-30").as_deref(), Some("TEXT \"before:2026-02-30\""));
    assert!(search::Day::parse("2028-02-29").is_some());
    assert!(search::Day::parse("2027-02-29").is_none());
    assert!(search::Day::parse("2026-1-5").is_none());
    assert_eq!(search::criteria("label:work").as_deref(), Some("TEXT \"label:work\""));
    assert_eq!(search::criteria("has:nothing").as_deref(), Some("TEXT \"has:nothing\""));
}

#[test]
fn search_text_cannot_break_out_of_its_quotes() {
    let c = search::criteria("a\"b\\c").unwrap();
    assert_eq!(c, "TEXT \"ab\\\\c\"");
    let c = search::criteria("subject:x\u{0}y\r\nz").unwrap();
    assert!(!c.contains('\r') && !c.contains('\n') && !c.contains('\0'), "{c:?}");
    let long = "w ".repeat(2000);
    assert!(search::parse(&long).text.len() <= 20);
}

#[test]
fn arabic_search_asks_for_utf8() {
    assert_eq!(search::criteria("subject:عرض").as_deref(), Some("CHARSET UTF-8 SUBJECT \"عرض\""));
    assert!(!search::criteria("plain").unwrap().starts_with("CHARSET"));
}

#[test]
fn the_list_passes_the_search_down_and_an_empty_box_is_the_plain_folder() {
    let store = Store::with(HI);
    let imap = FakeImap::default();
    run(service::list(&store, &imap, HI, "Archive", 0, Some("from:sara"))).unwrap();
    run(service::list(&store, &imap, HI, "INBOX", 0, Some("  "))).unwrap();
    run(service::list(&store, &imap, HI, "INBOX", 1, None)).unwrap();
    assert_eq!(imap.calls(), vec!["page Archive 0 FROM \"sara\"", "page INBOX 0 -", "page INBOX 1 -"]);
}

// ---------------------------------------------------------------------------------------------
// HTML

fn no_cids() -> HashMap<String, String> {
    HashMap::new()
}

#[test]
fn html_loses_scripts_forms_handlers_and_frames() {
    let dirty = "<p onclick=\"x()\" style=\"color:red\">Hi</p><script>alert(1)</script><style>p{background:url(//e/x)}</style>\
        <form action=\"//evil\"><input name=a><button>go</button></form><iframe src=\"//evil\"></iframe>\
        <object data=\"//e\"></object><embed src=\"//e\"><svg onload=\"x()\"><script>1</script></svg>\
        <a href=\"javascript:alert(1)\">j</a><a href=\"data:text/html,<script>1</script>\">d</a><a href=\"https://ok.example/x\">ok</a>\
        <a href=\"mailto:a@b.com\">m</a><meta http-equiv=\"refresh\" content=\"0;url=//e\"><link rel=stylesheet href=\"//e\">";
    let out = clean::clean(dirty, &no_cids(), false).html;
    for bad in ["script", "alert", "onclick", "<form", "<input", "<button", "<iframe", "<object", "<embed", "<svg", "onload", "javascript:", "data:text", "<meta", "<link", "url(", "<style", "//evil"] {
        assert!(!out.contains(bad), "{bad} survived: {out}");
    }
    assert!(out.contains("style=\"color:red\""), "{out}");
    assert!(out.contains("href=\"https://ok.example/x\"") && out.contains("href=\"mailto:a@b.com\""), "{out}");
    assert!(out.contains("target=\"_blank\"") && out.contains("noopener"), "{out}");
}

#[test]
fn a_style_that_can_fetch_or_run_is_dropped() {
    for css in ["background:url(http://t/x.gif)", "background: URL( 'http://t' )", "width:expression(alert(1))", "behavior:url(x)", "color:red;background-image:image-set(\"a\" 1x)", "b\\61ckground:u\\72l(x)"] {
        let out = clean::clean(&format!("<p style=\"{css}\">x</p>"), &no_cids(), false).html;
        assert!(!out.contains("style="), "{css} -> {out}");
    }
}

#[test]
fn remote_images_are_blocked_until_the_user_asks() {
    let html = "<img src=\"https://tracker.example/p.gif\" width=1><img src=\"//tracker.example/q.gif\"><img src=\"http://t/r.png\">";
    let blocked = clean::clean(html, &no_cids(), false);
    assert!(blocked.remote_blocked);
    assert!(!blocked.html.contains("tracker.example") && !blocked.html.contains("http://t"), "{}", blocked.html);
    assert!(blocked.html.contains("data:image/svg+xml"), "{}", blocked.html);
    // Allowed: http and https load; a protocol-relative URL is still not a URL we vouch for.
    let shown = clean::clean("<img src=\"https://tracker.example/p.gif\"><img src=\"http://t/r.png\">", &no_cids(), true);
    assert!(!shown.remote_blocked);
    assert!(shown.html.contains("https://tracker.example/p.gif") && shown.html.contains("http://t/r.png"), "{}", shown.html);
    assert!(clean::clean("<img src=\"//t/q.gif\">", &no_cids(), true).remote_blocked);
    // A page without images blocks nothing.
    assert!(!clean::clean("<p>x</p>", &no_cids(), false).remote_blocked);
}

#[test]
fn cid_images_become_data_uris_and_unknown_ones_are_blocked() {
    let cids = HashMap::from([("logo@x".to_owned(), "data:image/png;base64,AAAA".to_owned())]);
    let out = clean::clean("<img src=\"cid:LOGO@x\"><img src=\"cid:gone\">", &cids, false);
    assert!(out.html.contains("data:image/png;base64,AAAA"), "{}", out.html);
    assert!(!out.html.contains("cid:"), "{}", out.html);
    assert!(!out.remote_blocked);
}

#[test]
fn arabic_html_keeps_its_text_and_direction() {
    let out = clean::clean("<div dir=\"rtl\"><p>مرحبا بكم</p></div>", &no_cids(), false).html;
    assert!(out.contains("مرحبا بكم") && out.contains("dir=\"rtl\""), "{out}");
}

const WITH_CID: &[u8] = b"From: a@example.com\r\nTo: hi@databayt.org\r\nSubject: Logo\r\nMIME-Version: 1.0\r\nContent-Type: multipart/related; boundary=\"R\"\r\n\r\n--R\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<p>Hello</p><img src=\"cid:logo1\"><img src=\"https://t.example/p.gif\">\r\n--R\r\nContent-Type: image/png; name=\"logo.png\"\r\nContent-ID: <logo1>\r\nContent-Disposition: inline; filename=\"logo.png\"\r\nContent-Transfer-Encoding: base64\r\n\r\niVBORw0KGgo=\r\n--R--\r\n";

#[test]
fn an_inline_picture_is_inlined_not_listed_and_a_remote_one_is_held_back() {
    let m = parse::open(1, WITH_CID, false);
    let html = m.html.unwrap();
    assert!(html.contains("data:image/png;base64,iVBORw0KGgo="), "{html}");
    assert!(!html.contains("t.example"), "{html}");
    assert!(m.remote_blocked);
    assert!(m.attachments.is_empty(), "{:?}", m.attachments);
    assert!(parse::open(1, WITH_CID, true).html.unwrap().contains("https://t.example/p.gif"));
}

#[test]
fn a_text_only_message_has_no_html_and_a_plain_alternative_keeps_its_text() {
    assert_eq!(parse::open(1, PLAIN, false).html, None);
    let alt = b"From: a@b.com\r\nSubject: x\r\nContent-Type: multipart/alternative; boundary=\"X\"\r\n\r\n--X\r\nContent-Type: text/plain\r\n\r\nplain text\r\n--X\r\nContent-Type: text/html\r\n\r\n<b>rich</b>\r\n--X--\r\n";
    let m = parse::open(1, alt, false);
    assert_eq!(m.body, "plain text");
    assert!(m.html.unwrap().contains("<b>rich</b>"));
}

#[test]
fn attachments_carry_a_part_a_size_and_a_type_and_can_be_pulled_out() {
    let m = parse::open(2, WITH_FILE, false);
    assert_eq!(m.attachments.len(), 1);
    let a = &m.attachments[0];
    assert_eq!((a.part, a.name.as_str(), a.mime.as_str()), (0, "invoice.pdf", "application/pdf"));
    let (name, bytes) = parse::attachment(WITH_FILE, a.part).unwrap();
    assert_eq!((name.as_str(), bytes.as_slice()), ("invoice.pdf", b"%PDF-1.4\n".as_slice()));
    assert!(parse::attachment(WITH_FILE, 5).is_none());
}

const INVITE: &[u8] = b"From: Org <o@example.com>\r\nTo: hi@databayt.org\r\nSubject: Invitation: sync\r\nMIME-Version: 1.0\r\nContent-Type: multipart/alternative; boundary=\"C\"\r\n\r\n--C\r\nContent-Type: text/plain\r\n\r\nYou are invited.\r\n--C\r\nContent-Type: text/calendar; method=REQUEST; charset=utf-8\r\n\r\nBEGIN:VCALENDAR\r\nMETHOD:REQUEST\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:sync\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n--C--\r\n";

#[test]
fn a_calendar_part_is_exposed_raw_and_nothing_else_changes() {
    let m = parse::open(3, INVITE, false);
    let ics = m.invite_ics.as_deref().unwrap();
    assert!(ics.starts_with("BEGIN:VCALENDAR") && ics.contains("SUMMARY:sync") && ics.contains("METHOD:REQUEST"), "{ics}");
    assert_eq!(m.body, "You are invited.");
    assert_eq!(parse::open(3, PLAIN, false).invite_ics, None);
    let json = serde_json::to_value(&m).unwrap();
    assert!(json.get("inviteIcs").is_some() && json.get("remoteBlocked").is_some());
    assert!(serde_json::to_value(parse::open(1, PLAIN, false)).unwrap().get("inviteIcs").is_none());
}

#[test]
fn the_list_row_carries_the_thread_headers() {
    let raw = b"From: a@b.com\r\nSubject: Re: x\r\nMessage-ID: <c@b.com>\r\nIn-Reply-To: <b@b.com>\r\nReferences: <a@b.com> <b@b.com>\r\n\r\nhi\r\n";
    let s = parse::summarize(5, false, false, true, raw);
    assert_eq!(s.message_id.as_deref(), Some("<c@b.com>"));
    assert_eq!(s.in_reply_to.as_deref(), Some("<b@b.com>"));
    assert_eq!(s.references, vec!["<a@b.com>", "<b@b.com>"]);
    assert!(s.has_attachments);
    let json = serde_json::to_value(&s).unwrap();
    assert!(json.get("messageId").is_some() && json.get("hasAttachments").is_some() && json.get("inReplyTo").is_some());
}

// ---------------------------------------------------------------------------------------------
// folders

fn named(v: &[(&[&str], &str)]) -> Vec<(Vec<String>, String)> {
    v.iter().map(|(a, n)| (a.iter().map(|s| (*s).to_owned()).collect(), (*n).to_owned())).collect()
}

#[test]
fn folders_get_their_roles_from_flags_then_names_and_come_in_order() {
    let f = parse::folders_of(&named(&[
        (&[], "Spam"),
        (&["\\Trash"], "Deleted Items"),
        (&[], "Projects"),
        (&["\\Sent"], "Gesendet"),
        (&[], "Sent"),
        (&[], "INBOX"),
        (&[], "Archive"),
        (&["\\Noselect"], "Parent"),
        (&[], "Drafts"),
    ]));
    let order: Vec<(&str, FolderRole)> = f.iter().map(|x| (x.name.as_str(), x.role)).collect();
    assert_eq!(
        order,
        vec![
            ("INBOX", FolderRole::Inbox),
            ("Drafts", FolderRole::Drafts),
            ("Gesendet", FolderRole::Sent),
            ("Archive", FolderRole::Archive),
            ("Spam", FolderRole::Junk),
            ("Deleted Items", FolderRole::Trash),
            ("Projects", FolderRole::Other),
            // The flag won: a plain "Sent" is just a folder once another one is the flagged Sent.
            ("Sent", FolderRole::Other),
        ]
    );
    assert_eq!(parse::pick_role(&f, FolderRole::Sent).as_deref(), Some("Gesendet"));
    assert_eq!(parse::pick_role(&f, FolderRole::Trash).as_deref(), Some("Deleted Items"));
    assert_eq!(parse::pick_role(&parse::folders_of(&named(&[(&[], "INBOX"), (&[], "Sent Items")])), FolderRole::Sent).as_deref(), Some("Sent Items"));
    assert_eq!(parse::pick_role(&parse::folders_of(&named(&[(&[], "INBOX")])), FolderRole::Sent), None);
}

#[test]
fn a_folder_name_reads_in_its_own_letters() {
    assert_eq!(parse::decode_utf7("Archive"), "Archive");
    assert_eq!(parse::decode_utf7("Caf&AOk-"), "Café");
    assert_eq!(parse::decode_utf7("&-Tom &- Jerry"), "&Tom & Jerry");
    assert_eq!(parse::decode_utf7("&BkUGMQYoBkc-"), "\u{645}\u{631}\u{628}\u{647}");
    assert_eq!(parse::decode_utf7("bad&!!!-"), "bad&!!!-");
    assert_eq!(parse::decode_utf7("open&AOk"), "open&AOk");
    let f = parse::folders_of(&named(&[(&[], "INBOX"), (&[], "Caf&AOk-")]));
    assert_eq!((f[1].name.as_str(), f[1].label.as_str()), ("Caf&AOk-", "Café"));
}

#[test]
fn a_folder_name_cannot_carry_a_line_break() {
    assert_eq!(clean_folder(" Archive ").unwrap(), "Archive");
    for bad in ["", "  ", "a\r\nb", "a\u{0}b"] {
        assert_eq!(clean_folder(bad).unwrap_err(), MailError::Failed, "{bad:?}");
    }
    assert_eq!(clean_folder(&"x".repeat(201)).unwrap_err(), MailError::Failed);
}

#[test]
fn folders_flags_moves_and_deletes_go_through_the_wire_by_name() {
    let store = Store::with(HI);
    let imap = FakeImap {
        folders: parse::folders_of(&named(&[(&[], "INBOX"), (&[], "Trash")])),
        ..FakeImap::default()
    };
    assert_eq!(run(service::folders(&store, &imap, HI)).unwrap().len(), 2);
    run(service::set_seen(&store, &imap, HI, "INBOX", 4, false)).unwrap();
    run(service::move_to(&store, &imap, HI, "INBOX", 4, FolderRole::Trash)).unwrap();
    run(service::delete(&store, &imap, HI, "Trash", 4)).unwrap();
    assert_eq!(imap.calls(), vec!["folders", "set_seen INBOX 4 false", "move INBOX 4 Trash", "remove Trash 4"]);
    // `other` is not a place to move to; a bad folder never reaches the wire; no password, no call.
    assert_eq!(run(service::move_to(&store, &imap, HI, "INBOX", 4, FolderRole::Other)).unwrap_err(), MailError::Failed);
    assert_eq!(run(service::delete(&store, &imap, HI, "a\nb", 4)).unwrap_err(), MailError::Failed);
    assert_eq!(imap.calls().len(), 4);
    assert_eq!(run(service::folders(&Store::default(), &imap, HI)).unwrap_err(), MailError::NotConnected);
}

// ---------------------------------------------------------------------------------------------
// files

#[test]
fn a_download_name_cannot_leave_its_folder_or_hide() {
    assert_eq!(files::safe_name("../../etc/passwd"), "passwd");
    assert_eq!(files::safe_name("C:\\Users\\x\\a.pdf"), "a.pdf");
    assert_eq!(files::safe_name(".bashrc"), "bashrc");
    assert_eq!(files::safe_name("a:b*c?.txt"), "a_b_c_.txt");
    assert_eq!(files::safe_name(""), "attachment");
    assert_eq!(files::safe_name("..."), "attachment");
    assert_eq!(files::safe_name("عرض سعر.pdf"), "عرض سعر.pdf");
    let long = format!("{}.pdf", "x".repeat(300));
    let cut = files::safe_name(&long);
    assert!(cut.chars().count() <= 106 && cut.to_lowercase().ends_with(".pdf"), "{cut}");
}

#[test]
fn a_download_never_overwrites_and_lands_where_asked() {
    let dir = tempfile::tempdir().unwrap();
    let a = files::save_into(dir.path(), "invoice.pdf", b"one").unwrap();
    let b = files::save_into(dir.path(), "invoice.pdf", b"two").unwrap();
    let c = files::save_into(dir.path(), "../invoice.pdf", b"three").unwrap();
    assert_eq!(a.file_name().unwrap(), "invoice.pdf");
    assert_eq!(b.file_name().unwrap(), "invoice (2).pdf");
    assert_eq!(c.file_name().unwrap(), "invoice (3).pdf");
    assert_eq!(std::fs::read(&a).unwrap(), b"one");
    assert_eq!(std::fs::read(&b).unwrap(), b"two");
    assert!(files::save_into(&dir.path().join("new/sub"), "x.txt", b"x").unwrap().exists());
}

#[test]
fn download_pulls_the_attachment_from_the_message_into_the_folder() {
    let store = Store::with(HI);
    let imap = FakeImap { inbox: HashMap::from([(2, WITH_FILE.to_vec())]), ..FakeImap::default() };
    let dir = tempfile::tempdir().unwrap();
    let p = run(service::download(&store, &imap, HI, "INBOX", 2, 0, dir.path())).unwrap();
    assert_eq!(std::fs::read(&p).unwrap(), b"%PDF-1.4\n");
    assert_eq!(p.file_name().unwrap(), "invoice.pdf");
    assert_eq!(run(service::download(&store, &imap, HI, "INBOX", 2, 9, dir.path())).unwrap_err(), MailError::Failed);
    // Read without marking it seen.
    assert_eq!(imap.calls()[0], "fetch INBOX 2 seen=false");
}

#[test]
fn only_files_the_picker_handed_out_can_be_attached() {
    let dir = tempfile::tempdir().unwrap();
    let f = dir.path().join("quote.pdf");
    std::fs::write(&f, b"%PDF").unwrap();
    let secret = dir.path().join("id_rsa");
    std::fs::write(&secret, b"key").unwrap();
    let allowed = Allowed::default();
    let picked = files::describe(&f, &allowed).unwrap();
    assert_eq!((picked.name.as_str(), picked.size), ("quote.pdf", 4));
    let ok = files::load(std::slice::from_ref(&picked.path), &allowed).unwrap();
    assert_eq!((ok[0].name.as_str(), ok[0].mime.as_str(), ok[0].bytes.as_slice()), ("quote.pdf", "application/pdf", b"%PDF".as_slice()));
    assert_eq!(files::load(&[secret.to_string_lossy().into_owned()], &allowed).unwrap_err(), MailError::Failed);
    assert!(files::describe(dir.path(), &allowed).is_none(), "a folder is not a file");
    let too_many: Vec<String> = (0..11).map(|_| picked.path.clone()).collect();
    assert_eq!(files::load(&too_many, &allowed).unwrap_err(), MailError::TooLarge);
    assert_eq!(files::guess_mime("x.unknown"), "application/octet-stream");
}

#[test]
fn an_outgoing_file_rides_a_multipart_and_comes_back_intact() {
    let store = Store::with(HI);
    let imap = FakeImap::default();
    let smtp = FakeSmtp::default();
    let file = OutFile { name: "عرض.pdf".into(), mime: "application/pdf".into(), bytes: b"%PDF-1.4\nbody".to_vec() };
    let out = run(service::send(&store, &imap, &smtp, &request(&["a@b.com"], "Offer", "See attached", None), std::slice::from_ref(&file))).unwrap();
    assert!(out.filed);
    let wire = smtp.sent.lock().unwrap()[0].clone();
    let text = String::from_utf8_lossy(&wire);
    assert!(text.contains("multipart/mixed"), "{text}");
    let back = parse::open(1, &wire, false);
    assert_eq!(back.body, "See attached");
    assert_eq!(back.attachments.len(), 1);
    assert_eq!((back.attachments[0].name.as_str(), back.attachments[0].mime.as_str()), ("عرض.pdf", "application/pdf"));
    assert_eq!(parse::attachment(&wire, 0).unwrap().1, file.bytes);
    // A file alone is a message; the copy filed in Sent carries it too.
    assert!(imap.filed.lock().unwrap()[0].len() > 100);
    run(service::send(&store, &imap, &smtp, &request(&["a@b.com"], " ", " ", None), std::slice::from_ref(&file))).unwrap();
    assert_eq!(run(service::send(&store, &imap, &smtp, &request(&["a@b.com"], " ", " ", None), &[])).unwrap_err(), MailError::Empty);
}

#[test]
fn a_reply_reads_its_original_from_the_folder_it_is_in() {
    let store = Store::with(HI);
    let imap = FakeImap { inbox: HashMap::from([(7, PLAIN.to_vec())]), ..FakeImap::default() };
    let smtp = FakeSmtp::default();
    let mut req = request(&["sara@example.com"], "hello", "Thanks", Some(7));
    req.in_reply_folder = Some("Archive".into());
    run(service::send(&store, &imap, &smtp, &req, &[])).unwrap();
    assert_eq!(imap.calls()[0], "fetch Archive 7 seen=false");
    req.in_reply_folder = Some("a\nb".into());
    assert_eq!(run(service::send(&store, &imap, &smtp, &req, &[])).unwrap_err(), MailError::Failed);
}

// ---------------------------------------------------------------------------------------------
// watcher

#[test]
fn the_watcher_backs_off_and_only_rising_unread_is_news() {
    use std::time::Duration;
    assert_eq!(watch::backoff(0), Duration::from_secs(15));
    assert_eq!(watch::backoff(1), Duration::from_secs(30));
    assert_eq!(watch::backoff(3), Duration::from_mins(2));
    assert_eq!(watch::backoff(50), Duration::from_mins(10));
    assert!(!watch::is_news(None, 5), "the first look is not news");
    assert!(!watch::is_news(Some(5), 5) && !watch::is_news(Some(5), 2));
    assert!(watch::is_news(Some(2), 3));
    assert_eq!(watch::EVENT, "mail:new");
}
