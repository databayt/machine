//! The cache, the settings, the rich send, the sending login: no network, no Keychain, a temp folder for the disk.
#![allow(clippy::unused_async_trait_impl)]

use std::{collections::HashMap, sync::Mutex};

use super::{
    cache,
    files::OutFile,
    model::{FolderCount, FolderRole, MailError, MailFolder, MailPage, SendRequest, secret_account, smtp_secret_account},
    outhtml, service, settings,
};
use crate::profile::SecretStore;

const HI: &str = "hi@databayt.org";
const SALES: &str = "sales@databayt.org";

fn page(n: u32) -> MailPage {
    MailPage { items: Vec::new(), total: n, page: 0, has_more: false }
}

fn folder(name: &str, role: FolderRole) -> MailFolder {
    MailFolder { name: name.into(), label: name.into(), role }
}

#[test]
fn the_cache_round_trips_and_a_disconnect_clears_one_mailbox() {
    let dir = tempfile::tempdir().unwrap();
    let d = dir.path();
    assert!(cache::load(d, HI, "INBOX").is_none());
    cache::save_rows(d, HI, "INBOX", &page(7));
    let only_rows = cache::load(d, HI, "INBOX").unwrap();
    assert_eq!((only_rows.rows.total, only_rows.folders.is_none(), only_rows.counts.is_none()), (7, true, true));
    cache::save_folders(d, HI, &[folder("INBOX", FolderRole::Inbox), folder("Sent", FolderRole::Sent)]);
    cache::save_counts(d, HI, &[FolderCount { name: "INBOX".into(), total: 7, unseen: 2 }]);
    cache::save_rows(d, HI, "Sent", &page(3));
    cache::save_rows(d, SALES, "INBOX", &page(1));
    let inbox = cache::load(d, HI, "INBOX").unwrap();
    assert_eq!(inbox.folders.as_ref().map(Vec::len), Some(2));
    assert_eq!(inbox.counts.as_ref().map(|c| c[0].unseen), Some(2));
    assert!(inbox.saved_at > 0);
    // Another folder borrows the mailbox's folders and counts from the INBOX file.
    let sent = cache::load(d, HI, "Sent").unwrap();
    assert_eq!((sent.rows.total, sent.folders.map(|f| f.len()), sent.counts.map(|c| c.len())), (3, Some(2), Some(1)));
    // The page's JSON is camelCase.
    assert!(serde_json::to_string(&inbox).unwrap().contains("\"savedAt\""));
    cache::remove(d, HI);
    assert!(cache::load(d, HI, "INBOX").is_none() && cache::load(d, HI, "Sent").is_none());
    assert_eq!(cache::load(d, SALES, "INBOX").unwrap().rows.total, 1);
    // A damaged file is a miss, not a failure.
    std::fs::write(d.join(std::fs::read_dir(d).unwrap().next().unwrap().unwrap().file_name()), b"{nope").unwrap();
    assert!(cache::load(d, SALES, "INBOX").is_none());
}

fn request(html: Option<&str>, body: &str, name: Option<&str>) -> SendRequest {
    SendRequest {
        address: SALES.into(),
        to: vec!["a@example.com".into()],
        cc: Vec::new(),
        bcc: Vec::new(),
        reply_to: None,
        subject: "Hello".into(),
        body: body.into(),
        html: html.map(str::to_owned),
        from_name: name.map(str::to_owned),
        in_reply_to: None,
        in_reply_folder: None,
        attachments: Vec::new(),
        replace: None,
    }
}

fn text_of(m: &lettre::Message) -> String {
    String::from_utf8_lossy(&m.formatted()).into_owned()
}

#[test]
fn a_rich_message_is_alternative_text_and_html_and_mixed_with_a_file() {
    let html = "<p style=\"color:red;position:fixed\">Hi <b>there</b></p><script>alert(1)</script><img src=\"http://x/t.png\"><img src=\"https://x/ok.png\" alt=\"ok\">";
    let m = service::build(SALES, &request(Some(html), "Hi there", Some("Databayt Sales")), None, &[]).unwrap();
    let s = text_of(&m);
    assert!(s.contains("multipart/alternative") && !s.contains("multipart/mixed"), "{s}");
    assert!(s.contains("text/plain") && s.contains("text/html"));
    assert!(s.contains("From: \"Databayt Sales\" <sales@databayt.org>"), "{s}");
    let file = OutFile { name: "a.txt".into(), mime: "text/plain".into(), bytes: b"file".to_vec() };
    let m = service::build(SALES, &request(Some(html), "Hi there", None), None, &[file]).unwrap();
    let s = text_of(&m);
    let (mixed, alt, attach) = (s.find("multipart/mixed"), s.find("multipart/alternative"), s.find("a.txt"));
    assert!(mixed < alt && alt < attach, "{s}");
    assert!(s.contains("From: sales@databayt.org"), "no name, bare address");
    // Without html nothing changes: a single text part.
    let plain = text_of(&service::build(HI, &request(None, "plain", None), None, &[]).unwrap());
    assert!(!plain.contains("multipart") && plain.contains("plain"));
}

