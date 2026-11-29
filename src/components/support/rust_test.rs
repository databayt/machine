use super::*;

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
