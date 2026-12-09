#![allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right; the lint's `assert_eq!(x, [] as [T; 0])` needs Debug + PartialEq on every element type

use super::*;
use std::{fs, path::Path};

use super::run::script;

const CASES: &str = include_str!("fixtures/cases.json");
const BENCH: &str = include_str!("fixtures/bench.json");
const KB_TODAY: &str = include_str!("fixtures/kb-today.json");
const RUN_SLA: &str = include_str!("fixtures/run-sla.json");

#[test]
fn cases_parse_and_skip_what_has_no_id() {
    let list = parse_cases(CASES);
    assert_eq!(list.updated.as_deref(), Some("2026-11-29T18:00:00Z"));
    assert_eq!(list.cases.len(), 3, "the row without an id is dropped");
    let a = &list.cases[0];
    assert_eq!(a.id, "alabidae-20261129-001");
    assert_eq!((a.issue, a.tier), (Some(512), Some(1)));
    assert_eq!(a.waiting_on, "human");
    assert_eq!(a.url.as_deref(), Some("https://github.com/databayt/hogwarts/issues/512"));
    assert!(a.draft_path.is_some());
    let b = &list.cases[1];
    assert_eq!((b.issue, b.url.clone(), b.draft_path.clone()), (None, None, None));
    assert_eq!(b.lane, "hermes");
}

#[test]
fn a_wrong_typed_field_is_empty_not_fatal() {
    let odd = &parse_cases(CASES).cases[2];
    assert_eq!(odd.id, "odd-1");
    assert_eq!(odd.tier, None, "a string tier is no tier");
    assert_eq!(odd.issue, None);
    assert_eq!(odd.title, "7", "a number reads as its text");
    assert_eq!(odd.stage, "triage");
}

#[test]
fn broken_or_missing_state_is_empty() {
    for bad in ["", "not json", "[]", "null", r#"{"cases": 7}"#] {
        assert_eq!(parse_cases(bad), CaseList { updated: None, cases: vec![] }, "{bad}");
        assert!(parse_bench(bad).stages.is_empty());
        assert!(parse_kb(bad).entries.is_empty());
    }
    let dir = tempfile::tempdir().unwrap();
    let s = read_state(dir.path());
    assert!(s.cases.cases.is_empty() && s.bench.stages.is_empty() && s.kb.entries.is_empty());
    assert_eq!(s.runs.len(), JOBS.len());
    assert!(s.runs.iter().all(|r| r.status == "none"));
}

#[test]
fn bench_orders_stages_and_lanes() {
    let b = parse_bench(BENCH);
    assert_eq!(b.updated.as_deref(), Some("2026-11-27T10:00:00Z"));
    let order: Vec<&str> = b.stages.iter().map(|s| s.stage.as_str()).collect();
    assert_eq!(order, ["ingest", "draft", "weird"], "known stages in run order, unknown last");
    let draft = &b.stages[1];
    assert_eq!((draft.holder.as_str(), draft.pinned.clone(), draft.live_pass), ("claude", None, Some(0.92)));
    let lanes: Vec<(&str, u32)> = draft.lanes.iter().map(|l| (l.lane.as_str(), l.n)).collect();
    assert_eq!(lanes, [("haiku", 12), ("claude", 30)], "lanes in the fixed lane order");
    assert_eq!(b.stages[0].pinned.as_deref(), Some("script"));
    assert_eq!(b.stages[0].live_pass, None);
    assert_eq!(b.stages[2].lanes[0].n, 0, "a missing n is zero");
}

#[test]
fn kb_entries_take_numeric_ids() {
    let k = parse_kb(KB_TODAY);
    assert_eq!(k.date.as_deref(), Some("2026-11-29"));
    assert_eq!(k.entries.len(), 2);
    assert_eq!(k.entries[0].guide_slug, "login-locked");
    assert_eq!(k.entries[1].id, "12");
}

#[test]
fn a_run_file_gives_the_last_state() {
    let r = parse_run("sla", Some(RUN_SLA));
    assert_eq!((r.status.as_str(), r.needs_human), ("fail", true));
    assert_eq!(r.summary, "2 cases past SLA");
    assert_eq!(r.ts.as_deref(), Some("2026-11-29T18:15:00Z"));
    assert_eq!(parse_run("sla", None).status, "none");
    assert_eq!(parse_run("sla", Some("garbage")).status, "none");
}