#[test]
fn outgoing_html_keeps_formatting_and_loses_everything_that_runs_or_fetches() {
    let out = outhtml::sanitize(
        "<div dir=\"rtl\" style=\"text-align:right;background:url(http://x/y);color:#c00\"><a href=\"https://a.b\" onclick=\"x()\">l</a><a href=\"javascript:1\">j</a>\
<img src=\"data:image/png;base64,AA\"><img src=\"http://x/p.png\"><img src=\"https://x/p.png\" width=\"20\" height=\"x\"><script>1</script><form><input></form></div>",
    );
    assert!(out.contains("dir=\"rtl\"") && out.contains("text-align: right; color: #c00"), "{out}");
    assert!(!out.contains("background") && !out.contains("onclick") && !out.contains("javascript") && !out.contains("<script") && !out.contains("<form"), "{out}");
    assert!(out.contains("href=\"https://a.b\"") && out.contains("rel=\"noopener noreferrer\""), "{out}");
    assert!(!out.contains("data:image") && !out.contains("http://x/p.png"), "{out}");
    assert!(out.contains("src=\"https://x/p.png\"") && out.contains("width=\"20\"") && !out.contains("height"), "{out}");
    assert_eq!(outhtml::plain_of("<p>A &amp; B</p><p>C</p>"), "A & B\n\nC");
    // A message with only html still has text.
    let m = service::build(HI, &request(Some("<p>Only html</p>"), "", None), None, &[]).unwrap();
    assert!(text_of(&m).contains("Only html"));
}

#[test]
fn settings_default_to_empty_signatures_on_for_both_and_the_mailbox_name() {
    let s: settings::MailSettings = serde_json::from_str("{}").unwrap();
    assert_eq!(s, settings::MailSettings::default());
    assert!(s.use_on_new && s.use_on_reply && s.signature_html.is_empty() && s.signature_text.is_empty());
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("mail-settings.json");
    assert_eq!(settings::resolved(&path, HI).display_name, "Databayt");
    assert!(settings::resolved(&path, SALES).signature_text.contains("sales@databayt.org"), "sales@ is signed before anyone sets it up");
    assert!(settings::resolved(&path, HI).signature_text.is_empty());
    assert_eq!(settings::resolved(&path, SALES).display_name, "Databayt Sales");
    assert_eq!(settings::resolved(&path, "hi@sajiyah.com").display_name, "Sajiyah");
    let m = service::build("hi@sajiyah.com", &request(None, "Hi", None), None, &[]).unwrap();
    assert!(text_of(&m).contains("@sajiyah.com>"), "the id is on the sender's domain");
    assert!(!text_of(&m).contains("databayt"));
    let all = settings::all(&path, |a| a == HI);
    assert_eq!((all.len(), all[0].connected, all[1].connected), (3, true, false));
    let json = serde_json::to_value(&all[0]).unwrap();
    assert_eq!((json["address"].as_str(), json["displayName"].as_str(), json["useOnNew"].as_bool(), json["connected"].as_bool()), (Some(HI), Some("Databayt"), Some(true), Some(true)));
    let kept = settings::store(
        &path,
        SALES,
        &settings::MailSettings { display_name: " Sales <team> ".into(), signature_html: "<p>Bye</p><script>1</script>".into(), use_on_reply: false, ..Default::default() },
    )
    .unwrap();
    assert_eq!((kept.display_name.as_str(), kept.signature_html.as_str(), kept.use_on_reply), ("Sales team", "<p>Bye</p>", false));
    assert_eq!(settings::resolved(&path, "SALES@databayt.org"), kept);
    assert!(kept.signature_text.is_empty(), "a signature a person removed stays removed");
    assert_eq!(settings::resolved(&path, HI).display_name, "Databayt");
    assert_eq!(settings::store(&path, "x@y.com", &kept).unwrap_err(), MailError::BadAddress);
    std::fs::write(&path, b"garbage").unwrap();
    assert_eq!(settings::resolved(&path, HI), settings::resolved(&dir.path().join("none.json"), HI));
}

#[derive(Default)]
struct Store(Mutex<HashMap<String, String>>);

impl SecretStore for Store {
    fn set(&self, account: &str, value: &str) -> Result<(), String> {
        self.0.lock().unwrap().insert(account.to_owned(), value.to_owned());
        Ok(())
    }
    fn get(&self, account: &str) -> Result<Option<String>, String> {
        Ok(self.0.lock().unwrap().get(account).cloned())
    }
}

#[test]
fn sending_prefers_the_smtp_secret_and_falls_back_to_the_mailbox_password() {
    let store = Store::default();
    store.set(&secret_account(HI), "imap-pass").unwrap();
    assert_eq!(service::smtp_creds(&store, HI).unwrap().password, "imap-pass");
    store.set(&smtp_secret_account(HI), "smtp-pass").unwrap();
    assert_eq!(service::smtp_creds(&store, HI).unwrap().password, "smtp-pass");
    assert_eq!(service::creds(&store, HI).unwrap().password, "imap-pass");
    assert_eq!(service::smtp_creds(&store, SALES).unwrap_err(), MailError::NotConnected);
    assert_eq!(MailError::SendPassword.code(), "send_password");
    assert_eq!(serde_json::to_string(&MailError::SendPassword).unwrap(), "\"send_password\"");
}

#[test]
fn bcc_rides_the_envelope_and_reply_to_the_header() {
    let mut r = request(None, "x", None);
    r.bcc = vec!["secret@example.com".into()];
    r.reply_to = Some("Boss <boss@example.com>".into());
    let m = service::build(HI, &r, None, &[]).unwrap();
    let s = text_of(&m);
    assert!(!s.contains("secret@example.com") && s.contains("Reply-To: Boss <boss@example.com>"), "{s}");
    assert!(m.envelope().to().iter().any(|a| a.to_string() == "secret@example.com"));
    r.reply_to = Some("nope".into());
    assert_eq!(service::build(HI, &r, None, &[]).unwrap_err(), MailError::BadAddress);
}
