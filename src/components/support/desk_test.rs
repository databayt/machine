//! Tests of the live desk: the queue words, the trace, the rollup, the attachments, the auto switch, the notified ids and the
//! attachment argv allowlist.

use std::{collections::BTreeSet, fs, path::Path};

use super::{
    attach::{attachments_in, parse_attachments},
    auto::{auto_switch_args, parse_auto},
    notify::{NOTIFY_REASONS, body_of, kept, load_told, newly_waiting, save_told, script_of},
    parse_cases, queue_of,
    queue::{QUEUES, word_of},
    send::{attach_args, attach_path_in},
    trace::{parse_line, parse_trace, rollup_in, trace_in},
    types::Case,
};

fn case(id: &str, queue: &str, reason: Option<&str>) -> Case {
    Case { id: id.to_owned(), queue: queue.to_owned(), wait_reason: reason.map(str::to_owned), ..Case::default() }
}

// ---- queue ----

#[test]
fn a_missing_or_unknown_queue_comes_from_the_stage() {
    assert_eq!(queue_of(None, "done"), "done");
    assert_eq!(queue_of(None, "triage"), "new");
    assert_eq!(queue_of(Some("garbage"), "done"), "done");
    assert_eq!(queue_of(Some("garbage"), "send"), "new");
    assert_eq!(queue_of(Some(""), "review"), "new");
    for q in QUEUES {
        assert_eq!(queue_of(Some(q), "triage"), q, "the loop's own word wins");
    }
    assert_eq!(queue_of(Some("waiting"), "done"), "waiting");
}

#[test]
fn the_new_fields_parse_and_bad_ones_are_dropped() {
    let text = r#"{"cases":[
        {"id":"a","stage":"triage","queue":"waiting","waitReason":"needs-human","brainAt":"2026-12-13T10:00:00Z","playbook":"login-reset","confidence":0.82},
        {"id":"b","stage":"done"},
        {"id":"c","stage":"send","queue":"thinking","waitReason":"Needs Human!","playbook":"../x","confidence":7}]}"#;
    let list = parse_cases(text).cases;
    assert_eq!((list[0].queue.as_str(), list[0].wait_reason.as_deref(), list[0].playbook.as_deref(), list[0].confidence), ("waiting", Some("needs-human"), Some("login-reset"), Some(0.82)));
    assert_eq!((list[1].queue.as_str(), list[1].wait_reason.clone()), ("done", None), "no field: derived from the stage");
    assert_eq!((list[2].queue.as_str(), list[2].wait_reason.clone(), list[2].playbook.clone(), list[2].confidence), ("thinking", None, None, None));
    assert_eq!(word_of(Some("fix-pending")).as_deref(), Some("fix-pending"));
    assert_eq!(word_of(Some("")), None);
    assert_eq!(word_of(Some(&"x".repeat(25))), None);
}

// ---- trace ----

const TRACE: &str = concat!(
    r#"{"at":"2026-12-13T10:00:00Z","station":"read","outcome":"read","ms":12}"#, "\n",
    r#"{"at":"2026-12-13T10:00:05Z","station":"understand","outcome":"login","model":"claude-haiku","tokens":321,"ms":1800}"#, "\n",
    "not json\n",
    r#"{"at":"2026-12-13T10:00:09Z","station":"mystery","outcome":"x"}"#, "\n",
    r#"{"at":"2026-12-13T10:00:10Z","station":"answer","outcome":"needs-human","reason":"unsure"}"#, "\n",
    r#"{"at":"2026-12-13T10:00:11Z","station":"send","outcome":"Sent to Ahmed +249123"}"#, "\n",
);

