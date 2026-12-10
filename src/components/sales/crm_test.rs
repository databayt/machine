use super::*;

const ID: &str = "123e4567-e89b-12d3-a456-426614174000";

#[test]
fn scope_and_ids_are_checked() {
    assert!(check_scope("hogwarts", "leads").is_ok());
    assert!(check_scope("souq", "leads").is_err());
    assert!(check_scope("mkan", "wave").is_err());
    assert!(check_id(ID).is_ok());
    assert!(check_id("../x").is_err());
    assert!(valid_job_key("hermes:hogwarts-crm-activity"));
    assert!(!valid_job_key("a b") && !valid_job_key("") && !valid_job_key("../x"));
}

#[test]
fn texts_are_trimmed_and_bounded() {
    assert_eq!(clean_name("  مدرسة النور ").unwrap(), "مدرسة النور");
    assert!(clean_name("   ").is_err());
    assert!(clean_name(&"x".repeat(121)).is_err());
    assert!(clean_name("a\nb").is_err());
    assert_eq!(clean_city(Some(" ")).unwrap(), None);
    assert!(clean_city(Some(&"x".repeat(81))).is_err());
    assert_eq!(clean_query(None).unwrap(), "");
    assert!(clean_query(Some(&"x".repeat(81))).is_err());
    assert!(clean_note("  ").is_err());
    assert!(clean_note(&"x".repeat(501)).is_err());
    assert_eq!(clean_note(" hi ").unwrap(), "hi");
}

#[test]
fn a_phone_is_international_and_never_repeated() {
    assert_eq!(clean_phone(None).unwrap(), None);
    assert_eq!(clean_phone(Some("  ")).unwrap(), None);
    assert_eq!(clean_phone(Some("+249 91 234 5678")).unwrap().as_deref(), Some("+249912345678"));
    assert_eq!(clean_phone(Some("00249912345678")).unwrap().as_deref(), Some("+249912345678"));
    let e = clean_phone(Some("0912345678")).unwrap_err().to_string();
    assert!(!e.contains("912345678"), "the number never comes back in an error");
    assert!(clean_phone(Some("249912345678")).is_err(), "no plus, no 00");
    assert!(clean_phone(Some("+0912345678")).is_err());
    assert!(clean_phone(Some("+1234567")).is_err());
    assert!(clean_phone(Some("+1234567890123456")).is_err());
    assert!(clean_phone(Some("+249+9123456789")).is_err());
    assert!(clean_phone(Some("+249abc912345")).is_err());
}

#[test]
fn a_change_is_exactly_one_thing() {
    assert_eq!(Change::of(Some("WARM"), None, None).unwrap(), Change::Stage("WARM".to_owned()));
    assert_eq!(Change::of(None, Some(ID), None).unwrap().field(), "ownerId");
    assert_eq!(Change::of(None, None, Some("+249912345678")).unwrap().field(), "phone");
    assert!(Change::of(Some("WARM"), Some(ID), None).is_err());
    assert!(Change::of(None, None, None).is_err());
    assert!(Change::of(Some("warm"), None, None).is_err());
    assert!(Change::of(None, Some("x"), None).is_err());
    assert!(Change::of(None, None, Some("0912345678")).is_err());
}

#[test]
fn a_board_is_read_leniently() {
    let text = format!(
        r#"{{"canAdd":true,"canOwn":false,"stages":[{{"id":"PROSPECT","inSub":true,"why":null}},{{"id":"SHORTLISTED","inSub":true,"why":{{"en":"Starts outreach","ar":"يبدأ"}}}},{{"inSub":true}}],
        "members":[{{"id":"{ID}","name":"Aseel"}},{{"name":"x"}}],
        "records":[{{"id":"{ID}","name":"School","stage":"PROSPECT","ownerId":null,"owner":null,"line":"Khartoum","phone":"249912345678"}},{{"id":"bad","name":"x"}}],"more":true}}"#
    );
    let l = parse_list(&text);
    assert!(l.can_add && !l.can_own && l.more);
    assert_eq!(l.stages.len(), 2, "a stage with no id is dropped");
    assert!(l.stages[0].why.is_none() && l.stages[1].why.as_ref().is_some_and(|w| w.en == "Starts outreach"));
    assert_eq!(l.members.len(), 1);
    assert_eq!(l.records.len(), 1, "a record with no uuid is dropped");
    assert_eq!(l.records[0].line, "Khartoum");
    assert_eq!(l.records[0].owner_id, "");
    assert_eq!(parse_list("nope"), CrmList::default());
}

#[test]
fn a_refusal_is_data() {
    let dup = parse_added(&format!(r#"{{"ok":false,"reason":"duplicate","matches":[{{"id":"{ID}","name":"School","stage":"WARM"}}]}}"#));
    assert!(!dup.ok && dup.reason.as_deref() == Some("duplicate") && dup.matches.len() == 1 && dup.id.is_none());
    let made = parse_added(&format!(r#"{{"ok":true,"id":"{ID}"}}"#));
    assert!(made.ok && made.id.as_deref() == Some(ID) && made.reason.is_none());
    let c = parse_changed(r#"{"ok":false,"reason":"confirm","why":{"en":"Creates a lead","ar":"ينشئ"}}"#);
    assert!(!c.ok && c.reason.as_deref() == Some("confirm") && c.why.is_some());
    assert_eq!(parse_changed(r#"{"ok":false,"reason":"use_paid"}"#).reason.as_deref(), Some("use_paid"));
    assert!(parse_changed(r#"{"ok":true}"#).ok);
    assert!(!parse_changed("").ok);
}

#[test]
fn team_jobs_keep_only_known_keys_and_verbs() {
    let t = parse_team_jobs(
        r#"{"jobs":[{"key":"sales-sync","state":"ok","paused":false,"lastOk":"2026-12-08T05:00:00Z","next":null,"actions":["run","pause","log"]},{"key":"a b","state":"ok"}],
        "pushedAt":"2026-12-08T06:00:00Z","pending":[{"id":"r1","key":"sales-sync","verb":"run","by":"ali","at":"2026-12-08T06:01:00Z"},{"id":"r2","key":"x","verb":"delete"}]}"#,
    );
    assert_eq!(t.jobs.len(), 1);
    assert_eq!(t.jobs[0].actions, vec!["run", "pause"]);
    assert_eq!(t.jobs[0].last_ok.as_deref(), Some("2026-12-08T05:00:00Z"));
    assert_eq!(t.pending.len(), 1);
    assert_eq!(parse_team_jobs("x"), TeamJobs::default());
}

#[test]
fn team_jobs_carry_the_pushed_log_tail() {
    let lines: Vec<String> = (0..45).map(|i| format!("\"l{i}\"")).collect();
    let t = parse_team_jobs(&format!(
        r#"{{"jobs":[{{"key":"a","log":{{"path":"~/x.md","at":"2026-12-10T07:00:00Z","lines":[{}]}}}},{{"key":"b","log":{{"lines":[]}}}},{{"key":"c"}}]}}"#,
        lines.join(",")
    ));
    let log = t.jobs[0].log.as_ref().expect("a has a log");
    assert_eq!((log.path.as_str(), log.lines.len(), log.lines[0].as_str()), ("~/x.md", 40, "l5"));
    assert!(t.jobs[1].log.is_none() && t.jobs[2].log.is_none());
}