#[test]
fn read_state_reads_the_ledger_by_job_name() {
    let dir = tempfile::tempdir().unwrap();
    fs::create_dir_all(dir.path().join("state/support")).unwrap();
    fs::create_dir_all(dir.path().join("state/runs")).unwrap();
    fs::write(dir.path().join("state/support/cases.json"), CASES).unwrap();
    fs::write(dir.path().join("state/runs/support:sla.json"), RUN_SLA).unwrap();
    let s = read_state(dir.path());
    assert_eq!(s.cases.cases.len(), 3);
    let sla = s.runs.iter().find(|r| r.job == "sla").unwrap();
    assert_eq!(sla.status, "fail");
    assert_eq!(s.runs.iter().filter(|r| r.status == "none").count(), JOBS.len() - 1);
}

#[test]
fn pin_is_validated_against_the_fixed_lists() {
    assert_eq!(pin_args("draft", "claude").unwrap(), ["pin", "draft", "claude"]);
    assert_eq!(pin_args("draft", "clear").unwrap(), ["pin", "draft", "clear"]);
    assert!(pin_args("done", "claude").is_err());
    assert!(pin_args("../x", "claude").is_err());
    assert!(pin_args("draft", "gpt").is_err());
    assert!(pin_args("draft", "claude; rm -rf ~").is_err());
    assert!(pin_args("--help", "claude").is_err());
}

#[test]
fn ids_are_plain_and_never_flags() {
    assert!(valid_id("alabidae-20261129-001"));
    assert!(valid_id("kb-0007"));
    for bad in ["", "-x", ".hidden", "a b", "a/b", "a..b", "a;b", "--apply", "ا", &"x".repeat(81)] {
        assert!(!valid_id(bad), "{bad}");
    }
    assert_eq!(send_args("alabidae-1").unwrap(), ["send", "alabidae-1"]);
    assert!(send_args("--help").is_err());
    assert_eq!(retire_args("kb-0007").unwrap(), ["retire", "kb-0007", "--apply"]);
    assert!(retire_args("x --apply").is_err());
}

#[test]
fn jobs_are_the_six_support_jobs() {
    let (name, args) = job_args("sla").unwrap();
    assert_eq!((name.as_str(), args), ("support:sla", vec!["sla".to_owned()]));
    for j in JOBS {
        assert!(job_args(j).is_ok());
    }
    assert!(job_args("funnel").is_err());
    assert!(job_args("sla; x").is_err());
    assert!(job_args("support:sla").is_err());
}

#[test]
fn drafts_are_read_only_from_the_support_cache() {
    let home = tempfile::tempdir().unwrap();
    let cache = home.path().join(".cache/support");
    fs::create_dir_all(&cache).unwrap();
    let draft = cache.join("c1.md");
    fs::write(&draft, "السلام عليكم").unwrap();
    let outside = home.path().join("secret.txt");
    fs::write(&outside, "x").unwrap();

    assert!(draft_in(draft.to_str().unwrap(), home.path()).is_ok());
    assert!(draft_in(outside.to_str().unwrap(), home.path()).is_err());
    let dotted = format!("{}/../../secret.txt", cache.display());
    assert!(draft_in(&dotted, home.path()).is_err(), "a .. escape resolves outside");
    assert!(draft_in(cache.to_str().unwrap(), home.path()).is_err(), "a folder is not a draft");
    assert!(draft_in("/nope/missing.md", home.path()).is_err());
    #[cfg(unix)]
    {
        let link = cache.join("link.md");
        std::os::unix::fs::symlink(&outside, &link).unwrap();
        assert!(draft_in(link.to_str().unwrap(), home.path()).is_err(), "a symlink out is refused");
    }
    let big = cache.join("big.md");
    fs::write(&big, vec![b'a'; 70_000]).unwrap();
    assert!(draft_in(big.to_str().unwrap(), home.path()).is_err());
    // No cache folder at all.
    assert!(draft_in(draft.to_str().unwrap(), tempfile::tempdir().unwrap().path()).is_err());
}

