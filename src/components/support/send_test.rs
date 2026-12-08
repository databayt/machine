use super::*;
use std::fs;

use crate::support::send_config::{MAX_FILE_BYTES, MAX_NAME_CHARS, MAX_PREVIEW_CHARS};

const HASH: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

fn args(v: &[&str]) -> Vec<String> {
    v.iter().map(|s| (*s).to_owned()).collect()
}

fn word_of(e: &SupportError) -> String {
    e.to_string()
}

// ---- the arguments ----

#[test]
fn approve_binds_a_case_to_a_sha256() {
    assert_eq!(approve_args("alabidae-1", HASH).unwrap(), args(&["send", "alabidae-1", "--approve", "--expect", HASH]));
    for bad in ["", "ABCDEF", &HASH[..63], &HASH.to_uppercase(), &format!("{HASH}0"), &format!("{}g", &HASH[..63]), "a b"] {
        assert_eq!(word_of(&approve_args("alabidae-1", bad).unwrap_err()), "bad-input", "{bad}");
    }
    for bad_id in ["", "-x", "../x", "a b", "a;b", ".hidden", "a..b"] {
        assert!(approve_args(bad_id, HASH).is_err(), "{bad_id}");
    }
}

#[test]
fn take_back_and_clear_are_one_flag_each() {
    assert_eq!(cancel_args("c-1").unwrap(), args(&["send", "c-1", "--cancel"]));
    assert_eq!(clear_unknown_args("c-1").unwrap(), args(&["send", "c-1", "--clear-unknown"]));
    assert_eq!(outgoing_args(), args(&["outgoing"]));
    assert!(cancel_args("c 1").is_err());
    assert!(clear_unknown_args("--go").is_err(), "an id never starts with a dash");
}

#[test]
fn hashes_are_lowercase_hex_of_the_right_length() {
    assert!(valid_send_hash(HASH));
    assert!(!valid_send_hash(&HASH[..16]));
    assert!(valid_fix_hash("0123456789abcdef"));
    for bad in ["", "0123456789ABCDEF", "0123456789abcde", "0123456789abcdef0", "0123456789abcdeg", "--expect"] {
        assert!(!valid_fix_hash(bad), "{bad}");
    }
}

#[test]
fn a_refusal_becomes_one_fixed_word() {
    assert_eq!(refusal_word("c1: refused - the draft changed since the preview (hash mismatch): run the preview again (nothing sent)"), "changed");
    assert_eq!(refusal_word("c1: refused - an earlier send ended unknown (in-flight): look at the group first (nothing sent)"), "unknown-send");
    assert_eq!(refusal_word("c1 is at stage review, no draft yet - nothing to send"), "not-ready");
    assert_eq!(refusal_word("c1: refused - draft is missing or empty: /Users/x/draft.md"), "not-ready");
    assert_eq!(refusal_word("something else with a name Ahmed and +249123456789"), "refused");
    assert_eq!(refusal_word(""), "refused");
    for w in ["changed", "unknown-send", "not-ready", "refused"] {
        assert!(WORDS.contains(&w));
    }
}

// ---- the send state ----

