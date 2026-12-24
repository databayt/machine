use std::path::Path;

use base64::{Engine, engine::general_purpose::STANDARD};

use super::email_queue::{MAX_BODY, MAX_SUBJECT, list_args, move_args, parse_list, parse_row, save_args};

const ID: &str = "databayt:0f8fad5b-d9cb-469f-a165-70867728950e";

const ROW: &str = r#"{"id":"databayt:0f8fad5b-d9cb-469f-a165-70867728950e","brand":"databayt","kind":"opener","name":"A School","to":"a@b.c","subject":"Hello","body":"Line one\nLine two","status":"queued","edited":false,"canEdit":true,"canHold":true,"canTop":true,"note":"","sentAt":null}"#;

#[test]
fn arguments_are_one_entry_each() {
    let root = Path::new("/h");
    assert_eq!(list_args(root).last().map(String::as_str), Some("list"));
    assert!(list_args(root).contains(&"scripts/funnel/email-queue.ts".to_owned()));
    for verb in ["hold", "release", "top"] {
        let args = move_args(root, verb, ID, "abdout").unwrap();
        assert_eq!(args[args.len() - 3..], [verb.to_owned(), ID.to_owned(), "--by=abdout".to_owned()]);
    }
    let args = save_args(root, ID, "--by=x", "مرحبا\n--hold", "abdout").unwrap();
    assert_eq!(
        args[args.len() - 5..],
        ["save".to_owned(), ID.to_owned(), format!("--subject={}", STANDARD.encode("--by=x")), format!("--body={}", STANDARD.encode("مرحبا\n--hold")), "--by=abdout".to_owned()]
    );
}

#[test]
fn a_bad_id_login_or_length_never_runs() {
    let root = Path::new("/h");
    let uuid = "0f8fad5b-d9cb-469f-a165-70867728950e";
    for id in ["", uuid, "mkan:0f8fad5b-d9cb-469f-a165-70867728950e", "databayt:short", "--by=x"] {
        assert!(move_args(root, "hold", id, "abdout").is_err(), "{id}");
    }
    assert!(move_args(root, "hold", ID, "").is_err());
    assert!(move_args(root, "hold", ID, "A B").is_err());

    let save = |subject: &str, body: &str| save_args(root, ID, subject, body, "abdout").is_ok();
    assert!(save(&"س".repeat(MAX_SUBJECT), &"س".repeat(MAX_BODY)), "characters are counted, not bytes");
    for subject in ["", "   ", "two\nlines", "two\u{2028}lines", "tab\there", &"a".repeat(MAX_SUBJECT + 1)] {
        assert!(!save(subject, "body"), "{subject:?}");
    }
    for body in ["", " \n ", "nul\0", &"a".repeat(MAX_BODY + 1)] {
        assert!(!save("subject", body));
    }
}

#[test]
fn the_list_is_read_past_a_banner_and_keeps_its_order() {
    let second = ROW.replace("\"queued\"", "\"sent\"").replace("\"sentAt\":null", "\"sentAt\":\"2026-12-24T08:00:00Z\"");
    let out = format!(
        r#"> banner
{{"ok":true,"asOf":"2026-12-24T09:00:00Z","day":"2026-12-24","tz":"Africa/Khartoum","cap":3,"sentToday":1,"brands":[{{"brand":"hogwarts","on":null,"waiting":4,"why":null,"needsPerson":false}},{{"brand":"databayt","on":false,"waiting":0,"why":"daily cap reached (3/3)","needsPerson":true}}],"rows":[{ROW},{second}]}}
"#
    );
    let q = parse_list(&out).unwrap();
    assert!(!q.away);
    assert_eq!((q.cap, q.sent_today), (3, 1));
    assert_eq!(q.brands[0].on, None);
    assert!(q.brands[0].why.is_empty());
    assert_eq!(q.brands[1].on, Some(false));
    assert!(q.brands[1].needs_person);
    assert_eq!(q.rows.len(), 2);
    assert!(q.rows[0].can_top);
    assert_eq!(q.rows[1].sent_at.as_deref(), Some("2026-12-24T08:00:00Z"));
}

#[test]
fn a_refusal_or_an_unreadable_answer_is_an_error() {
    let said = parse_row(r#"{"ok":false,"error":"already sent"}"#).unwrap_err();
    assert_eq!(said.to_string(), "already sent");
    assert!(parse_row(r#"{"ok":true}"#).is_err());
    assert!(parse_list("no json here").is_err());
    assert!(parse_list(r#"{"ok":true,"cap":3,"sentToday":0,"brands":[],"rows":[{"id":1}]}"#).is_err());
    assert_eq!(parse_row(&format!(r#"{{"ok":true,"row":{ROW}}}"#)).unwrap().id, ID);
}
