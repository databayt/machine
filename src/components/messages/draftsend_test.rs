//! Sending from a Drafts folder: the thread headers the draft carries, the delete after a send, and every way the delete must
//! not happen. Fakes only: no network, no Keychain.
#![allow(clippy::unused_async_trait_impl)] // the fakes implement async trait methods, so `async` is forced and nothing awaits

use std::{collections::HashMap, sync::Mutex};

use lettre::Message;

use super::{Replace, remove, verify};
use crate::messages::{
    editdraft,
    model::{Creds, FolderRole, MailError, MailFolder, SendRequest, secret_account},
    service::{self, FolderStatus, Imap, Raw, RawPage, Smtp},
};
use crate::profile::SecretStore;

const HI: &str = "hi@databayt.org";
const SALES: &str = "sales@databayt.org";
const DRAFTS: &str = "Drafts";
const ID: &str = "<draft-1@databayt.org>";

#[derive(Default)]
struct Store(Mutex<HashMap<String, String>>);

impl Store {
    fn with(addresses: &[&str]) -> Self {
        let s = Self::default();
        for a in addresses {
            s.set(&secret_account(a), "pw").unwrap();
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

#[derive(Default)]
struct FakeImap {
    /// `(folder, uid)` → the message.
    held: Mutex<HashMap<(String, u32), Vec<u8>>>,
    remove_fails: bool,
    /// What the draft's place holds once the copy is filed in Sent (the mailbox changing while the mail goes out).
    swap_after_send: Mutex<Option<Vec<u8>>>,
    calls: Mutex<Vec<String>>,
}

impl FakeImap {
    fn with_draft(raw: Vec<u8>) -> Self {
        let f = Self::default();
        f.held.lock().unwrap().insert((DRAFTS.into(), 7), raw);
        f
    }
    fn calls(&self) -> Vec<String> {
        self.calls.lock().unwrap().clone()
    }
    fn removed(&self) -> bool {
        self.calls().iter().any(|c| c.starts_with("remove"))
    }
}

impl Imap for FakeImap {
    async fn login(&self, _: &Creds) -> Result<(), MailError> {
        Ok(())
    }
    async fn folders(&self, _: &Creds) -> Result<Vec<MailFolder>, MailError> {
        let f = |name: &str, role| MailFolder { name: name.into(), label: name.into(), role };
        Ok(vec![f("INBOX", FolderRole::Inbox), f(DRAFTS, FolderRole::Drafts)])
    }
    async fn page(&self, _: &Creds, _: &str, _: u32, _: Option<&str>) -> Result<RawPage, MailError> {
        Ok(RawPage::default())
    }
    async fn fetch(&self, _: &Creds, folder: &str, uid: u32, _: bool) -> Result<Raw, MailError> {
        let bytes = self.held.lock().unwrap().get(&(folder.to_owned(), uid)).cloned().ok_or(MailError::Failed)?;
        Ok(Raw { uid, seen: false, answered: false, attach: false, bytes })
    }
    async fn counts(&self, _: &Creds) -> Result<Vec<FolderStatus>, MailError> {
        Ok(Vec::new())
    }
    async fn unseen(&self, _: &Creds) -> Result<u32, MailError> {
        Ok(0)
    }
    async fn set_seen(&self, _: &Creds, _: &str, _: u32, _: bool) -> Result<(), MailError> {
        Ok(())
    }
    async fn set_answered(&self, _: &Creds, _: &str, _: u32) -> Result<(), MailError> {
        Ok(())
    }
    async fn move_to(&self, _: &Creds, _: &str, _: u32, _: FolderRole) -> Result<(), MailError> {
        Ok(())
    }
    async fn remove(&self, c: &Creds, folder: &str, uid: u32) -> Result<(), MailError> {
        self.calls.lock().unwrap().push(format!("remove {} {folder} {uid}", c.address));
        if self.remove_fails {
            return Err(MailError::Unreachable);
        }
        self.held.lock().unwrap().remove(&(folder.to_owned(), uid));
        Ok(())
    }
    async fn file_sent(&self, _: &Creds, _: &[u8]) -> Result<(), MailError> {
        if let Some(next) = self.swap_after_send.lock().unwrap().take() {
            self.held.lock().unwrap().insert((DRAFTS.into(), 7), next);
        }
        Ok(())
    }
}

#[derive(Default)]
struct FakeSmtp {
    fail: Option<MailError>,
    sent: Mutex<Vec<String>>,
}

impl Smtp for FakeSmtp {
    async fn send(&self, _: &Creds, message: Message) -> Result<(), MailError> {
        if let Some(e) = self.fail {
            return Err(e);
        }
        self.sent.lock().unwrap().push(String::from_utf8_lossy(&message.formatted()).into_owned());
        Ok(())
    }
}

fn run<F: Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn draft(id: Option<&str>) -> Vec<u8> {
    let id = id.map(|i| format!("Message-ID: {i}\r\n")).unwrap_or_default();
    format!(
        "From: sales@databayt.org\r\nTo: Ali <ali@school.sd>, b@school.sd\r\nCc: c@school.sd\r\nSubject: Re: Fees\r\n{id}In-Reply-To: <orig@school.sd>\r\nReferences: <root@school.sd> <orig@school.sd>\r\nDate: Mon, 21 Dec 2026 08:00:00 +0000\r\n\r\nThanks for asking.\r\n"
    )
    .into_bytes()
}

fn replace(id: Option<&str>) -> Replace {
    Replace { address: SALES.into(), folder: DRAFTS.into(), uid: 7, message_id: id.map(str::to_owned) }
}

fn request(from: &str, replace: Option<Replace>) -> SendRequest {
    SendRequest {
        address: from.into(),
        to: vec!["ali@school.sd".into()],
        cc: Vec::new(),
        bcc: Vec::new(),
        reply_to: None,
        subject: "Fees".into(),
        body: "Edited answer.".into(),
        html: None,
        from_name: None,
        in_reply_to: None,
        in_reply_folder: None,
        attachments: Vec::new(),
        replace,
    }
}

#[test]
fn a_sent_draft_keeps_its_thread_and_its_subject_and_is_deleted() {
    let store = Store::with(&[SALES]);
    let imap = FakeImap::with_draft(draft(Some(ID)));
    let smtp = FakeSmtp::default();
    let out = run(service::send(&store, &imap, &smtp, &request(SALES, Some(replace(Some(ID)))), &[])).unwrap();
    assert!(!out.draft_kept);
    assert!(out.filed);
    let sent = smtp.sent.lock().unwrap()[0].clone();
    assert!(sent.contains("In-Reply-To: <orig@school.sd>"), "{sent}");
    assert!(sent.contains("References: <root@school.sd> <orig@school.sd>"), "{sent}");
    assert!(sent.contains("Subject: Fees"), "the subject is the one typed, not forced to Re: {sent}");
    assert_eq!(imap.calls(), [format!("remove {SALES} {DRAFTS} 7")]);
}

#[test]
fn the_draft_is_deleted_from_its_own_mailbox_even_when_sent_from_the_other() {
    let store = Store::with(&[SALES, HI]);
    let imap = FakeImap::with_draft(draft(Some(ID)));
    let smtp = FakeSmtp::default();
    let out = run(service::send(&store, &imap, &smtp, &request(HI, Some(replace(Some(ID)))), &[])).unwrap();
    assert!(!out.draft_kept);
    assert!(smtp.sent.lock().unwrap()[0].contains("From: hi@databayt.org"));
    assert_eq!(imap.calls(), [format!("remove {SALES} {DRAFTS} 7")]);
}

#[test]
fn another_message_in_the_place_stops_the_send_before_anything_leaves() {
    let store = Store::with(&[SALES]);
    let imap = FakeImap::with_draft(draft(Some("<someone-else@x.org>")));
    let smtp = FakeSmtp::default();
    let got = run(service::send(&store, &imap, &smtp, &request(SALES, Some(replace(Some(ID)))), &[]));
    assert_eq!(got.unwrap_err(), MailError::DraftChanged);
    assert!(smtp.sent.lock().unwrap().is_empty());
    assert!(!imap.removed());
}

#[test]
fn a_uid_that_is_gone_or_a_folder_that_is_not_drafts_is_a_changed_draft() {
    let store = Store::with(&[SALES]);
    let imap = FakeImap::default();
    assert_eq!(run(verify(&store, &imap, &replace(Some(ID)))).unwrap_err(), MailError::DraftChanged);
    let imap = FakeImap::with_draft(draft(Some(ID)));
    imap.held.lock().unwrap().insert(("INBOX".into(), 7), draft(Some(ID)));
    let inbox = Replace { folder: "INBOX".into(), ..replace(Some(ID)) };
    assert_eq!(run(verify(&store, &imap, &inbox)).unwrap_err(), MailError::DraftChanged);
    assert!(!run(remove(&store, &imap, &inbox)));
    assert!(!imap.removed());
}

#[test]
fn a_failed_send_leaves_the_draft() {
    let store = Store::with(&[SALES]);
    let imap = FakeImap::with_draft(draft(Some(ID)));
    let smtp = FakeSmtp { fail: Some(MailError::Rejected), ..FakeSmtp::default() };
    let got = run(service::send(&store, &imap, &smtp, &request(SALES, Some(replace(Some(ID)))), &[]));
    assert_eq!(got.unwrap_err(), MailError::Rejected);
    assert!(!imap.removed());
    assert!(imap.held.lock().unwrap().contains_key(&(DRAFTS.to_owned(), 7)));
}

#[test]
fn a_failed_delete_is_still_a_sent_mail_and_says_the_draft_is_kept() {
    let store = Store::with(&[SALES]);
    let imap = FakeImap { remove_fails: true, ..FakeImap::with_draft(draft(Some(ID))) };
    let smtp = FakeSmtp::default();
    let out = run(service::send(&store, &imap, &smtp, &request(SALES, Some(replace(Some(ID)))), &[])).unwrap();
    assert!(out.draft_kept);
    assert_eq!(smtp.sent.lock().unwrap().len(), 1);
}

#[test]
fn a_mailbox_that_changed_while_the_mail_went_out_loses_nothing() {
    let store = Store::with(&[SALES]);
    let imap = FakeImap::with_draft(draft(Some(ID)));
    *imap.swap_after_send.lock().unwrap() = Some(draft(Some("<another@x.org>")));
    let smtp = FakeSmtp::default();
    let out = run(service::send(&store, &imap, &smtp, &request(SALES, Some(replace(Some(ID)))), &[])).unwrap();
    assert!(out.draft_kept);
    assert!(!imap.removed());
    assert_eq!(imap.held.lock().unwrap().len(), 1);
}

#[test]
fn a_draft_without_a_message_id_is_sent_and_never_deleted() {
    let store = Store::with(&[SALES]);
    let imap = FakeImap::with_draft(draft(None));
    let smtp = FakeSmtp::default();
    let out = run(service::send(&store, &imap, &smtp, &request(SALES, Some(replace(None))), &[])).unwrap();
    assert!(out.draft_kept);
    assert!(!imap.removed());
    assert_eq!(smtp.sent.lock().unwrap().len(), 1);
}

#[test]
fn a_message_that_is_not_from_a_draft_touches_no_draft() {
    let store = Store::with(&[SALES]);
    let imap = FakeImap::with_draft(draft(Some(ID)));
    let smtp = FakeSmtp::default();
    let out = run(service::send(&store, &imap, &smtp, &request(SALES, None), &[])).unwrap();
    assert!(!out.draft_kept);
    assert!(imap.calls().is_empty());
}

#[test]
fn opening_a_draft_fills_the_form_and_names_the_server_draft() {
    let store = Store::with(&[SALES]);
    let imap = FakeImap::with_draft(draft(Some(ID)));
    let got = run(editdraft::open(&store, &imap, SALES, DRAFTS, 7)).unwrap();
    assert_eq!(got.draft.to, "ali@school.sd, b@school.sd");
    assert_eq!(got.draft.cc.as_deref(), Some("c@school.sd"));
    assert_eq!(got.draft.subject, "Re: Fees");
    assert_eq!(got.draft.body, "Thanks for asking.");
    assert_eq!(got.replace, replace(Some(ID)));
}

#[test]
fn only_a_drafts_folder_opens_for_editing() {
    let store = Store::with(&[SALES]);
    let imap = FakeImap::with_draft(draft(Some(ID)));
    imap.held.lock().unwrap().insert(("INBOX".into(), 7), draft(Some(ID)));
    assert_eq!(run(editdraft::open(&store, &imap, SALES, "INBOX", 7)).unwrap_err(), MailError::Failed);
    assert_eq!(run(editdraft::open(&store, &imap, SALES, DRAFTS, 99)).unwrap_err(), MailError::Failed);
}