#[test]
fn meta_keeps_only_approvals_and_unknown_sends_as_words() {
    let meta = r#"{
      "a": {"approved": {"hash": "secret-hash", "at": "2026-12-07T10:00:00.000Z"}, "note": "approved: goes out when the Mac is free", "sentAt": "x"},
      "b": {"sendUnknown": {"at": "2026-12-07T10:05:00Z", "reason": "row-not-confirmed", "detail": "a long text with a name", "row": 5}},
      "c": {"sendUnknown": {"at": "2026-12-07T10:06:00Z", "reason": "in-flight"}},
      "d": {"sendUnknown": {"reason": "a made up reason with spaces"}},
      "e": {"note": "nothing to see"},
      "f": 7,
      "../g": {"approved": {"at": "x"}}
    }"#;
    let rows = parse_meta(meta);
    let ids: Vec<&str> = rows.iter().map(|m| m.case_id.as_str()).collect();
    assert_eq!(ids, ["a", "b", "c", "d"], "e has nothing, f is not an object, ../g is not a case id");
    assert_eq!(rows[0], SendMeta { case_id: "a".into(), approved: true, approved_at: Some("2026-12-07T10:00:00.000Z".into()), unknown: None, unknown_at: None });
    assert_eq!((rows[1].unknown.as_deref(), rows[1].unknown_at.as_deref()), (Some("row-not-confirmed"), Some("2026-12-07T10:05:00Z")));
    assert_eq!(rows[2].unknown.as_deref(), Some("in-flight"));
    assert_eq!(rows[3].unknown.as_deref(), Some("other"), "an unknown reason is never forwarded");
    let shown = format!("{rows:?}");
    assert!(!shown.contains("secret-hash") && !shown.contains("long text"), "no hash, note or detail leaves");
    for bad in ["", "not json", "[]", "null", "7"] {
        assert!(parse_meta(bad).is_empty(), "{bad}");
    }
}

