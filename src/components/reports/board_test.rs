//! Tests of the service intake, the lock, the pause, the work files, the board and the detail. Every fixture is made up.

use serde_json::json;

use super::{
    act::{self, Said, Source, Step},
    board::{Inputs, build, stage_of},
    config::{Config, created_ok, from_value, parse_instant},
    detail::{detail_of, device_of, meta_of},
    github::{Info, labels_args, parse_infos},
    lock, overturn,
    log::{counting, current, settled_for},
    state,
    tick_service::{eligible, facts_of_remote, text_of},
    types::{Answer, Issue, Line, Verdict},
    wire::{Decision, Remote, decision_body, evidence_type, kind_of_name, parse_queue, priority_rank, sort_waiting, valid_base, valid_ref},
    work::{self, Work},
};

const QUEUE: &str = r#"{"now":1796990000,"reports":[
 {"ref":"rpaaaaaaaaaa","app":"nmbd","repo":"databayt/nmbd","issue":31,"url":"https://github.com/databayt/nmbd/issues/31","tenant":null,"title":"Header","kind":"bug","topic":null,"proof":"none","impact":null,"points":55,"priority":"P2","reporters":1,"status":"open","role":"student","team":false,"anonymous":false,"gibberish":false,"description":"Remove the site name","page":"https://x.nmbdsd.org/ar/library?x=1","route":"/ar","evidence":2,"verdict":null,"decidedBy":null,"decidedAt":null,"decision":null,"createdAt":"2026-12-10T10:00:00.000Z","updatedAt":1796980000},
 {"ref":"rpbbbbbbbbbb","app":"nmbd","repo":"databayt/nmbd","issue":null,"title":"Late","kind":"support","priority":"P0","status":"pending","createdAt":"2026-12-11T10:00:00.000Z","updatedAt":1796985000},
 {"ref":"not-a-ref","title":"junk"}]}"#;

fn remote(n: u32, kind: &str) -> Remote {
    Remote { ref_id: "rpaaaaaaaaaa".into(), repo: "databayt/nmbd".into(), issue: Some(n), kind: kind.into(), status: "open".into(), priority: "P2".into(), created_at: Some("2026-12-10T10:00:00Z".into()), ..Remote::default() }
}

fn cfg() -> Config {
    Config { enabled: true, service_repos: vec!["nmbd".into()], lead: "abdout".into(), since: Some("2026-12-01T00:00:00Z".into()), ..Config::default() }
}

fn info(open: bool, labels: &[&str]) -> Info {
    Info { open, labels: labels.iter().map(|l| (*l).to_owned()).collect() }
}

fn line(repo: &str, number: u32, verdict: Verdict, acted: bool) -> Line {
    Line {
        number,
        repo: repo.into(),
        two_b: None,
        haiku: Some(Answer { class: "bug".into(), confidence: 8 }),
        verdict,
        why: "bug".into(),
        reason_en: "en".into(),
        reason_ar: "ar".into(),
        acted,
        failed: false,
        at: 1,
        report_ref: None,
        priority: None,
    }
}

// ---- the wire ------------------------------------------------------------------------------------------

#[test]
fn the_queue_is_read_and_a_bad_ref_dropped() {
    let q = parse_queue(QUEUE).unwrap();
    assert_eq!(q.len(), 2);
    assert_eq!((q[0].repo_name(), q[0].issue, q[0].updated(), q[0].evidence), ("nmbd", Some(31), 1_796_980_000, 2));
    assert!(q[0].waiting() && q[1].waiting());
    assert_eq!(q[1].issue, None);
    assert!(parse_queue("nope").is_err());
}

#[test]
fn the_waiting_queue_goes_by_priority_then_age() {
    let mut q = parse_queue(QUEUE).unwrap();
    sort_waiting(&mut q);
    assert_eq!(q[0].priority, "P0");
    assert!(priority_rank("P0") < priority_rank("P3") && priority_rank("?") > priority_rank("P3"));
    let mut same = vec![Remote { created_at: Some("2026-12-02".into()), ref_id: "rpbbbbbbbbbb".into(), ..remote(2, "bug") }, Remote { created_at: Some("2026-12-01".into()), ..remote(1, "bug") }];
    sort_waiting(&mut same);
    assert_eq!(same[0].issue, Some(1));
}