#[test]
fn only_databayt_github_links_open() {
    assert!(valid_issue_url("https://github.com/databayt/hogwarts/issues/512"));
    assert!(!valid_issue_url("https://evil.test/databayt/"));
    assert!(!valid_issue_url("https://github.com/other/repo/issues/1"));
    assert!(!valid_issue_url("file:///etc/passwd"));
    assert!(!valid_issue_url("https://github.com/databayt/x y"));
    assert!(!valid_issue_url("https://github.com/databayt/x\nopen -a Calculator"));
}

#[test]
fn the_script_must_live_in_kun_scripts_support() {
    let kun = tempfile::tempdir().unwrap();
    let home = tempfile::tempdir().unwrap();
    let dir = kun.path().join("scripts/support");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("loop.mjs"), "").unwrap();
    assert!(script(kun.path(), home.path(), "loop.mjs").is_ok());
    assert!(script(kun.path(), home.path(), "kb.mjs").is_err(), "not installed");
    assert!(script(kun.path(), home.path(), "../../x.mjs").is_err());
}

const SCORECARD: &str = include_str!("fixtures/scorecard.json");

#[test]
fn closed_by_and_quality_read_only_known_values() {
    let list = parse_cases(
        r#"{"cases":[{"id":"a","closedBy":"ali+agent","quality":"up"},{"id":"b","closedBy":"nobody","quality":"meh"},{"id":"c"}]}"#,
    );
    assert_eq!((list.cases[0].closed_by.as_deref(), list.cases[0].quality.as_deref()), (Some("ali+agent"), Some("up")));
    assert_eq!((list.cases[1].closed_by.clone(), list.cases[1].quality.clone()), (None, None));
    assert_eq!(list.cases[2].closed_by, None);
}

#[test]
fn close_is_validated_and_a_note_rides_after_its_flag() {
    assert_eq!(close_args("alabidae-1", "ali", None).unwrap(), ["close", "alabidae-1", "ali"]);
    assert_eq!(close_args("alabidae-1", "ali+agent", Some("  done  ")).unwrap(), ["close", "alabidae-1", "ali+agent", "--note", "done"]);
    assert_eq!(close_args("a", "abdout", Some("   ")).unwrap().len(), 3, "a blank note is no note");
    assert!(close_args("alabidae-1", "agent", None).is_err());
    assert!(close_args("alabidae-1", "ali; rm", None).is_err());
    assert!(close_args("--help", "ali", None).is_err());
    assert!(close_args("a b", "ali", None).is_err());
    assert!(close_args("a", "ali", Some(&"x".repeat(501))).is_err());
    assert!(close_args("a", "ali", Some("bell\u{7}")).is_err());
    assert!(close_args("a", "ali", Some("سطر\nثانٍ")).is_ok());
}

#[test]
fn mark_is_up_or_down() {
    assert_eq!(mark_args("c1", "up").unwrap(), ["mark", "c1", "up"]);
    assert_eq!(mark_args("c1", "down").unwrap(), ["mark", "c1", "down"]);
    assert!(mark_args("c1", "sideways").is_err());
    assert!(mark_args("-c1", "up").is_err());
    assert_eq!(pull_args(), ["pull"]);
    assert_eq!(scorecard_args(), ["scorecard"]);
}

#[test]
fn a_knowledge_input_is_checked_and_shaped() {
    let kw = vec!["login".to_owned(), " دخول ".to_owned(), String::new()];
    let v = kb_input(" Teacher cannot sign in ", &kw, "افتح الإعدادات", "Open settings", "login-locked").unwrap();
    assert_eq!(v["symptom"], "Teacher cannot sign in");
    assert_eq!(v["keywords"], serde_json::json!(["login", "دخول"]));
    assert_eq!((v["answerAr"].as_str(), v["guideSlug"].as_str()), (Some("افتح الإعدادات"), Some("login-locked")));
    let derived = kb_input("Teacher cannot sign in on the app", &[], "a", "b", "g").unwrap();
    assert_eq!(derived["keywords"], serde_json::json!(["teacher", "cannot", "sign"]), "no keywords typed: the symptom's own words");
    let ok = |s: &str, k: &[String], ar: &str, en: &str, g: &str| kb_input(s, k, ar, en, g).is_ok();
    assert!(!ok("", &kw, "a", "b", "g"));
    assert!(!ok(&"s".repeat(201), &kw, "a", "b", "g"));
    assert!(!ok("s", &kw, "", "b", "g"));
    assert!(!ok("s", &kw, "a", &"e".repeat(501), "g"));
    assert!(!ok("s", &[], "a", "b", "g"), "no keywords");
    assert!(!ok("s", &vec!["k".to_owned(); 9], "a", "b", "g"));
    assert!(!ok("s", &kw, "a", "b", "../x"));
    assert!(!ok("s", &kw, "a", "b", "free text"));
}