#[test]
fn a_trace_keeps_known_stations_in_order_and_words_only() {
    let lines = parse_trace(TRACE);
    assert_eq!(lines.iter().map(|l| l.station.as_str()).collect::<Vec<_>>(), ["read", "understand", "answer", "send"]);
    assert_eq!((lines[1].ms, lines[1].tokens, lines[1].model.as_deref()), (Some(1800), Some(321), Some("claude-haiku")));
    assert_eq!(lines[2].reason.as_deref(), Some("unsure"));
    assert_eq!(lines[3].outcome, "other", "an outcome that is not one word never reaches the screen");
    assert!(parse_line(r#"{"station":"read","outcome":"x"}"#).is_none(), "no time, no line");
}

#[test]
fn a_trace_is_read_inside_the_support_cache_only() {
    let home = tempfile::tempdir().unwrap();
    let dir = home.path().join(".cache/support/alabidae/trace");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("c1.jsonl"), TRACE).unwrap();
    assert_eq!(trace_in("alabidae", "c1", home.path()).unwrap().len(), 4);
    assert!(trace_in("alabidae", "nope", home.path()).unwrap().is_empty(), "no file is an empty trace");
    assert!(trace_in("../x", "c1", home.path()).is_err());
    assert!(trace_in("alabidae", "../c1", home.path()).is_err());
    #[cfg(unix)]
    {
        let outside = tempfile::tempdir().unwrap();
        fs::write(outside.path().join("o.jsonl"), TRACE).unwrap();
        std::os::unix::fs::symlink(outside.path().join("o.jsonl"), dir.join("link.jsonl")).unwrap();
        assert!(trace_in("alabidae", "link", home.path()).is_err(), "a link out of the cache is refused");
    }
}

#[test]
fn the_rollup_counts_the_answers_of_the_week_by_outcome() {
    let home = tempfile::tempdir().unwrap();
    let dir = home.path().join(".cache/support/alabidae/trace");
    fs::create_dir_all(&dir).unwrap();
    let line = |at: &str, st: &str, o: &str| format!("{{\"at\":\"{at}\",\"station\":\"{st}\",\"outcome\":\"{o}\"}}\n");
    let a = line("2026-12-12T10:00:00Z", "answer", "sent") + &line("2026-12-12T10:00:01Z", "send", "sent") + &line("2026-11-01T10:00:00Z", "answer", "sent");
    let b = line("2026-12-13T09:00:00Z", "answer", "sent") + &line("2026-12-13T09:00:01Z", "answer", "needs-human");
    fs::write(dir.join("a.jsonl"), a).unwrap();
    fs::write(dir.join("b.jsonl"), b).unwrap();
    fs::write(dir.join("notes.txt"), "x").unwrap();
    let since = super::reader::epoch_of("2026-12-07T00:00:00Z").unwrap();
    let r = rollup_in(home.path(), since, 7);
    assert_eq!(r.days, 7);
    assert_eq!(r.outcomes.iter().map(|o| (o.outcome.as_str(), o.n)).collect::<Vec<_>>(), [("sent", 2), ("needs-human", 1)]);
    assert!(rollup_in(Path::new("/nonexistent-home"), since, 7).outcomes.is_empty());
}

// ---- attachments ----

#[test]
fn a_verdict_shows_only_known_attachments_by_name() {
    let v = r#"{"v":1,"reply":"secret text","attach":[
        {"kind":"video","path":"/Users/x/media/hogwarts/ar/login/video.mp4","slug":"login"},
        {"kind":"guide","url":"https://hogwarts.databayt.org/guide/login","slug":"login-guide"},
        {"kind":"audio","slug":"x"},{"kind":"video","slug":"../x"},{"kind":"guide","url":"http://x","slug":"plain"}]}"#;
    let got = parse_attachments(v);
    assert_eq!(got.len(), 3);
    assert_eq!((got[0].kind.as_str(), got[0].file.as_deref(), got[0].url.clone()), ("video", Some("video.mp4"), None));
    assert_eq!(got[1].url.as_deref(), Some("https://hogwarts.databayt.org/guide/login"));
    assert_eq!(got[2].url, None, "only https links");
    assert!(parse_attachments("{}").is_empty() && parse_attachments("nope").is_empty());
}

#[test]
fn a_verdict_is_read_from_the_support_cache_only() {
    let home = tempfile::tempdir().unwrap();
    let dir = home.path().join(".cache/support/alabidae/verdicts");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("c1.json"), r#"{"attach":[{"kind":"guide","slug":"g"}]}"#).unwrap();
    assert_eq!(attachments_in("alabidae", "c1", home.path()).unwrap().len(), 1);
    assert!(attachments_in("alabidae", "c2", home.path()).unwrap().is_empty());
    assert!(attachments_in("a/b", "c1", home.path()).is_err());
}

// ---- send argv: --attach ----