#[test]
fn refs_and_addresses_are_checked_before_a_url_is_built() {
    assert!(valid_ref("rpvawp7wvwz5"));
    for bad in ["", "rp", "rpvawp7wvwz", "xxvawp7wvwz5", "rpVAWP7WVWZ5", "rp../../etc/x", "rpvawp7wvw/5"] {
        assert!(!valid_ref(bad), "{bad}");
    }
    assert!(valid_base("https://report.databayt.org") && valid_base("http://localhost:8787") && valid_base("http://127.0.0.1:3000"));
    for bad in ["http://report.databayt.org", "ftp://x.org", "https://", "https://a@evil.org", "report.databayt.org", "http://localhost.evil.org"] {
        assert!(!valid_base(bad), "{bad}");
    }
}

#[test]
fn a_decision_is_cut_to_what_the_service_accepts() {
    let d = Decision { verdict: "take", by: "auto", kind: Some("bug"), confidence: Some(14), reason_en: &"x".repeat(900), reason_ar: " ", };
    let b = decision_body(&d).unwrap();
    assert_eq!(b["confidence"], 10);
    assert_eq!(b["reasonEn"].as_str().unwrap().chars().count(), 500);
    assert!(b.get("reasonAr").is_none() && b["kind"] == "bug" && b["by"] == "auto");
    assert!(decision_body(&Decision { kind: Some("weird"), ..d }).unwrap().get("kind").is_none(), "a kind the service does not know is not sent");
    assert!(decision_body(&Decision { verdict: "delete", ..d }).is_err());
    assert!(decision_body(&Decision { by: "a b", ..d }).is_err());
}

#[test]
fn only_images_audio_and_video_are_opened() {
    assert_eq!(evidence_type("image/png"), Some(("png", "image")));
    assert_eq!(evidence_type("Audio/Webm; codecs=opus"), Some(("weba", "audio")));
    for no in ["image/svg+xml", "text/html", "application/pdf", ""] {
        assert_eq!(evidence_type(no), None, "{no}");
    }
    assert_eq!((kind_of_name("a.JPG"), kind_of_name("v.mp4"), kind_of_name("x")), ("image", "video", "file"));
}

// ---- who is judged -------------------------------------------------------------------------------------

#[test]
fn a_person_accepted_report_is_never_judged() {
    let c = cfg();
    let r = remote(31, "bug");
    assert!(eligible(&r, Some(&info(true, &["report"])), &[], &c));
    for labels in [["accepted"], ["auto-taken"], ["auto-rejected"], ["judged"], ["support"]] {
        assert!(!eligible(&r, Some(&info(true, &labels)), &[], &c), "{labels:?}");
    }
    for n in [31, 32, 33] {
        assert!(!eligible(&remote(n, "bug"), Some(&info(true, &["report", "accepted"])), &[], &c), "nmbd#{n}");
    }
}

#[test]
fn a_lookup_that_failed_or_a_closed_issue_is_never_judged() {
    let c = cfg();
    assert!(!eligible(&remote(31, "bug"), None, &[], &c), "fail closed");
    assert!(!eligible(&remote(31, "bug"), Some(&info(false, &["report"])), &[], &c));
    assert!(!eligible(&Remote { issue: None, ..remote(31, "bug") }, Some(&info(true, &[])), &[], &c));
    assert!(!eligible(&Remote { repo: "databayt/other".into(), ..remote(31, "bug") }, Some(&info(true, &[])), &[], &c), "not a service repo");
    assert!(!eligible(&Remote { verdict: Some("hold".into()), ..remote(31, "bug") }, Some(&info(true, &[])), &[], &c), "decided in the service");
    assert!(!eligible(&Remote { status: "closed-not-planned".into(), ..remote(31, "bug") }, Some(&info(true, &[])), &[], &c));
}

#[test]
fn the_support_label_of_a_support_case_is_not_a_verdict() {
    let c = cfg();
    assert!(eligible(&remote(40, "support"), Some(&info(true, &["support", "dept:support", "stage:triage"])), &[], &c));
    assert!(!eligible(&remote(40, "support"), Some(&info(true, &["support", "judged"])), &[], &c));
}