#[test]
fn the_kb_file_lives_in_the_support_cache_and_kbdraft_checks_it() {
    let home = tempfile::tempdir().unwrap();
    let path = kb_input_path(home.path(), "alabidae-1").unwrap();
    assert!(path.ends_with(".cache/support/kb-input/alabidae-1.json"));
    assert!(kb_input_path(home.path(), "../x").is_err());
    fs::write(&path, "{}").unwrap();
    let args = kbdraft_args("alabidae-1", &path, home.path()).unwrap();
    assert_eq!((args[0].as_str(), args[1].as_str(), args[2].as_str()), ("kbdraft", "alabidae-1", "--file"));
    assert!(args[3].ends_with("alabidae-1.json"));
    let outside = home.path().join("x.json");
    fs::write(&outside, "{}").unwrap();
    assert!(kbdraft_args("alabidae-1", &outside, home.path()).is_err());
    assert!(kbdraft_args("-x", &path, home.path()).is_err());
    assert!(kbdraft_args("alabidae-1", Path::new("/etc/hosts"), home.path()).is_err());
}

#[test]
fn guides_come_from_the_index_rows_with_a_plain_slug() {
    let g = parse_guides(r#"[{"slug":"get-started","title":{"ar":"البدء","en":"Getting started"}},{"slug":"bad slug"},{"title":{}},{"slug":"x"}]"#);
    assert_eq!(g.len(), 2);
    assert_eq!((g[0].slug.as_str(), g[0].title_en.as_str(), g[0].title_ar.as_str()), ("get-started", "Getting started", "البدء"));
    assert_eq!(g[1].title_en, "");
    for bad in ["", "nope", "{}", "null"] {
        assert!(parse_guides(bad).is_empty(), "{bad}");
    }
}

#[test]
fn the_scorecard_parses_tolerantly() {
    let s = parse_scorecard(SCORECARD);
    assert_eq!(s.updated.as_deref(), Some("2026-11-29T18:30:00Z"));
    assert_eq!((s.baseline.median_first_reply_min, s.baseline.p90_first_reply_min), (Some(49.0), Some(310.0)));
    assert_eq!(s.weeks.len(), 2, "a week without a date is dropped");
    let w = &s.weeks[1]; // newest week first: the 11-30 row is first, the 11-23 row second
    assert_eq!((w.cases, w.closed_ali, w.closed_ali_agent, w.escalated, w.open), (10, 4, 3, 2, 1));
    assert_eq!((w.median_first_reply_min, w.p90_first_reply_min, w.median_close_min), (Some(12.5), Some(40.0), Some(95.0)));
    assert_eq!((w.quality_up, w.quality_down, w.privacy_blocks), (5, 1, 0));
    assert_eq!((s.weeks[0].cases, s.weeks[0].median_first_reply_min), (0, None), "a wrong type is zero or none");
    let g = s.gate.unwrap();
    assert_eq!((g.closed_share, g.quality_share, g.privacy_incidents, g.pass), (Some(0.7), Some(0.83), 0, false));
    assert_eq!(g.reasons, ["quality 83% is under 90%"], "a non-text reason is skipped");
}

#[test]
fn a_missing_or_broken_scorecard_is_empty() {
    for bad in ["", "nope", "[]", "null", r#"{"weeks":5,"gate":3,"baseline":"x"}"#] {
        let s = parse_scorecard(bad);
        assert!(s.weeks.is_empty() && s.gate.is_none() && s.baseline == Baseline::default(), "{bad}");
    }
    let dir = tempfile::tempdir().unwrap();
    assert_eq!(read_scorecard(dir.path()), Scorecard::default());
    fs::create_dir_all(dir.path().join("state/support")).unwrap();
    fs::write(dir.path().join("state/support/scorecard.json"), SCORECARD).unwrap();
    assert_eq!(read_scorecard(dir.path()).weeks.len(), 2);
}

#[test]
fn the_result_line_is_the_last_json_object() {
    assert_eq!(last_json_line("noise\n{\"ok\":true,\"posted\":false}\n").as_deref(), Some("{\"ok\":true,\"posted\":false}"));
    assert_eq!(last_json_line("{\"a\":1}\ntrailing text").as_deref(), Some("{\"a\":1}"));
    assert_eq!(last_json_line("{not json}\n[1]\nplain"), None);
    assert_eq!(last_json_line(""), None);
}

#[test]
fn whatsapp_rows_become_chats_and_junk_is_skipped() {
    let out = "6\u{1f}مدرسة الابداع\u{1f}1\n118\u{1f}د. سمية\u{1f}0\nx\u{1f}bad\u{1f}1\n7\u{1f}\u{1f}1\n";
    let chats = parse_wa_chats(out);
    assert_eq!(
        chats,
        vec![
            WaChat { id: 6, name: "مدرسة الابداع".into(), group: true },
            WaChat { id: 118, name: "د. سمية".into(), group: false },
        ]
    );
}

#[test]
fn door_and_sender_are_optional_and_round_trip() {
    let list = parse_cases(CASES);
    let old = &list.cases[1];
    assert_eq!((old.door.clone(), old.sender_role.clone(), old.inbox_id.clone()), (None, None, None), "an old row has no door");
    let a = &list.cases[0];
    assert_eq!((a.door.as_deref(), a.sender_role.as_deref(), a.inbox_id.as_deref()), (Some("whatsapp"), Some("teacher"), Some("alabidae-wa-1")));
    let json = serde_json::to_value(a).unwrap();
    assert_eq!(json["door"], "whatsapp");
    assert_eq!(json["senderRole"], "teacher");
    assert_eq!(json["inboxId"], "alabidae-wa-1");
    let back = parse_cases(&serde_json::json!({ "cases": [json] }).to_string());
    assert_eq!(back.cases[0], *a, "what we serialise parses back to the same case");
    let row = serde_json::to_value(old).unwrap();
    assert!(row["door"].is_null() && row["senderRole"].is_null());
}

#[test]
fn media_and_reading_fields_are_optional_and_round_trip() {
    let old = &parse_cases(CASES).cases[1];
    assert_eq!((old.media, old.read_at.clone(), old.read_blocked), (None, None, false), "an old row has no media");
    let row = r#"{"cases":[{"id":"a-1","school":"alabidae","media":{"image":1,"audio":"x","file":2},"readAt":"2026-12-05T10:00:00Z","readBlocked":true},
        {"id":"a-2","media":7}]}"#;
    let list = parse_cases(row);
    let a = &list.cases[0];
    assert_eq!(a.media, Some(Media { image: 1, video: 0, audio: 0, file: 2 }), "a missing or wrong-typed count is zero");
    assert_eq!(a.read_at.as_deref(), Some("2026-12-05T10:00:00Z"));
    assert!(a.read_blocked);
    assert_eq!(list.cases[1].media, None, "a non-object is no media");
    let json = serde_json::to_value(a).unwrap();
    assert_eq!(json["readAt"], "2026-12-05T10:00:00Z");
    assert_eq!(json["readBlocked"], true);
    assert_eq!(json["media"]["file"], 2);
    assert_eq!(parse_cases(&serde_json::json!({ "cases": [json] }).to_string()).cases[0], *a);
}