#[test]
fn only_an_approved_reply_wakes_the_timer() {
    assert!(has_approved(r#"{"a":{"approved":{"hash":"h","at":"t"}}}"#));
    assert!(!has_approved(r#"{"a":{"approved":null},"b":{"sendUnknown":{"reason":"locked"}}}"#));
    assert!(!has_approved("{}"));
    assert!(!has_approved("garbage"));
}

#[test]
fn meta_reads_from_the_state_folder() {
    let claude = tempfile::tempdir().unwrap();
    assert!(read_sends(claude.path()).is_empty(), "no file");
    fs::create_dir_all(claude.path().join("state/support")).unwrap();
    fs::write(claude.path().join("state/support/cases-meta.json"), r#"{"a":{"approved":{"at":"2026-12-07T10:00:00Z"}}}"#).unwrap();
    assert_eq!(read_sends(claude.path()).len(), 1);
}

// ---- the door guard ----

#[test]
fn only_a_whatsapp_case_at_the_send_stage_may_be_sent_from_here() {
    let claude = tempfile::tempdir().unwrap();
    fs::create_dir_all(claude.path().join("state/support")).unwrap();
    fs::write(
        claude.path().join("state/support/cases.json"),
        r#"{"cases":[
          {"id":"wa","school":"s","stage":"send","draftPath":"/x/d.md","door":"whatsapp"},
          {"id":"old","school":"s","stage":"send","draftPath":"/x/d.md"},
          {"id":"rep","school":"s","stage":"send","draftPath":"/x/d.md","door":"report"},
          {"id":"bot","school":"s","stage":"send","draftPath":"/x/d.md","door":"chatbot"},
          {"id":"early","school":"s","stage":"review","draftPath":"/x/d.md","door":"whatsapp"},
          {"id":"nodraft","school":"s","stage":"send","door":"whatsapp"}
        ]}"#,
    )
    .unwrap();
    assert!(whatsapp_case_in("wa", claude.path()).is_ok());
    assert!(whatsapp_case_in("old", claude.path()).is_ok(), "a row with no door is a WhatsApp case, as the loop reads it");
    for delivers_at_once in ["rep", "bot"] {
        assert_eq!(word_of(&whatsapp_case_in(delivers_at_once, claude.path()).unwrap_err()), "bad-input", "{delivers_at_once}");
    }
    for not_ready in ["early", "nodraft", "missing"] {
        assert_eq!(word_of(&whatsapp_case_in(not_ready, claude.path()).unwrap_err()), "not-ready", "{not_ready}");
    }
    assert_eq!(word_of(&whatsapp_case_in("--go", claude.path()).unwrap_err()), "bad-input");
    assert!(whatsapp_case_in("wa", tempfile::tempdir().unwrap().path()).is_err(), "no cases file");
}

// ---- what the scripts print ----

fn preview_line(check: &str) -> String {
    format!(r#"{{"preview":true,"case":"c1","chat":6,"text":"  Hello there  ","chatTitle":"Group ‏ title","check":{check},"hash":"{HASH}"}}"#)
}

#[test]
fn a_preview_carries_the_text_the_title_the_check_and_the_hash() {
    let p = parse_preview(&preview_line(r#"{"ok":true,"sent":false,"check":true,"willOpen":false}"#)).unwrap();
    assert_eq!((p.text.as_str(), p.ready, p.reason.clone(), p.hash.as_str()), ("Hello there", true, None, HASH));
    assert_eq!(p.chat_title.as_deref(), Some("Group  title"), "control and direction marks are dropped");
}

#[test]
fn a_refusing_check_keeps_only_a_known_reason() {
    let user = parse_preview(&preview_line(r#"{"ok":false,"sent":false,"reason":"user-active","detail":"idle 3 s, a person is at the Mac"}"#)).unwrap();
    assert_eq!((user.ready, user.reason.as_deref()), (false, Some("user-active")));
    let odd = parse_preview(&preview_line(r#"{"ok":false,"reason":"a name and a phone","detail":"x"}"#)).unwrap();
    assert_eq!(odd.reason.as_deref(), Some("other"));
    let none = parse_preview(&preview_line("null")).unwrap();
    assert_eq!((none.ready, none.reason.as_deref()), (false, Some("other")), "no check is not a pass");
    for reason in CHECK_REASONS {
        let p = parse_preview(&preview_line(&format!(r#"{{"ok":false,"reason":"{reason}"}}"#))).unwrap();
        assert_eq!(p.reason.as_deref(), Some(reason));
    }
}

#[test]
fn a_line_that_is_not_a_good_preview_is_none() {
    assert!(parse_preview("not json").is_none());
    assert!(parse_preview(r#"{"approved":true}"#).is_none());
    assert!(parse_preview(r#"{"preview":true,"text":"hi","hash":"abc","check":{"ok":true}}"#).is_none(), "a short hash");
    assert!(parse_preview(&format!(r#"{{"preview":true,"text":"  ","hash":"{HASH}","check":{{"ok":true}}}}"#)).is_none(), "empty text");
    let long = "a".repeat(MAX_PREVIEW_CHARS + 1);
    assert!(parse_preview(&format!(r#"{{"preview":true,"text":"{long}","hash":"{HASH}","check":{{"ok":true}}}}"#)).is_none());
}

#[test]
fn an_approval_says_approved_or_it_is_nothing() {
    assert_eq!(parse_approval(&format!(r#"{{"approved":true,"case":"c","hash":"{HASH}","expiresAt":"2026-12-07T12:00:00.000Z"}}"#)).unwrap().expires_at.as_deref(), Some("2026-12-07T12:00:00.000Z"));
    assert!(parse_approval(r#"{"approved":false}"#).is_none());
    assert!(parse_approval(r#"{"preview":true}"#).is_none());
    assert!(parse_approval("").is_none());
}

#[test]
fn outgoing_is_idle_sent_waiting_or_unknown() {
    assert_eq!(parse_outgoing(r#"{"outgoing":true,"waiting":0,"expired":0}"#), Some(Outgoing::Idle));
    assert_eq!(parse_outgoing(r#"{"outgoing":true,"case":"c","sent":true,"reason":null}"#), Some(Outgoing::Sent));
    assert_eq!(parse_outgoing(r#"{"outgoing":true,"case":"c","sent":false,"reason":"user-active"}"#), Some(Outgoing::Waiting));
    assert_eq!(parse_outgoing(r#"{"outgoing":true,"case":"c","sent":"unknown","reason":"row-not-confirmed"}"#), Some(Outgoing::Unknown));
    assert_eq!(parse_outgoing(r#"{"outgoing":true,"case":"c","reason":"refused"}"#), Some(Outgoing::Waiting), "a missing sent reads as not sent");
    assert_eq!(parse_outgoing(r#"{"cleared":true}"#), None);
    assert_eq!(parse_outgoing("nope"), None);
    assert_eq!([Outgoing::Idle, Outgoing::Sent, Outgoing::Waiting, Outgoing::Unknown].map(Outgoing::word), ["idle", "sent", "waiting", "unknown"]);
}

// ---- the proposal ----

fn proposal(json: &str) -> Option<Proposal> {
    parse_proposal(json)
}

#[test]
fn a_proposal_is_a_listed_verb_with_only_its_own_arguments() {
    let p = proposal(r#"{"v":1,"playbook":"empty-timetable","verb":"place-student","args":{"who":"[STUDENT_1]"},"finding":"no-section"}"#).unwrap();
    assert_eq!((p.verb, p.args), ("place-student", vec![("who", "[STUDENT_1]".to_owned())]));
    let p = proposal(r#"{"v":1,"verb":"move-classes","args":{"sections":"all","to":"[TEACHER_2]","from":"[TEACHER_1]"}}"#).unwrap();
    assert_eq!(p.args.iter().map(|(n, _)| *n).collect::<Vec<_>>(), ["from", "to", "sections"], "in the verb's order, whatever the file's");
    assert!(proposal(r#"{"v":1,"verb":"set-role","args":{"who":"[TEACHER_1]","role":"ADMIN"}}"#).is_some());
    assert!(proposal(r#"{"v":1,"verb":"first-login","args":{"who":"[TEACHER_3]"}}"#).is_some());
    assert!(proposal(r#"{"v":1,"verb":"place-student","args":{"who":"[STUDENT_1]","section-name":"٣ أ"}}"#).is_some(), "an Arabic section name");
    assert!(proposal(r#"{"v":1,"verb":"place-student","args":{"who":"[STUDENT_1]","section":"clx9a8b7c0001"}}"#).is_some());
}

#[test]
fn a_proposal_that_is_not_exactly_right_is_none() {
    let bad = [
        "",
        "not json",
        "[]",
        r#"{"verb":"first-login","args":{"who":"[TEACHER_1]"}}"#,
        r#"{"v":2,"verb":"first-login","args":{"who":"[TEACHER_1]"}}"#,
        r#"{"v":1,"verb":"drop-table","args":{"who":"[TEACHER_1]"}}"#,
        r#"{"v":1,"verb":"first-login","args":{"who":"[TEACHER_1]","role":"ADMIN"}}"#,
        r#"{"v":1,"verb":"first-login","args":{}}"#,
        r#"{"v":1,"verb":"first-login"}"#,
        r#"{"v":1,"verb":"set-role","args":{"who":"[TEACHER_1]"}}"#,
        r#"{"v":1,"verb":"set-role","args":{"who":"[TEACHER_1]","role":"OWNER"}}"#,
        r#"{"v":1,"verb":"move-classes","args":{"from":"[TEACHER_1]","to":"[TEACHER_2]"}}"#,
        r#"{"v":1,"verb":"first-login","args":{"who":"Ahmed Ali"}}"#,
        r#"{"v":1,"verb":"first-login","args":{"who":"[PHONE_1]"}}"#,
        r#"{"v":1,"verb":"first-login","args":{"who":"[TEACHER_1] --case x"}}"#,
        r#"{"v":1,"verb":"first-login","args":{"who":7}}"#,
        r#"{"v":1,"verb":"place-student","args":{"who":"[STUDENT_1]","section":"a","section-name":"b"}}"#,
        r#"{"v":1,"verb":"place-student","args":{"who":"[STUDENT_1]","section-name":"--help"}}"#,
        r#"{"v":1,"verb":"place-student","args":{"who":"[STUDENT_1]","section-name":"apply"}}"#,
        r#"{"v":1,"verb":"move-classes","args":{"from":"[TEACHER_1]","to":"[TEACHER_2]","sections":"a,apply"}}"#,
    ];
    for b in bad {
        assert!(proposal(b).is_none(), "{b}");
    }
}

#[test]
fn argument_values_pass_a_strict_allowlist() {
    for tag in ["[STUDENT_1]", "[TEACHER_12]", "[GUARDIAN_999999]", "[PERSON_3]"] {
        assert!(valid_tag(tag), "{tag}");
    }
    for tag in ["", "[STUDENT]", "[STUDENT_]", "[student_1]", "[PHONE_1]", "[EMAIL_1]", "STUDENT_1", "[STUDENT_1", "[STUDENT_1234567]", "[STUDENT_1x]", "[STUDENT_1] x", "[STUDENT_-1]", "--x"] {
        assert!(!valid_tag(tag), "{tag}");
    }
    assert!(valid_arg("role", "ADMIN") && valid_arg("role", "TEACHER"));
    for r in ["admin", "OWNER", "ADMIN ", "", "SUPER_ADMIN"] {
        assert!(!valid_arg("role", r), "{r}");
    }
    for ok in ["all", "a1", "٣ أ", "Grade 5-A", "5.B", "abc,def", "٣ أ,٤ ب"] {
        assert!(valid_arg("sections", ok), "{ok}");
    }
    for bad in ["", "-a", "--x", "a,,b", "a, b", " a", "a ", "a;b", "a|b", "a$(x)", "a`b`", "a\nb", "a b  c", ",a", "apply", "x,apply", &"a,".repeat(21), &"a".repeat(201)] {
        assert!(!valid_arg("sections", bad), "{bad:?}");
    }
    assert!(!valid_arg("section", "٣ أ"), "a section id is plain");
    assert!(!valid_arg("section", "-x") && !valid_arg("section", "a b") && !valid_arg("section", ""));
    assert!(!valid_arg("section-name", &"é".repeat(41)) && !valid_arg("section-name", "-a") && !valid_arg("section-name", ""));
    assert!(!valid_arg("expect", "0123456789abcdef"), "only a verb's own names");
    assert!(!valid_arg("case", "x"));
}

#[test]
fn fix_arguments_are_one_argv_entry_each_and_apply_binds_the_hash() {
    let p = proposal(r#"{"v":1,"verb":"move-classes","args":{"from":"[TEACHER_1]","to":"[TEACHER_2]","sections":"٣ أ,٤ ب"}}"#).unwrap();
    assert_eq!(
        fix_args("alabidae", "c-1", &p, FixMode::Dry).unwrap(),
        args(&["alabidae", "move-classes", "--case", "c-1", "--from", "[TEACHER_1]", "--to", "[TEACHER_2]", "--sections", "٣ أ,٤ ب"]),
        "a value with a space is still ONE argument"
    );
    let applied = fix_args("alabidae", "c-1", &p, FixMode::Apply("0123456789abcdef")).unwrap();
    assert_eq!(applied[applied.len() - 3..], args(&["apply", "--expect", "0123456789abcdef"]));
    for bad_hash in ["", "0123456789abcde", "0123456789ABCDEF", "--help"] {
        assert!(fix_args("alabidae", "c-1", &p, FixMode::Apply(bad_hash)).is_err(), "{bad_hash}");
    }
    assert!(fix_args("../x", "c-1", &p, FixMode::Dry).is_err(), "school");
    assert!(fix_args("alabidae", "-c", &p, FixMode::Dry).is_err(), "case");
}

#[test]
fn fix_arguments_are_checked_again_even_if_a_proposal_is_built_by_hand() {
    let evil = |verb, name, value: &str| Proposal { verb, args: vec![(name, value.to_owned())] };
    assert!(fix_args("s", "c", &evil("first-login", "who", "[TEACHER_1]"), FixMode::Dry).is_ok());
    assert!(fix_args("s", "c", &evil("first-login", "who", "x; rm -rf ~"), FixMode::Dry).is_err());
    assert!(fix_args("s", "c", &evil("first-login", "section", "x"), FixMode::Dry).is_err(), "not this verb's argument");
    assert!(fix_args("s", "c", &evil("set-role", "role", "--role"), FixMode::Dry).is_err());
    assert!(fix_args("s", "c", &evil("nuke", "who", "[TEACHER_1]"), FixMode::Dry).is_err(), "not a verb");
}

// ---- the dry run's line ----

#[test]
fn a_dry_run_line_reads_counts_window_live_classes_and_hash() {
    let l = parse_fix_line(r#"{"ok":true,"dryRun":true,"verb":"move-classes","case":"c","counts":{"timetables":12,"subjectTeachers":2,"sessions":5},"sections":3,"targetHasLogin":true,"windowOpen":false,"liveClasses":1,"hash":"0123456789abcdef","next":"apply --expect 0123456789abcdef"}"#).unwrap();
    assert!(l.ok && !l.applied && l.refused.is_none());
    assert_eq!(l.counts.iter().map(|c| (c.name.as_str(), c.n)).collect::<Vec<_>>(), [("sessions", 5), ("subjectTeachers", 2), ("timetables", 12)]);
    assert_eq!((l.sections, l.window_open, l.live_classes, l.hash.as_deref()), (Some(3), false, 1, Some("0123456789abcdef")));
    let place = parse_fix_line(r#"{"ok":true,"dryRun":true,"counts":{"students":1},"sectionsInGrade":2,"windowOpen":true,"liveClasses":0,"hash":"0123456789abcdef"}"#).unwrap();
    assert_eq!((place.sections, place.window_open, place.live_classes), (Some(2), true, 0));
    let bad_hash = parse_fix_line(r#"{"ok":true,"dryRun":true,"hash":"zzz"}"#).unwrap();
    assert_eq!(bad_hash.hash, None, "a hash that is not 16 hex digits is dropped");
}

#[test]
fn a_refusal_is_a_known_word_read_from_the_refused_key() {
    let r = parse_fix_line(r#"{"ok":false,"verb":"place-student","refused":"already-placed","detail":"Ahmed is in 5A"}"#).unwrap();
    assert_eq!((r.ok, r.refused.as_deref()), (false, Some("already-placed")));
    assert_eq!(parse_fix_line(r#"{"ok":false,"refused":"Ahmed Ali +249 12 345"}"#).unwrap().refused.as_deref(), Some("other"));
    assert_eq!(parse_fix_line(r#"{"ok":false,"error":"x"}"#).unwrap().refused.as_deref(), Some("other"));
    for w in FIX_REFUSALS {
        assert_eq!(parse_fix_line(&format!(r#"{{"ok":false,"refused":"{w}"}}"#)).unwrap().refused.as_deref(), Some(w));
    }
    assert!(parse_fix_line("nope").is_none());
    assert!(parse_fix_line(r#"{"dryRun":true}"#).is_none(), "no ok");
}

#[test]
fn an_apply_line_says_applied_and_where_the_pin_went_without_showing_it() {
    let a = parse_fix_line(r#"{"ok":true,"applied":true,"verb":"first-login","case":"c","counts":{"users":1,"teachers":1},"backup":"x.json","pinStored":"private-pins-folder"}"#).unwrap();
    assert!(a.ok && a.applied && a.pin_stored);
    let b = parse_fix_line(r#"{"ok":true,"applied":true,"pinStored":"1234"}"#).unwrap();
    assert!(!b.pin_stored, "only the fixed word counts");
}

// ---- names behind tags, and the files they live in ----

const MASK: &str = r#"{"v":1,"school":"alabidae","caseId":"c-1","tags":{"[STUDENT_1]":{"kind":"student","value":"  Test\u0007 Student  ","ids":["id1"]},"[TEACHER_1]":{"kind":"teacher","value":""}}}"#;

#[test]
fn a_tag_shows_the_name_from_the_local_mask_or_itself() {
    assert_eq!(mask_name(MASK, "alabidae", "c-1", "[STUDENT_1]").as_deref(), Some("Test Student"));
    assert_eq!(mask_name(MASK, "alabidae", "c-1", "[TEACHER_1]"), None, "an empty value");
    assert_eq!(mask_name(MASK, "alabidae", "c-1", "[TEACHER_9]"), None, "an unknown tag");
    assert_eq!(mask_name(MASK, "other", "c-1", "[STUDENT_1]"), None, "another school's mask");
    assert_eq!(mask_name(MASK, "alabidae", "c-2", "[STUDENT_1]"), None, "another case's mask");
    assert_eq!(mask_name("not json", "alabidae", "c-1", "[STUDENT_1]"), None);
    let long = format!(r#"{{"v":1,"school":"s","caseId":"c","tags":{{"[STUDENT_1]":{{"value":"{}"}}}}}}"#, "x".repeat(300));
    assert_eq!(mask_name(&long, "s", "c", "[STUDENT_1]").unwrap().chars().count(), MAX_NAME_CHARS);
}

#[test]
fn the_view_names_each_person_and_never_shows_an_id() {
    let p = proposal(r#"{"v":1,"verb":"move-classes","args":{"from":"[TEACHER_1]","to":"[TEACHER_2]","sections":"all"}}"#).unwrap();
    let mask = r#"{"v":1,"school":"s","caseId":"c","tags":{"[TEACHER_1]":{"kind":"teacher","value":"Teacher One","ids":["secret-id"]}}}"#;
    let v = fix_view(&p, "s", "c", Some(mask));
    assert_eq!(v.verb, "move-classes");
    assert_eq!(v.people, [FixPerson { arg: "from".into(), name: "Teacher One".into() }, FixPerson { arg: "to".into(), name: "[TEACHER_2]".into() }]);
    assert_eq!(v.sections.as_deref(), Some("all"));
    assert!(!format!("{v:?}").contains("secret-id"));
    let bare = fix_view(&p, "s", "c", None);
    assert_eq!(bare.people[0].name, "[TEACHER_1]", "no mask file: the raw tag");
}

#[test]
fn private_files_are_read_only_from_the_support_cache() {
    let home = tempfile::tempdir().unwrap();
    let dir = home.path().join(".cache/support/s/fixes");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("c-1.json"), "{}").unwrap();
    assert_eq!(private_json_in("s", "fixes", "c-1", home.path()).unwrap().as_deref(), Some("{}"));
    assert_eq!(private_json_in("s", "fixes", "c-2", home.path()).unwrap(), None, "no file is nothing");
    assert_eq!(private_json_in("s", "masks", "c-1", home.path()).unwrap(), None);
    for bad in ["..", "../x", "a/b", "", "-x"] {
        assert!(private_json_in(bad, "fixes", "c-1", home.path()).is_err(), "school {bad}");
        assert!(private_json_in("s", "fixes", bad, home.path()).is_err(), "case {bad}");
    }
    fs::write(dir.join("big.json"), vec![b' '; usize::try_from(MAX_FILE_BYTES).unwrap() + 1]).unwrap();
    assert_eq!(private_json_in("s", "fixes", "big", home.path()).unwrap(), None, "too big to read");
    #[cfg(unix)]
    {
        let outside = home.path().join("secret.json");
        fs::write(&outside, "{}").unwrap();
        std::os::unix::fs::symlink(&outside, dir.join("link.json")).unwrap();
        assert!(private_json_in("s", "fixes", "link", home.path()).is_err(), "a symlink out of the cache is refused");
    }
}

#[test]
fn errors_are_always_words_from_the_list() {
    for e in [
        approve_args("bad id", HASH).unwrap_err(),
        cancel_args("").unwrap_err(),
        fix_args("../x", "c", &Proposal { verb: "first-login", args: vec![] }, FixMode::Dry).unwrap_err(),
        whatsapp_case_in("zzz", tempfile::tempdir().unwrap().path()).unwrap_err(),
    ] {
        assert!(WORDS.contains(&word_of(&e).as_str()), "{e}");
    }
}