#[test]
fn a_report_in_the_log_by_ref_is_not_judged_again_and_an_undo_lets_it_be() {
    let c = Config { auto_take: true, ..cfg() };
    let mut l = line("nmbd", 31, Verdict::Take, true);
    l.report_ref = Some("rpaaaaaaaaaa".into());
    let r = remote(31, "bug");
    assert!(!eligible(&r, Some(&info(true, &[])), std::slice::from_ref(&l), &c));
    let mut undo = line("nmbd", 31, Verdict::Hold, false);
    undo.why = Line::UNDO.into();
    undo.report_ref = Some("rpaaaaaaaaaa".into());
    let both = vec![l, undo];
    assert!(eligible(&r, Some(&info(true, &[])), &both, &c));
    assert!(counting(&both, "nmbd", 31, Some("rpaaaaaaaaaa")).is_empty());
    assert!(current(&both, "nmbd", 31, Some("rpaaaaaaaaaa")).is_none());
}

#[test]
fn the_models_read_the_words_the_path_and_the_role_and_the_rules_read_the_service_fields() {
    let q = parse_queue(QUEUE).unwrap();
    let t = text_of(&q[0]);
    assert!(t.contains("Remove the site name") && t.contains("Page: /ar/library") && t.contains("Role: student") && !t.contains("https://") && !t.contains("x=1"));
    let f = facts_of_remote(&q[0]);
    assert_eq!((f.team, f.anonymous, f.gibberish, f.role.as_deref(), f.host.as_deref()), (false, false, false, Some("STUDENT"), Some("x.nmbdsd.org")));
}