#[test]
fn a_reading_is_read_from_its_case_and_nothing_escapes() {
    let home = tempfile::tempdir().unwrap();
    let claude = home.path().join(".claude");
    fs::create_dir_all(claude.join("state/support")).unwrap();
    let cases = r#"{"cases":[{"id":"a-1","school":"alabidae"},{"id":"a-2","school":"../evil"},{"id":"a-3","school":"alabidae"}]}"#;
    fs::write(claude.join("state/support/cases.json"), cases).unwrap();
    let dir = home.path().join(".cache/support/alabidae/readings");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("a-1.md"), "## Voice\nhello").unwrap();
    assert_eq!(reading_in("a-1", &claude, home.path()).unwrap().as_deref(), Some("## Voice\nhello"));
    assert_eq!(reading_in("a-3", &claude, home.path()).unwrap(), None, "no reading yet");
    assert_eq!(reading_in("nope", &claude, home.path()).unwrap(), None, "unknown case");
    for bad in ["../a-1", "a/b", "a\\b", "..", "", "a-1/../../x"] {
        assert!(reading_in(bad, &claude, home.path()).is_err(), "{bad}");
    }
    assert!(reading_in("a-2", &claude, home.path()).is_err(), "a school with a separator is refused");
    #[cfg(unix)]
    {
        let secret = home.path().join("secret.md");
        fs::write(&secret, "secret").unwrap();
        std::os::unix::fs::symlink(&secret, dir.join("a-3.md")).unwrap();
        assert!(reading_in("a-3", &claude, home.path()).is_err(), "a symlink out is refused");
    }
}

