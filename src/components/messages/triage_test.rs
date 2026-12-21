use super::{parse, read_at};

const ID: &str = "0f7623f8-940b-4c1d-8a3e-123456789abc";

#[test]
fn a_list_of_entries_is_read_with_camel_case_names() {
    let got = parse(&format!(
        r#"[{{"mailbox":"sales@databayt.org","messageId":"abc@school.sd","uid":12,"label":"Price question","needsAnswer":true,"answered":false,"companyId":"{ID}","receivedAt":"2026-12-20T08:00:00Z","draft":"ready"}}]"#
    ));
    assert_eq!(got.len(), 1);
    let t = &got[0];
    assert_eq!(t.address, "sales@databayt.org");
    assert_eq!(t.message_id.as_deref(), Some("<abc@school.sd>"));
    assert_eq!(t.uid, Some(12));
    assert_eq!(t.label, "Price question");
    assert!(t.needs_answer);
    assert_eq!(t.received_at.as_deref(), Some("2026-12-20T08:00:00Z"));
    assert_eq!(t.crm_url.as_deref(), Some(format!("https://hogwarts.databayt.org/object/company/{ID}").as_str()));
    assert_eq!(t.draft.as_deref(), Some("ready"));
}

#[test]
fn snake_case_names_and_a_wrapped_list_count_too() {
    let got = parse(r#"{"generatedAt":"x","items":[{"mailbox":"hi","message_id":"<m@x>","needs_answer":"yes","received_at":"2026-12-01","draft":{"state":"none"}}]}"#);
    assert_eq!(got.len(), 1);
    assert_eq!(got[0].address, "hi@databayt.org");
    assert!(got[0].needs_answer);
    assert_eq!(got[0].draft.as_deref(), Some("none"));
}

#[test]
fn an_answered_message_does_not_need_an_answer() {
    let got = parse(r#"[{"mailbox":"hi","messageId":"<m@x>","needsAnswer":true,"answered":true}]"#);
    assert!(!got[0].needs_answer);
}

#[test]
fn a_bad_entry_costs_only_itself() {
    let got = parse(
        r#"[7, "x", {"mailbox":"other@x.org","messageId":"<a@x>"}, {"mailbox":"hi"}, {"mailbox":"hi","uid":"4","label":"ok"}, {"mailbox":"hi","messageId":"<b@x>","companyId":"../../etc"}]"#,
    );
    assert_eq!(got.len(), 2);
    assert_eq!(got[0].uid, Some(4));
    assert_eq!(got[0].message_id, None);
    assert_eq!(got[1].crm_url, None, "a company id that is not a UUID gets no link");
}

#[test]
fn a_label_is_one_short_clean_line() {
    let got = parse(&format!(r#"[{{"mailbox":"hi","uid":1,"label":"  A\nB{}"}}]"#, "x".repeat(200)));
    assert!(!got[0].label.contains('\n'));
    assert_eq!(got[0].label.chars().count(), 60);
}

#[test]
fn what_is_not_json_or_not_a_list_is_nothing() {
    assert!(parse("").is_empty());
    assert!(parse("not json").is_empty());
    assert!(parse("42").is_empty());
    assert!(parse("{}").is_empty());
}

#[test]
fn a_missing_file_is_nothing() {
    let dir = tempfile::tempdir().unwrap();
    assert!(read_at(&dir.path().join("mail-triage.json")).is_empty());
}

#[test]
fn a_file_is_read_from_disk() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("mail-triage.json");
    std::fs::write(&path, r#"[{"mailbox":"sales","uid":2,"label":"Lead"}]"#).unwrap();
    assert_eq!(read_at(&path).len(), 1);
}

#[test]
fn the_file_the_job_writes_is_read_and_a_long_message_id_stays_whole() {
    let id = format!("{}@eurprd01.prod.outlook.com", "A".repeat(90));
    let got = parse(&format!(
        r#"{{"version":1,"updatedAt":"2026-12-21T06:00:00Z","mailboxes":{{"hi@databayt.org":{{"lastRunAt":"2026-12-21T06:00:00Z"}}}},"items":{{"hi@databayt.org|x":{{"mailbox":"hi@databayt.org","messageId":"<{id}>","uid":9,"label":"support","needsAnswer":true,"needsPerson":false,"answered":false,"companyId":null,"receivedAt":"2026-12-20T08:00:00.000Z","draft":"created","by":"rules"}}}}}}"#
    ));
    assert_eq!(got.len(), 1);
    assert_eq!(got[0].message_id, Some(format!("<{id}>")));
    assert_eq!(got[0].draft.as_deref(), Some("created"));
    assert!(got[0].needs_answer);
}