#[test]
fn issue_lists_are_read_by_number() {
    let m = parse_infos(r#"[{"number":31,"state":"OPEN","labels":[{"name":"report"}]},{"number":9,"state":"CLOSED","labels":[]}]"#).unwrap();
    assert_eq!(m[&31], info(true, &["report"]));
    assert!(!m[&9].open);
    assert!(parse_infos(r#"{"number":5,"state":"OPEN","labels":[]}"#).unwrap()[&5].open, "gh issue view answers one object");
    assert!(labels_args("nmbd").contains(&"all".to_owned()));
}

// ---- the plans -----------------------------------------------------------------------------------------

fn said() -> Said {
    Said { two_b: None, haiku: Some(super::types::Label { answer: Answer { class: "support".into(), confidence: 8 }, reason_en: "Cannot sign in as Sara.".into(), reason_ar: "لا تستطيع الدخول".into() }) }
}

fn all_text(steps: &[Step]) -> String {
    steps.iter().map(|s| format!("{s:?}")).collect::<Vec<_>>().join("\n")
}

#[test]
fn a_support_verdict_never_shows_the_models_words() {
    let p = act::plan(Verdict::Support, &cfg(), "nmbd", 40, &said());
    let t = all_text(&p);
    assert!(t.contains("Sent to support") && !t.contains("Sara") && !t.contains("لا تستطيع"));
    let quiet = act::plan_with(Verdict::Hold, &cfg(), "nmbd", 40, &said(), Source { quiet: true, from_support: true });
    assert!(!all_text(&quiet).contains("Sara"));
    let loud = act::plan_with(Verdict::Hold, &cfg(), "nmbd", 40, &said(), Source::default());
    assert!(all_text(&loud).contains("Sara"), "a bug report keeps its reason");
}

#[test]
fn a_support_case_that_is_taken_becomes_a_bug_report() {
    let p = act::plan_with(Verdict::Take, &cfg(), "nmbd", 40, &said(), Source { quiet: true, from_support: true });
    let first = format!("{:?}", p[0]);
    assert!(first.contains("report") && first.contains("type:bug"));
    assert!(p.iter().any(|s| matches!(s, Step::Soft(a) if a.contains(&"support,stage:triage,lane:human,type:ops".to_owned()))), "the desk's labels go, best effort");
    assert_eq!(p.last(), Some(&Step::Fix));
    let plain = act::plan_with(Verdict::Take, &cfg(), "nmbd", 40, &said(), Source::default());
    assert!(!all_text(&plain).contains("lane:human"));
}

#[test]
fn an_undo_takes_the_judges_labels_off_and_reopens_a_closed_issue() {
    let p = act::plan_undo("nmbd", 31, true, false);
    assert!(matches!(&p[0], Step::Gh(a) if a[..2] == ["issue", "reopen"]), "reopen is not best effort");
    assert!(matches!(&p[1], Step::Soft(a) if a.contains(&"needs-human,judged,accepted,auto-taken,auto-rejected,support".to_owned())));
    let desk = act::plan_undo("nmbd", 31, false, true);
    assert_eq!(desk.len(), 1);
    assert!(!all_text(&desk).contains(",support"), "the desk's own label stays on a support case");
}

// ---- the config, the lock, the pause -------------------------------------------------------------------

#[test]
fn the_config_reads_the_loops_keys_and_defaults_take_to_seven() {
    let c = from_value(&json!({"enabled": true, "repos": [], "service_repos": ["databayt/nmbd"], "github_repos": ["seek"], "fix_repos": ["nmbd", "../x"], "since": "2026-12-15T00:00:00+02:00", "auto_take": true})).unwrap();
    assert!(c.has_service_repo("nmbd") && c.has_repo("nmbd") && c.has_repo("seek") && !c.has_service_repo("seek") && !c.has_repo("hogwarts"));
    assert!(c.take_min == 7 && c.reject_min == 9 && c.support_min == 7);
    assert_eq!(c.fix_repos, ["nmbd"], "a fix repo that is not a plain name is dropped");
    assert!(!Config::default().enabled && Config::default().service_repos.is_empty());
    assert!(from_value(&json!({"enabled": true, "service_repos": ["a b"]})).is_none());
    assert!(from_value(&json!({"enabled": true})).is_none(), "nothing to watch");
    assert!(from_value(&json!({"enabled": false, "service_repos": ["nmbd"]})).is_none());
    assert!(from_value(&json!({"enabled": true, "service_repos": ["nmbd"], "lead": "-x; rm"})).is_none(), "a lead that is not a login");
    // the old key is ignored: apps up to 0.3.18 read it, this one does not
    assert!(from_value(&json!({"enabled": true, "repos": ["hogwarts"]})).is_none());
    let p = c.paused();
    assert!(!p.live() && p.service_repos == c.service_repos);
}

#[test]
fn an_rfc_3339_instant_is_read_with_zone_and_fraction() {
    assert_eq!(parse_instant("2026-12-15T00:00:00Z"), parse_instant("2026-12-15T02:00:00+02:00"));
    assert_eq!(parse_instant("2026-12-15T00:00:00.123Z"), parse_instant("2026-12-15T00:00:00Z"));
    assert_eq!(parse_instant("2026-12-14T22:00:00-02:00"), parse_instant("2026-12-15T00:00:00Z"));
    assert_eq!(parse_instant("2026-12-15T00:00:01Z").unwrap() - parse_instant("2026-12-15T00:00:00Z").unwrap(), 1);
    for bad in ["", "2026-12-15", "2026-12-15T00:00:00", "tomorrow", "2026-12-15 00:00:00Z", "2026-12-15T00:00:00+0200"] {
        assert!(parse_instant(bad).is_none(), "{bad}");
    }
}

#[test]
fn a_report_is_in_only_from_the_cutoff_on() {
    let since = parse_instant("2026-12-15T00:00:00+02:00");
    assert!(!created_ok(since, "2026-12-14T21:59:59Z"), "one second before");
    assert!(created_ok(since, "2026-12-14T22:00:00Z"), "at the cutoff");
    assert!(created_ok(since, "2026-12-14T22:00:00.000Z"));
    assert!(!created_ok(None, "2026-12-14T22:00:00Z"), "no cutoff, nothing is judged");
    assert!(!created_ok(since, ""), "no time, no judging");
    assert!(!created_ok(since, "yesterday"));
}

#[test]
fn a_pause_turns_the_switches_off_and_settles_shadow_lines() {
    let live = Config { auto_take: true, ..cfg() };
    let l = [line("nmbd", 31, Verdict::Take, false)];
    assert!(!settled_for(&l, "nmbd", 31, None, &live), "the switch is on: judge it for real");
    assert!(settled_for(&l, "nmbd", 31, None, &live.paused()), "paused: shadow, nothing to redo until it resumes");
}

#[test]
fn github_is_searched_every_tick_minutes_not_every_round() {
    assert!(state::github_due(None, 1000, 10));
    assert!(!state::github_due(Some(1000), 1000 + 599, 10));
    assert!(state::github_due(Some(1000), 1000 + 600, 10));
    assert!(state::github_due(Some(5000), 1000, 10), "a clock that went back");
    let dir = tempfile::tempdir().unwrap();
    state::github_stamp(dir.path(), 77);
    assert_eq!(state::github_last(dir.path()), Some(77));
}

#[test]
fn a_lock_is_taken_once_and_stale_ones_are_taken_over() {
    assert!(lock::stale(false, 1000, 1001) && lock::stale(true, 1000, 1000 + lock::STALE_AFTER + 1) && !lock::stale(true, 1000, 1100));
    assert_eq!(lock::parse("123 456\n"), Some((123, 456)));
    assert_eq!(lock::parse("x"), None);
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a/tick.lock");
    let now = state::now();
    let g = lock::acquire(&path, now).expect("the first takes it");
    assert!(lock::acquire(&path, now).is_none(), "this process is alive, so the lock holds");
    drop(g);
    assert!(!path.exists(), "the guard removes the file");
    std::fs::write(&path, format!("999999999 {now}\n")).unwrap();
    assert!(lock::acquire(&path, now).is_some(), "a dead pid's lock is stale");
    let path2 = dir.path().join("old.lock");
    std::fs::write(&path2, format!("{} {}\n", std::process::id(), now - lock::STALE_AFTER - 5)).unwrap();
    assert!(lock::acquire(&path2, now).is_some(), "older than ten minutes");
}

// ---- the work files and the board ----------------------------------------------------------------------

fn work_json(stage: &str) -> String {
    format!(r#"{{"repo":"nmbd","number":31,"ref":"rpaaaaaaaaaa","title":"t","stage":"{stage}","why":"a one-line why","commit":"abc123","files":["a.ts"],"test":"a.test.ts","diff":"x.diff","startedAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T11:00:00Z","extra":1}}"#)
}

#[test]
fn work_files_are_read_and_broken_ones_skipped() {
    let state = tempfile::tempdir().unwrap();
    let wd = work::dir_in(state.path());
    std::fs::create_dir_all(&wd).unwrap();
    std::fs::write(wd.join("nmbd-31.json"), work_json("fixing")).unwrap();
    std::fs::write(wd.join("nmbd-32.json"), "{broken").unwrap();
    std::fs::write(wd.join("nmbd-33.json"), work_json("flying")).unwrap();
    std::fs::write(wd.join("notes.txt"), work_json("fixing")).unwrap();
    let all = work::read_all(state.path());
    assert_eq!(all.len(), 1);
    assert_eq!((all[0].number, all[0].stage.as_str(), all[0].commit.as_deref()), (31, "fixing", Some("abc123")));
    assert!(work::parse(&work_json("failed")).unwrap().needs_person() && work::parse(&work_json("tonight")).unwrap().locked());
    assert_eq!(work::parse(&work_json("failed")).unwrap().row_stage(), "held");
}

#[test]
fn a_diff_is_read_only_from_inside_the_state_folder_and_cut_at_200_kb() {
    let state = tempfile::tempdir().unwrap();
    let outside = tempfile::tempdir().unwrap();
    std::fs::write(state.path().join("ok.diff"), "+a\n").unwrap();
    std::fs::write(outside.path().join("secret"), "x").unwrap();
    std::fs::write(state.path().join("big.diff"), "x".repeat(300 * 1024)).unwrap();
    let p = |n: &str| state.path().join(n).to_string_lossy().into_owned();
    assert_eq!(work::read_diff(state.path(), &p("ok.diff")).as_deref(), Some("+a\n"));
    assert_eq!(work::read_diff(state.path(), &p("big.diff")).unwrap().len(), 200 * 1024);
    assert!(work::read_diff(state.path(), &outside.path().join("secret").to_string_lossy()).is_none());
    assert!(work::read_diff(state.path(), &format!("{}/../{}/secret", state.path().display(), outside.path().file_name().unwrap().to_string_lossy())).is_none(), "`..` is resolved first");
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(outside.path().join("secret"), state.path().join("link.diff")).unwrap();
        assert!(work::read_diff(state.path(), &p("link.diff")).is_none(), "a link out is resolved first");
    }
}

#[test]
fn the_stage_follows_the_order_work_reject_support_hold_take_accepted_new() {
    let w = |s: &str| work::parse(&work_json(s));
    assert_eq!(stage_of(w("fixing").as_ref(), Some("reject"), false, "open"), "fixing", "the work file wins");
    assert_eq!(stage_of(w("failed").as_ref(), None, true, "open"), "held");
    assert_eq!(stage_of(None, Some("reject"), true, "open"), "rejected");
    assert_eq!(stage_of(None, Some("support"), false, "open"), "support");
    assert_eq!(stage_of(None, Some("hold"), true, "open"), "held");
    assert_eq!(stage_of(None, Some("take"), false, "open"), "investigating");
    assert_eq!(stage_of(None, None, true, "open"), "investigating", "accepted without a work file");
    assert_eq!(stage_of(None, None, false, "open"), "new");
    assert_eq!(stage_of(None, None, false, "resolved"), "shipped");
    assert_eq!(stage_of(None, None, false, "closed-not-planned"), "rejected");
}

fn github_issue(n: u32, labels: &[&str]) -> Issue {
    Issue { repo: "hogwarts".into(), number: n, title: format!("issue {n}"), body: "words\n---\n**Page**: `https://a.balqalam.com/ar/x?y=1`\n**Reporter**: TEACHER (id:abc)".into(), labels: labels.iter().map(|l| (*l).to_owned()).collect(), url: format!("https://github.com/databayt/hogwarts/issues/{n}"), updated_at: "2026-12-11T10:00:00Z".into(), created_at: format!("2026-12-0{n}T10:00:00Z") }
}

#[test]
fn the_board_groups_by_stage_then_priority_then_age() {
    let mut first = remote(31, "bug");
    first.ref_id = "rpaaaaaaaaaa".into();
    first.priority = "P2".into();
    first.created_at = Some("2026-12-02T00:00:00Z".into());
    let mut second = remote(32, "bug");
    second.ref_id = "rpbbbbbbbbbb".into();
    second.priority = "P0".into();
    second.created_at = Some("2026-12-03T00:00:00Z".into());
    let mut third = remote(33, "bug");
    third.ref_id = "rpcccccccccc".into();
    third.verdict = Some("reject".into());
    third.decided_by = Some("abdout".into());
    third.decision = Some(json!({"reasonEn": "No bug", "reasonAr": "لا عطل", "confidence": 9}));
    let mut fourth = remote(34, "bug");
    fourth.ref_id = "rpdddddddddd".into();
    fourth.verdict = Some("take".into());
    let mut fifth = remote(35, "bug");
    fifth.ref_id = "rpeeeeeeeeee".into();
    let work = [Work { repo: "nmbd".into(), number: 35, stage: "tonight".into(), why: "in the batch".into(), commit: Some("c0ffee".into()), ..Work::default() }];
    let issues = [github_issue(1, &["report", "accepted"]), github_issue(2, &["report"]), github_issue(3, &["report", "needs-human", "judged"])];
    let built = build(&Inputs { remote: &[first, second, third, fourth, fifth], issues: &issues, log: &[], work: &work, since: Some(0) });
    let got: Vec<(&str, &str)> = built.iter().map(|x| (x.row.stage.as_str(), x.row.key.as_str())).collect();
    assert_eq!(
        got,
        [("new", "rpbbbbbbbbbb"), ("new", "rpaaaaaaaaaa"), ("new", "hogwarts#2"), ("investigating", "hogwarts#1"), ("investigating", "rpdddddddddd"), ("tonight", "rpeeeeeeeeee"), ("held", "hogwarts#3"), ("rejected", "rpcccccccccc")]
    );
    let rejected = &built[7].row;
    assert_eq!((rejected.why_en.as_str(), rejected.decided_by.as_deref(), rejected.decided), ("No bug", Some("abdout"), true));
    let tonight = &built[5].row;
    assert!(tonight.locked && tonight.commit.as_deref() == Some("c0ffee") && tonight.why_ar == "in the batch");
    assert_eq!((built[2].row.page.as_deref(), built[2].row.role.as_deref()), (Some("/ar/x"), Some("TEACHER")));
}

#[test]
fn a_shadow_verdict_is_a_suggestion_and_a_report_the_service_knows_is_one_row() {
    let r = remote(31, "bug");
    let issues = [Issue { repo: "nmbd".into(), ..github_issue(31, &["report"]) }];
    let l = [line("nmbd", 31, Verdict::Take, false)];
    let built = build(&Inputs { remote: &[r], issues: &issues, log: &l, work: &[], since: Some(0) });
    assert_eq!(built.len(), 1);
    assert_eq!((built[0].row.stage.as_str(), built[0].row.suggestion.as_deref(), built[0].row.decided), ("new", Some("take"), false));
    let held = [line("nmbd", 31, Verdict::Hold, false)];
    assert_eq!(build(&Inputs { remote: &[remote(31, "bug")], issues: &[], log: &held, work: &[], since: Some(0) })[0].row.stage, "held");
}

#[test]
fn a_person_accepted_report_is_investigating_by_its_label() {
    let r = remote(31, "bug");
    let issues = [Issue { repo: "nmbd".into(), ..github_issue(31, &["report", "accepted"]) }];
    let built = build(&Inputs { remote: &[r], issues: &issues, log: &[], work: &[], since: Some(0) });
    assert_eq!(built[0].row.stage, "investigating");
}

// ---- the detail ----------------------------------------------------------------------------------------

#[test]
fn the_metadata_is_ready_label_value_pairs() {
    let input = json!({
        "description": "It breaks", "userAgent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
        "viewport": "390x844", "appVersion": "2.1",
        "consoleErrors": ["TypeError: x is undefined", ""],
        "context": {"surface": "pwa", "build": "a3d2e0d8b1234567", "online": false, "sincePageLoadSec": 12.4, "lastPages": ["/ar/a", "/ar/b"], "failedRequests": [{"method": "POST", "path": "/api/x", "status": 500}, {"method": "GET", "path": "/y", "status": 0}], "digest": "123"}
    });
    let m: std::collections::HashMap<String, String> = meta_of(&input).into_iter().map(|p| (p.key, p.value)).collect();
    assert_eq!(m["client"], "installed web app · version 2.1 · build a3d2e0d8b123");
    assert_eq!(m["device"], "phone · Safari 18 · iOS · window 390x844");
    assert_eq!(m["state"], "offline · 12 s after the page loaded");
    assert_eq!(m["cameFrom"], "/ar/a → /ar/b");
    assert_eq!(m["failedRequests"], "500 POST /api/x\nno answer GET /y");
    assert_eq!((m["consoleErrors"].as_str(), m["digest"].as_str()), ("TypeError: x is undefined", "123"));
    assert!(meta_of(&json!({})).is_empty());
    assert_eq!(device_of("curl/8"), "desktop");
}

#[test]
fn the_detail_has_the_words_decision_evidence_and_diff() {
    let record = json!({"ref": "rpaaaaaaaaaa", "verdict": "take", "decidedBy": "auto", "decision": {"kind": "bug", "confidence": 8, "reasonEn": "A bug.", "reasonAr": "عطل."}, "files": ["shot.png", "voice.m4a", "x.bin"], "input": {"description": "It breaks"}});
    let w = Work { files: vec!["a.ts".into()], test: Some("a.test.ts".into()), ..Work::default() };
    let d = detail_of(&record, Some(&w), Some("+a".into()));
    assert_eq!((d.words.as_str(), d.diff.as_deref(), d.files.len(), d.test.as_deref()), ("It breaks", Some("+a"), 1, Some("a.test.ts")));
    let dec = d.decision.unwrap();
    assert_eq!((dec.verdict.as_str(), dec.by.as_deref(), dec.confidence, dec.reason_ar.as_str()), ("take", Some("auto"), Some(8), "عطل."));
    assert_eq!(d.evidence.iter().map(|e| (e.n, e.kind.as_str())).collect::<Vec<_>>(), [(0, "image"), (1, "audio"), (2, "file")]);
    assert!(detail_of(&json!({"ref": "rpaaaaaaaaaa"}), None, None).decision.is_none());
}

// ---- the judge stops itself when people overturn it -----------------------------------------------------

const DAY: u64 = 86_400;
const T0: u64 = 1_800_000_000;

#[test]
fn an_overturn_is_a_person_going_against_what_the_judge_acted_on() {
    let acted_reject = line("nmbd", 31, Verdict::Reject, true);
    assert!(overturn::is_overturn(Some(&acted_reject), Verdict::Take));
    assert!(!overturn::is_overturn(Some(&acted_reject), Verdict::Reject), "the same way agrees");
    assert!(!overturn::is_overturn(Some(&line("nmbd", 31, Verdict::Reject, false)), Verdict::Take), "a shadow verdict changed nothing");
    let mut failed = line("nmbd", 31, Verdict::Take, true);
    failed.failed = true;
    assert!(!overturn::is_overturn(Some(&failed), Verdict::Reject), "a failed act changed nothing");
    assert!(!overturn::is_overturn(Some(&line("nmbd", 31, Verdict::Hold, true)), Verdict::Take), "a hold only asks for a decision");
    let mut person = line("nmbd", 31, Verdict::Take, true);
    person.why = "human".into();
    assert!(!overturn::is_overturn(Some(&person), Verdict::Reject), "a person's own call is not the judge's");
    assert!(!overturn::is_overturn(None, Verdict::Take));
}

#[test]
fn overturns_count_once_per_report_inside_seven_days_and_since_the_last_resume_or_pause() {
    let note = |n: u32, r: &str, at: u64| overturn::overturn_line("nmbd", n, Some(r), at);
    let one = [note(31, "rpaaaaaaaaaa", T0)];
    assert_eq!(overturn::count(&one, T0 + 1), 1);
    let same = [note(31, "rpaaaaaaaaaa", T0), note(31, "rpaaaaaaaaaa", T0 + 1000)];
    assert_eq!(overturn::count(&same, T0 + 2000), 1, "the same report twice is one");
    let two = [note(31, "rpaaaaaaaaaa", T0), note(32, "rpbbbbbbbbbb", T0 + DAY)];
    assert_eq!(overturn::count(&two, T0 + DAY), overturn::LIMIT);
    assert_eq!(overturn::count(&two, T0 + 7 * DAY + 1), 1, "the first is older than seven days");
    let mut resumed = two.to_vec();
    resumed.push(overturn::resume_line(T0 + DAY + 10));
    assert_eq!(overturn::count(&resumed, T0 + DAY + 20), 0, "a resume spends them");
    resumed.push(note(33, "rpcccccccccc", T0 + DAY + 30));
    assert_eq!(overturn::count(&resumed, T0 + DAY + 40), 1, "one more is only the first since the resume");
    let mut paused = two.to_vec();
    paused.push(overturn::pause_line(T0 + DAY + 10));
    assert_eq!(overturn::count(&paused, T0 + DAY + 20), 0, "the pause spends them too: a resume from any computer starts clean");
}

#[test]
fn the_notes_never_settle_or_show_as_a_verdict() {
    let l = vec![overturn::overturn_line("nmbd", 31, Some("rpaaaaaaaaaa"), T0), overturn::resume_line(T0), overturn::pause_line(T0)];
    assert!(counting(&l, "nmbd", 31, Some("rpaaaaaaaaaa")).is_empty());
    assert!(!settled_for(&l, "nmbd", 31, Some("rpaaaaaaaaaa"), &cfg()));
}

#[test]
fn a_row_reads_for_a_person() {
    let mut r = remote(7, "bug");
    r.title = "[bug/other] The names are wrong".into();
    r.tenant = Some("cmqqh33uo0b8t8od17vsms8c1".into());
    let mut reviewed = github_issue(9, &["report", "needs-human", "judged", "status:review"]);
    reviewed.title = "[urgent] keep this".into();
    let held = Work { repo: r.repo_name().to_owned(), number: 7, stage: "held".into(), by: Some("alice".into()), ..Work::default() };
    let build = |work: &[Work]| build(&Inputs { remote: std::slice::from_ref(&r), issues: std::slice::from_ref(&reviewed), log: &[], work, since: Some(0) });
    let rows = build(std::slice::from_ref(&held));
    let find = |n: u32| &rows.iter().find(|b| b.row.number == Some(n)).unwrap().row;
    assert_eq!((find(7).title.as_str(), find(7).school.as_deref()), ("The names are wrong", None), "no tag, no database id");
    assert_eq!(find(7).worker, None, "nobody works on a held one");
    assert_eq!((find(9).stage.as_str(), find(9).title.as_str()), ("shipped", "[urgent] keep this"), "fixed outside the loop, waiting for acceptance");
    let fixing = build(&[Work { stage: "fixing".into(), ..held }]);
    assert_eq!(fixing.iter().find(|b| b.row.number == Some(7)).unwrap().row.worker.as_deref(), Some("alice"));
}