#[test]
fn only_files_under_the_two_folders_can_be_attached() {
    let home = tempfile::tempdir().unwrap();
    let media = home.path().join("media/hogwarts/ar");
    let attach = home.path().join(".cache/support/alabidae/attach");
    let other = home.path().join(".cache/support/alabidae/drafts");
    for d in [&media, &attach, &other] {
        fs::create_dir_all(d).unwrap();
    }
    let ok1 = media.join("a.mp4");
    let ok2 = attach.join("b.PNG");
    let bad_kind = media.join("c.sh");
    let bad_dir = other.join("d.png");
    for f in [&ok1, &ok2, &bad_kind, &bad_dir] {
        fs::write(f, "x").unwrap();
    }
    let h = home.path();
    let s = |p: &Path| p.display().to_string();
    assert!(attach_path_in("alabidae", &s(&ok1), h).is_ok());
    assert!(attach_path_in("alabidae", &s(&ok2), h).is_ok());
    assert!(attach_path_in("alabidae", &s(&bad_kind), h).is_err(), "a script is not an attachment");
    assert!(attach_path_in("alabidae", &s(&bad_dir), h).is_err(), "another folder");
    assert!(attach_path_in("other", &s(&ok2), h).is_err(), "another school's folder");
    assert!(attach_path_in("alabidae", &s(&media.join("../../../.cache/support/alabidae/drafts/d.png")), h).is_err(), "`..` is resolved first");
    assert!(attach_path_in("alabidae", "relative.mp4", h).is_err());
    assert!(attach_path_in("alabidae", &s(&media.join("missing.mp4")), h).is_err());
    assert!(attach_path_in("../x", &s(&ok1), h).is_err());
    let args = attach_args("alabidae", &s(&ok1), true, Some("c-1"), h).unwrap();
    assert_eq!(args[..2], ["alabidae", "--attach"]);
    assert_eq!(args[3..], ["--check", "--case", "c-1"]);
    assert!(!args.iter().any(|a| a == "--auto"), "the app never passes --auto");
    assert!(attach_args("alabidae", &s(&ok1), false, Some("-x; rm"), h).is_err());
    assert_eq!(attach_args("alabidae", &s(&ok1), false, None, h).unwrap().len(), 3);
}

// ---- auto switch ----

#[test]
fn the_auto_switch_takes_three_words_and_shadow_is_the_safe_reading() {
    assert_eq!(auto_switch_args("on").unwrap(), ["auto-switch", "on"]);
    assert_eq!(auto_switch_args("status").unwrap(), ["auto-switch", "status"]);
    for bad in ["", "ON", "on; ls", "--on", "toggle"] {
        assert!(auto_switch_args(bad).is_err(), "{bad}");
    }
    let live = parse_auto(r#"{"on":true,"enabled":true,"mode":"live"}"#).unwrap();
    assert_eq!((live.on, live.mode.as_str()), (true, "live"));
    let off = parse_auto(r#"{"on":false,"enabled":true,"mode":"shadow"}"#).unwrap();
    assert_eq!((off.on, off.mode.as_str()), (false, "shadow"));
    assert_eq!(parse_auto(r#"{"on":true,"enabled":false,"mode":"live"}"#).unwrap().mode, "shadow", "live needs the pack too");
    assert_eq!(parse_auto(r#"{"on":true,"enabled":true}"#).unwrap().mode, "shadow");
    assert!(parse_auto(r#"{"enabled":true}"#).is_none() && parse_auto("x").is_none());
}

// ---- notifications ----

#[test]
fn only_new_waiting_cases_that_need_a_person_are_announced() {
    let cases = vec![
        case("a", "waiting", Some("needs-human")),
        case("b", "waiting", Some("fix-pending")),
        case("c", "waiting", Some("brain-failed")),
        case("d", "waiting", Some("daily-cap")),
        case("e", "waiting", None),
        case("f", "sent", Some("needs-human")),
        case("g", "waiting", Some("needs-human")),
    ];
    let told: BTreeSet<String> = ["g", "gone"].map(str::to_owned).into();
    let fresh = newly_waiting(&cases, &told);
    assert_eq!(fresh.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), ["a", "b", "c"]);
    let after = kept(&cases, &told, &fresh);
    assert_eq!(after.iter().map(String::as_str).collect::<Vec<_>>(), ["a", "b", "c", "g"], "a case that left the list is forgotten");
    assert!(newly_waiting(&cases, &after).is_empty(), "told once, never again");
    for r in NOTIFY_REASONS {
        assert!(script_of(r).starts_with("display notification \"") && !body_of(r).contains('"'));
    }
}

#[test]
fn the_notified_ids_survive_a_restart_and_no_file_is_the_first_run() {
    let dir = tempfile::tempdir().unwrap();
    assert!(load_told(dir.path()).is_none());
    let ids: BTreeSet<String> = ["a", "b"].map(str::to_owned).into();
    save_told(dir.path(), &ids).unwrap();
    assert_eq!(load_told(dir.path()), Some(ids));
    fs::write(dir.path().join("support-notified.json"), "garbage").unwrap();
    assert!(load_told(dir.path()).is_none(), "a damaged file is a first run: it records, never floods");
}