#[test]
fn verdict_formula_and_plan_fields_are_optional_and_round_trip() {
    let old = &parse_cases(CASES).cases[1];
    assert_eq!((old.kind.clone(), old.formula_blocked, old.plan_id.clone()), (None, false, None), "an old row has no verdict");
    let row = r#"{"cases":[{"id":"a-1","kind":"both","formulaBlocked":true,"planId":"p-9"},{"id":"a-2","kind":"wizard","planId":null},{"id":"a-3","kind":"guide"}]}"#;
    let list = parse_cases(row);
    let a = &list.cases[0];
    assert_eq!((a.kind.as_deref(), a.formula_blocked, a.plan_id.as_deref()), (Some("both"), true, Some("p-9")));
    assert_eq!((list.cases[1].kind.clone(), list.cases[1].plan_id.clone()), (None, None), "an unknown kind or a null plan id is missing");
    assert_eq!(list.cases[2].kind.as_deref(), Some("guide"));
    let json = serde_json::to_value(a).unwrap();
    assert_eq!((json["kind"].as_str(), json["formulaBlocked"].as_bool(), json["planId"].as_str()), (Some("both"), Some(true), Some("p-9")));
    assert_eq!(parse_cases(&serde_json::json!({ "cases": [json] }).to_string()).cases[0], *a);
}

#[test]
fn a_formula_is_read_from_its_case_and_nothing_escapes() {
    let home = tempfile::tempdir().unwrap();
    let claude = home.path().join(".claude");
    fs::create_dir_all(claude.join("state/support")).unwrap();
    let cases = r#"{"cases":[{"id":"a-1","school":"alabidae"},{"id":"a-2","school":"../evil"},{"id":"a-3","school":"alabidae"}]}"#;
    fs::write(claude.join("state/support/cases.json"), cases).unwrap();
    let dir = home.path().join(".cache/support/alabidae/prompts");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("a-1.md"), "## Task\nfix it").unwrap();
    assert_eq!(formula_in("a-1", &claude, home.path()).unwrap().as_deref(), Some("## Task\nfix it"));
    assert_eq!(formula_in("a-3", &claude, home.path()).unwrap(), None, "no formula yet");
    assert_eq!(formula_in("nope", &claude, home.path()).unwrap(), None, "unknown case");
    for bad in ["../a-1", "a/b", "a\\b", "..", "", "a-1/../../x"] {
        assert!(formula_in(bad, &claude, home.path()).is_err(), "{bad}");
    }
    assert!(formula_in("a-2", &claude, home.path()).is_err(), "a school with a separator is refused");
    #[cfg(unix)]
    {
        let secret = home.path().join("secret.md");
        fs::write(&secret, "secret").unwrap();
        std::os::unix::fs::symlink(&secret, dir.join("a-3.md")).unwrap();
        assert!(formula_in("a-3", &claude, home.path()).is_err(), "a symlink out is refused");
    }
}
