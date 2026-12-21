use super::{edit_of, held_of};

fn raw(headers: &str, body: &str) -> Vec<u8> {
    format!("From: sales@databayt.org\r\nSubject: Hello\r\n{headers}\r\n{body}").into_bytes()
}

#[test]
fn the_thread_headers_come_back_with_brackets() {
    let h = held_of(&raw("Message-ID: <a@x>\r\nIn-Reply-To: b@x\r\nReferences: <r@x> <b@x>\r\n", "hi"));
    assert_eq!(h.message_id.as_deref(), Some("<a@x>"));
    assert_eq!(h.in_reply_to.as_deref(), Some("<b@x>"));
    assert_eq!(h.references, ["<r@x>", "<b@x>"]);
}

#[test]
fn a_draft_with_no_headers_of_a_thread_has_none() {
    let h = held_of(&raw("", "hi"));
    assert_eq!(h.message_id, None);
    assert_eq!(h.in_reply_to, None);
    assert!(h.references.is_empty());
}

#[test]
fn a_draft_with_no_one_on_copy_has_no_cc_and_no_names_in_to() {
    let e = edit_of("sales@databayt.org", "Drafts", 3, &raw("To: Ali <ali@x.sd>\r\nMessage-ID: <a@x>\r\n", "Body text"));
    assert_eq!(e.draft.to, "ali@x.sd");
    assert_eq!(e.draft.cc, None);
    assert_eq!(e.draft.body, "Body text");
    assert_eq!(e.replace.uid, 3);
    assert_eq!(e.replace.message_id.as_deref(), Some("<a@x>"));
}

#[test]
fn an_arabic_draft_keeps_its_letters() {
    let e = edit_of("sales@databayt.org", "Drafts", 3, "From: s@databayt.org\r\nTo: a@x.sd\r\nSubject: =?UTF-8?B?2LTZg9ix2KfZiw==?=\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nمرحباً\r\n".as_bytes());
    assert_eq!(e.draft.subject, "شكراً");
    assert_eq!(e.draft.body, "مرحباً");
}
