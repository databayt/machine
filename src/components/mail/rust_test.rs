//! No network, no Keychain: the logic runs on in-memory fakes of the store and the two wires.

use std::{collections::HashMap, sync::Mutex};

use lettre::Message;

use super::{
    model::{
        Creds, Folder, IMAP_HOST, IMAP_PORT, MailError, PAGE_SIZE, SMTP_HOST, SMTP_PORT, SendRequest, clean_password,
        mailbox, secret_account,
    },
    parse,
    service::{self, Imap, Raw, RawPage, Smtp},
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
    page: Mutex<RawPage>,
    unseen: HashMap<String, Result<u32, MailError>>,
    filing_fails: bool,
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
    async fn page(&self, _: &Creds, folder: Folder, page: u32) -> Result<RawPage, MailError> {
        self.log(format!("page {folder:?} {page}"));
        Ok(self.page.lock().unwrap().clone())
    }
    async fn fetch(&self, _: &Creds, folder: Folder, uid: u32, mark_seen: bool) -> Result<Raw, MailError> {
        self.log(format!("fetch {folder:?} {uid} seen={mark_seen}"));
        let bytes = self.inbox.get(&uid).cloned().ok_or(MailError::Failed)?;
        Ok(Raw { uid, seen: mark_seen, bytes })
    }
    async fn unseen(&self, c: &Creds) -> Result<u32, MailError> {
        self.unseen.get(&c.address).copied().unwrap_or(Ok(0))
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
        subject: subject.into(),
        body: body.into(),
        in_reply_to: reply,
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
fn only_the_two_company_mailboxes_exist() {
    assert_eq!(mailbox("hi@databayt.org").unwrap().role, "general");
    assert_eq!(mailbox(" Sales@Databayt.org ").unwrap().address, SALES);
    assert_eq!(mailbox("someone@gmail.com").unwrap_err(), MailError::BadAddress);
}

#[test]
fn accounts_say_which_mailbox_has_a_password() {
    let store = Store::with(SALES);
    let a = service::accounts(&store);
    assert_eq!(a.len(), 2);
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
    assert_eq!(run(service::list(&store, &imap, HI, Folder::Inbox, 0)).unwrap_err(), MailError::NotConnected);
    assert_eq!(run(service::read(&store, &imap, HI, Folder::Inbox, 1)).unwrap_err(), MailError::NotConnected);
    assert_eq!(run(service::send(&store, &imap, &smtp, &request(&["a@b.com"], "s", "b", None))).unwrap_err(), MailError::NotConnected);
    assert!(imap.calls().is_empty());
}

#[test]
fn the_list_summarizes_each_message_and_knows_when_there_is_more() {
    let store = Store::with(HI);
    let imap = FakeImap::default();
    *imap.page.lock().unwrap() = RawPage {
        total: PAGE_SIZE + 3,
        items: vec![Raw { uid: 9, seen: false, bytes: PLAIN.to_vec() }, Raw { uid: 4, seen: true, bytes: HTML_ONLY.to_vec() }],
    };
    let p = run(service::list(&store, &imap, HI, Folder::Inbox, 0)).unwrap();
    assert!(p.has_more);
    assert_eq!(p.items.len(), 2);
    let first = &p.items[0];
    assert_eq!((first.uid, first.seen), (9, false));
    assert_eq!((first.from.name.as_str(), first.from.addr.as_str()), ("Sara Ali", "sara@example.com"));
    assert_eq!(first.subject, "مرحبا بكم");
    assert_eq!(first.snippet, "Hello there, this is the body of the message.");
    assert!(first.date.as_deref().unwrap().starts_with("2026-11-30T10:00:00"));
    let last = run(service::list(&store, &imap, HI, Folder::Sent, 1)).unwrap();
    assert!(!last.has_more);
    assert_eq!(imap.calls(), vec!["page Inbox 0", "page Sent 1"]);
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
fn reading_returns_text_only_and_marks_the_message_seen() {
    let store = Store::with(HI);
    let imap = FakeImap { inbox: HashMap::from([(1, HTML_ONLY.to_vec()), (2, WITH_FILE.to_vec())]), ..FakeImap::default() };
    let m = run(service::read(&store, &imap, HI, Folder::Inbox, 1)).unwrap();
    assert!(!m.body.contains('<') && !m.body.contains("alert") && !m.body.contains("color:red"), "{}", m.body);
    assert!(m.body.contains("Hi & welcome") && m.body.contains("Second line"));
    let m = run(service::read(&store, &imap, HI, Folder::Inbox, 2)).unwrap();
    assert_eq!(m.body, "See attached.");
    assert_eq!(m.attachments.len(), 1);
    assert_eq!(m.attachments[0].name, "invoice.pdf");
    assert!(m.attachments[0].size > 0);
    assert_eq!(imap.calls(), vec!["fetch Inbox 1 seen=true", "fetch Inbox 2 seen=true"]);
}

#[test]
fn a_plain_part_wins_over_html_in_an_alternative() {
    let raw = b"From: a@b.com\r\nSubject: x\r\nContent-Type: multipart/alternative; boundary=\"X\"\r\n\r\n--X\r\nContent-Type: text/plain\r\n\r\nplain wins\r\n--X\r\nContent-Type: text/html\r\n\r\n<b>html loses</b>\r\n--X--\r\n";
    assert_eq!(parse::open(1, raw).body, "plain wins");
}

#[test]
fn a_reply_threads_to_its_original_and_says_re() {
    let store = Store::with(HI);
    let imap = FakeImap { inbox: HashMap::from([(7, PLAIN.to_vec())]), ..FakeImap::default() };
    let smtp = FakeSmtp::default();
    let req = request(&["sara@example.com"], "hello", "Thanks, Sara.", Some(7));
    let out = run(service::send(&store, &imap, &smtp, &req)).unwrap();
    assert!(out.filed);
    let sent = String::from_utf8(smtp.sent.lock().unwrap()[0].clone()).unwrap();
    assert!(sent.contains("In-Reply-To: <orig-1@example.com>"), "{sent}");
    assert!(sent.contains("References: <root@example.com> <orig-1@example.com>"), "{sent}");
    assert!(sent.contains("Subject: Re: hello"), "{sent}");
    assert!(sent.contains("From: hi@databayt.org"));
    assert!(sent.contains("@databayt.org>"), "message id on our domain: {sent}");
    // The original is read without marking it seen, and the copy lands in Sent.
    assert_eq!(imap.calls(), vec!["fetch Inbox 7 seen=false", "file_sent"]);
    assert_eq!(imap.filed.lock().unwrap().len(), 1);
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
    run(service::send(&store, &imap, &smtp, &req)).unwrap();
    let sent = String::from_utf8(smtp.sent.lock().unwrap()[0].clone()).unwrap();
    assert!(!sent.contains("In-Reply-To") && sent.contains("Subject: Quote") && sent.contains("Cc: e@f.com"), "{sent}");
    assert!(sent.contains("From: sales@databayt.org"));
}

#[test]
fn an_arabic_message_survives_the_wire() {
    let store = Store::with(HI);
    let imap = FakeImap::default();
    let smtp = FakeSmtp::default();
    run(service::send(&store, &imap, &smtp, &request(&["a@b.com"], "عرض سعر", "مرحبا، هذا عرضنا.", None))).unwrap();
    let wire = smtp.sent.lock().unwrap()[0].clone();
    let back = parse::open(1, &wire);
    assert_eq!(back.subject, "عرض سعر");
    assert_eq!(back.body, "مرحبا، هذا عرضنا.");
}

#[test]
fn sending_validates_before_it_touches_the_wire() {
    let store = Store::with(HI);
    let imap = FakeImap::default();
    let smtp = FakeSmtp::default();
    let go = |r: SendRequest| run(service::send(&store, &imap, &smtp, &r)).unwrap_err();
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
    let msg = service::build(HI, &request(&["a@b.com"], "hi\r\nBcc: evil@x.com", "b", None), None).unwrap();
    let wire = String::from_utf8(msg.formatted()).unwrap();
    assert!(!wire.contains("\r\nBcc:"), "{wire}");
}

#[test]
fn a_refused_send_reports_the_code_and_files_nothing() {
    let store = Store::with(HI);
    let imap = FakeImap::default();
    for code in [MailError::BadPassword, MailError::Unreachable, MailError::Rejected] {
        let smtp = FakeSmtp { fail: Some(code), ..FakeSmtp::default() };
        assert_eq!(run(service::send(&store, &imap, &smtp, &request(&["a@b.com"], "s", "b", None))).unwrap_err(), code);
    }
    assert!(imap.calls().is_empty());
}

#[test]
fn a_failed_copy_does_not_turn_a_sent_mail_into_an_error() {
    let store = Store::with(HI);
    let imap = FakeImap { filing_fails: true, ..FakeImap::default() };
    let smtp = FakeSmtp::default();
    let out = run(service::send(&store, &imap, &smtp, &request(&["a@b.com"], "s", "b", None))).unwrap();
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
fn the_sent_folder_is_found_by_special_use_then_by_name() {
    let names = |v: &[(&[&str], &str)]| -> Vec<(Vec<String>, String)> {
        v.iter().map(|(a, n)| (a.iter().map(|s| (*s).to_owned()).collect(), (*n).to_owned())).collect()
    };
    assert_eq!(parse::pick_sent(&names(&[(&[], "INBOX"), (&["\\Sent"], "Gesendet"), (&[], "Sent")])).as_deref(), Some("Gesendet"));
    assert_eq!(parse::pick_sent(&names(&[(&[], "INBOX"), (&[], "Sent")])).as_deref(), Some("Sent"));
    assert_eq!(parse::pick_sent(&names(&[(&[], "INBOX"), (&[], "Sent Items")])).as_deref(), Some("Sent Items"));
    assert_eq!(parse::pick_sent(&names(&[(&[], "INBOX")])), None);
}

#[test]
fn errors_and_credentials_never_carry_the_password() {
    let c = Creds { address: HI.into(), password: SECRET.into() };
    assert!(!format!("{c:?}").contains(SECRET));
    for e in [MailError::BadPassword, MailError::Unreachable, MailError::NotConnected, MailError::BadAddress, MailError::Store] {
        assert!(!format!("{e} {e:?}").contains(SECRET));
    }
    assert_eq!(serde_json::to_string(&MailError::BadPassword).unwrap(), "\"bad_password\"");
    assert_eq!(serde_json::to_string(&Folder::Inbox).unwrap(), "\"INBOX\"");
    assert_eq!(serde_json::from_str::<Folder>("\"Sent\"").unwrap(), Folder::Sent);
}
