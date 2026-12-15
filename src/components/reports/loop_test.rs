//! Tests of the loop on every computer: a whole tick against a fake report service (claims, decisions, the shared pause, the
//! cutoff), the transport, the work merge and what a computer needs to fix. Every fixture is made up.

use std::path::PathBuf;

use serde_json::{Value, json};

use super::{
    fake::{self, Hands, Service as Fake, config, report, start},
    fix::{Facts, Fixer, Missing, can_fix, has_modules},
    github::Info,
    live::{self, Live, Opened},
    log, overturn,
    service::Service,
    state,
    tick::tick_live,
    types::{Issue, Line, Verdict},
    work::{self, Work},
};

const KEY: &str = "judge-key-for-tests-only";
const BEFORE: &str = "2026-12-14T21:59:59Z";
const AT: &str = "2026-12-14T22:00:00Z";

fn issue_info() -> Info {
    Info { open: true, labels: vec!["report".into()] }
}

async fn machine(base: &str, login: &str) -> (Live, tempfile::TempDir) {
    let home = tempfile::tempdir().unwrap();
    let opened = live::read(Service::with(base, KEY, false), PathBuf::from(home.path()), login.to_owned()).await;
    let Opened::On(l) = opened else { panic!("the loop should be on") };
    (*l, home)
}

fn world(hands: &Hands, issues: &[u32]) {
    let mut w = hands.world.lock().unwrap();
    for n in issues {
        w.issues.insert(("nmbd".into(), *n), issue_info());
    }
}

fn seeded(reports: Vec<Value>, extra: &Value) -> Fake {
    Fake { config: config(extra), reports, ..Fake::default() }
}

// ---- exactly one computer acts ---------------------------------------------------------------------------

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn two_computers_ticking_together_judge_a_report_once() {
    let (base, svc) = start(seeded(vec![report("rpaaaaaaaaaa", 31, AT)], &json!({}))).await;
    let hands = Hands::new(Verdict::Reject);
    world(&hands, &[31]);
    let (a, _ha) = machine(&base, "alice").await;
    let (b, _hb) = machine(&base, "bob").await;
    let (sa, sb) = tokio::join!(tick_live(&hands, &a), tick_live(&hands, &b));
    assert_eq!(sa.judged + sb.judged, 1, "one computer judged it: {sa:?} {sb:?}");
    assert_eq!(sa.service + sb.service, 1);
    let s = svc.lock().unwrap();
    assert_eq!(s.decisions.len(), 1, "one decision");
    assert_eq!(s.claims.get("judge:rpaaaaaaaaaa").map(String::as_str).map(|c| c == "alice" || c == "bob"), Some(true));
    let w = hands.world.lock().unwrap();
    assert_eq!((w.judged, w.acted.len()), (1, 1), "the models ran once and GitHub changed once");
}

#[tokio::test]
async fn a_second_computer_later_finds_it_decided_and_does_nothing() {
    let (base, svc) = start(seeded(vec![report("rpaaaaaaaaaa", 31, AT)], &json!({}))).await;
    let hands = Hands::new(Verdict::Reject);
    world(&hands, &[31]);
    let (a, _ha) = machine(&base, "alice").await;
    let (b, _hb) = machine(&base, "bob").await;
    assert_eq!(tick_live(&hands, &a).await.judged, 1);
    assert_eq!(tick_live(&hands, &b).await.judged, 0);
    assert_eq!((hands.world.lock().unwrap().judged, svc.lock().unwrap().decisions.len()), (1, 1));
}

#[tokio::test]
async fn a_claim_held_by_another_computer_leaves_the_report_alone_even_in_shadow() {
    let (base, svc) = start(seeded(vec![report("rpaaaaaaaaaa", 31, AT)], &json!({"auto_reject": false}))).await;
    svc.lock().unwrap().claims.insert("judge:rpaaaaaaaaaa".into(), "carol".into());
    let hands = Hands::new(Verdict::Reject);
    world(&hands, &[31]);
    let (a, _ha) = machine(&base, "alice").await;
    let sum = tick_live(&hands, &a).await;
    assert_eq!((sum.judged, hands.world.lock().unwrap().judged), (0, 0));
    assert!(svc.lock().unwrap().decisions.is_empty());
}

#[tokio::test]
async fn an_automatic_decision_that_lost_the_race_leaves_github_alone() {
    // the claim was won, but the service already holds an automatic decision (a computer on an older app): 409, nothing on GitHub
    let (base, svc) = start(seeded(vec![report("rpaaaaaaaaaa", 31, AT)], &json!({}))).await;
    svc.lock().unwrap().decisions.push(("rpaaaaaaaaaa".into(), json!({"verdict": "reject", "by": "auto"})));
    let hands = Hands::new(Verdict::Reject);
    world(&hands, &[31]);
    let (a, _ha) = machine(&base, "alice").await;
    let sum = tick_live(&hands, &a).await;
    assert_eq!((sum.judged, sum.skipped), (0, 1));
    assert!(hands.world.lock().unwrap().acted.is_empty());
}

#[tokio::test]
async fn a_model_that_did_not_answer_gives_the_claim_back() {
    let mut r = report("rpaaaaaaaaaa", 31, AT);
    r["description"] = json!("");
    let (base, svc) = start(seeded(vec![r], &json!({}))).await;
    let hands = Hands::new(Verdict::Reject);
    world(&hands, &[31]);
    let (a, _ha) = machine(&base, "alice").await;
    tick_live(&hands, &a).await;
    assert!(svc.lock().unwrap().claims.is_empty(), "released, so any computer may try next minute");
}

// ---- the cutoff ------------------------------------------------------------------------------------------

#[tokio::test]
async fn a_report_one_second_before_since_is_skipped_and_one_at_since_is_judged() {
    let (base, svc) = start(seeded(vec![report("rpaaaaaaaaaa", 31, BEFORE), report("rpbbbbbbbbbb", 32, AT)], &json!({}))).await;
    let hands = Hands::new(Verdict::Reject);
    world(&hands, &[31, 32]);
    let (a, _ha) = machine(&base, "alice").await;
    let sum = tick_live(&hands, &a).await;
    assert_eq!(sum.judged, 1);
    let s = svc.lock().unwrap();
    assert_eq!(s.decisions.iter().map(|(r, _)| r.as_str()).collect::<Vec<_>>(), ["rpbbbbbbbbbb"]);
    assert!(!s.claims.contains_key("judge:rpaaaaaaaaaa"), "the old report is not even claimed");
}

#[tokio::test]
async fn no_since_means_nothing_is_judged() {
    let mut c = config(&json!({}));
    c.as_object_mut().unwrap().remove("since");
    let (base, svc) = start(Fake { config: c, reports: vec![report("rpaaaaaaaaaa", 31, AT)], ..Fake::default() }).await;
    let hands = Hands::new(Verdict::Reject);
    world(&hands, &[31]);
    let (a, _ha) = machine(&base, "alice").await;
    let sum = tick_live(&hands, &a).await;
    assert_eq!((sum.judged, hands.world.lock().unwrap().judged), (0, 0));
    assert!(svc.lock().unwrap().decisions.is_empty() && !sum.errors.is_empty());
}

// ---- the service down, off, forbidden ---------------------------------------------------------------------

#[tokio::test]
async fn a_service_that_cannot_be_read_means_no_action() {
    let (base, svc) = start(seeded(vec![report("rpaaaaaaaaaa", 31, AT)], &json!({}))).await;
    svc.lock().unwrap().down = true;
    let home = tempfile::tempdir().unwrap();
    let opened = live::read(Service::with(&base, KEY, false), PathBuf::from(home.path()), "alice".into()).await;
    assert!(matches!(opened, Opened::Down(_)));
    assert!(svc.lock().unwrap().decisions.is_empty() && svc.lock().unwrap().claims.is_empty());
}

#[tokio::test]
async fn a_service_that_goes_down_in_the_middle_of_a_tick_means_no_action() {
    // both sources: the service's queue and GitHub's search; the loop was read, then the service stopped answering
    let (base, svc) = start(seeded(vec![report("rpaaaaaaaaaa", 31, AT)], &json!({"github_repos": ["nmbd"]}))).await;
    let hands = Hands::new(Verdict::Reject);
    world(&hands, &[31, 7]);
    hands.world.lock().unwrap().searched = vec![gh_issue(7, AT)];
    let (a, _ha) = machine(&base, "alice").await;
    svc.lock().unwrap().down = true;
    let sum = tick_live(&hands, &a).await;
    assert_eq!((sum.judged, hands.world.lock().unwrap().judged), (0, 0));
    assert!(hands.world.lock().unwrap().acted.is_empty());
    let s = svc.lock().unwrap();
    assert!(s.decisions.is_empty() && s.claims.is_empty() && !sum.errors.is_empty());
}

#[tokio::test]
async fn a_forbidden_proxy_is_quietly_off_and_the_config_is_remembered() {
    let (base, svc) = start(seeded(vec![], &json!({}))).await;
    let home = tempfile::tempdir().unwrap();
    let proxy = format!("{base}/api/machine/reports");
    let opened = live::read(Service::with(&proxy, "machine-token-xyz", true), PathBuf::from(home.path()), "alice".into()).await;
    let Opened::On(l) = opened else { panic!("the loop should be on through the proxy") };
    assert!(l.svc.proxied() && l.svc.proxy_env() == Some((proxy.clone(), "machine-token-xyz".into())));
    assert!(live::cached(&state::dir_in(home.path())).is_some(), "the config is kept for display");
    svc.lock().unwrap().forbidden = true;
    let again = live::read(Service::with(&proxy, "machine-token-xyz", true), PathBuf::from(home.path()), "alice".into()).await;
    assert!(matches!(again, Opened::Off), "403 through the proxy is off, not an error");
    let s = svc.lock().unwrap();
    assert!(s.hits.iter().all(|(_, path, auth)| path.starts_with("/api/machine/reports/") && !path.contains("machine-token") && auth == "Bearer machine-token-xyz"), "{:?}", s.hits);
}

#[tokio::test]
async fn the_judge_key_goes_in_a_header_to_the_v1_paths() {
    let (base, svc) = start(seeded(vec![], &json!({}))).await;
    let (_a, _h) = machine(&base, "alice").await;
    let s = svc.lock().unwrap();
    assert!(s.hits.iter().all(|(_, path, auth)| path.starts_with("/v1/") && !path.contains(KEY) && *auth == format!("Bearer {KEY}")));
}

#[tokio::test]
async fn a_loop_that_is_switched_off_is_off() {
    let (base, _svc) = start(seeded(vec![], &json!({"enabled": false}))).await;
    let home = tempfile::tempdir().unwrap();
    assert!(matches!(live::read(Service::with(&base, KEY, false), PathBuf::from(home.path()), "alice".into()).await, Opened::Off));
}

// ---- the shared pause ------------------------------------------------------------------------------------

#[tokio::test]
async fn a_pause_in_the_service_stops_every_computer_from_acting() {
    let mut s = seeded(vec![report("rpaaaaaaaaaa", 31, AT)], &json!({}));
    s.paused = Some(json!({"by": "abdout", "why": "checking", "at": 1_800_000_000}));
    let (base, svc) = start(s).await;
    let hands = Hands::new(Verdict::Reject);
    world(&hands, &[31]);
    let (a, _ha) = machine(&base, "alice").await;
    assert_eq!(a.paused.as_ref().map(|p| p.by.as_str()), Some("abdout"));
    let sum = tick_live(&hands, &a).await;
    assert_eq!(sum.judged, 1, "judging goes on, in shadow");
    assert!(hands.world.lock().unwrap().acted.is_empty() && svc.lock().unwrap().decisions.is_empty());
}

#[tokio::test]
async fn two_overturns_pause_the_loop_in_the_service_once() {
    let (base, svc) = start(seeded(vec![report("rpaaaaaaaaaa", 31, AT)], &json!({}))).await;
    let hands = Hands::new(Verdict::Reject);
    world(&hands, &[31]);
    let (a, _ha) = machine(&base, "alice").await;
    let now = state::now();
    for (n, r) in [(1, "rpcccccccccc"), (2, "rpdddddddddd")] {
        log::append(&a.log_path(), &overturn::overturn_line("nmbd", n, Some(r), now)).unwrap();
    }
    let sum = tick_live(&hands, &a).await;
    assert_eq!(sum.judged, 1);
    assert!(hands.world.lock().unwrap().acted.is_empty(), "paused this very tick");
    {
        let s = svc.lock().unwrap();
        assert_eq!(s.pauses.len(), 1);
        assert_eq!((s.pauses[0]["by"].as_str(), s.pauses[0]["on"].as_bool(), s.pauses[0]["why"].as_str()), (Some("auto"), Some(true), Some(overturn::WHY)));
    }
    let lines = log::read(&a.log_path());
    assert!(lines.iter().any(|l| l.why == Line::PAUSE), "the overturns are spent");
    // the next tick (another computer, say) finds it paused and does not pause again
    let (b, _hb) = machine(&base, "bob").await;
    log::append(&b.log_path(), &overturn::overturn_line("nmbd", 1, Some("rpcccccccccc"), now)).unwrap();
    log::append(&b.log_path(), &overturn::overturn_line("nmbd", 2, Some("rpdddddddddd"), now)).unwrap();
    tick_live(&hands, &b).await;
    assert_eq!(svc.lock().unwrap().pauses.len(), 1);
}

#[tokio::test]
async fn a_resume_from_another_computer_does_not_make_this_one_pause_again() {
    let mut s = seeded(vec![], &json!({}));
    s.paused = Some(json!({"by": "auto", "why": overturn::WHY, "at": 1}));
    let (base, svc) = start(s).await;
    let hands = Hands::new(Verdict::Reject);
    let (a, _ha) = machine(&base, "alice").await;
    let now = state::now();
    for (n, r) in [(1, "rpcccccccccc"), (2, "rpdddddddddd")] {
        log::append(&a.log_path(), &overturn::overturn_line("nmbd", n, Some(r), now)).unwrap();
    }
    tick_live(&hands, &a).await;
    assert!(svc.lock().unwrap().pauses.is_empty(), "already paused: nothing to write");
    assert_eq!(overturn::count(&log::read(&a.log_path()), now + 1), 0, "the overturns went with that pause");
    // someone else resumes; this computer reads the loop again and stays running
    svc.lock().unwrap().paused = None;
    let Opened::On(a2) = live::read(Service::with(&base, KEY, false), a.home.clone(), "alice".into()).await else { panic!("the loop should be on") };
    assert!(a2.paused.is_none());
    tick_live(&hands, &a2).await;
    assert!(svc.lock().unwrap().pauses.is_empty());
}

#[tokio::test]
async fn a_pause_that_could_not_be_written_is_tried_again_next_tick() {
    let (base, svc) = start(seeded(vec![report("rpaaaaaaaaaa", 31, AT)], &json!({}))).await;
    svc.lock().unwrap().pause_fails = true;
    let hands = Hands::new(Verdict::Reject);
    world(&hands, &[31]);
    let (a, _ha) = machine(&base, "alice").await;
    let now = state::now();
    for (n, r) in [(1, "rpcccccccccc"), (2, "rpdddddddddd")] {
        log::append(&a.log_path(), &overturn::overturn_line("nmbd", n, Some(r), now)).unwrap();
    }
    let sum = tick_live(&hands, &a).await;
    assert!(hands.world.lock().unwrap().acted.is_empty(), "treated as paused meanwhile");
    assert!(!sum.errors.is_empty() && !log::read(&a.log_path()).iter().any(|l| l.why == Line::PAUSE));
    svc.lock().unwrap().pause_fails = false;
    tick_live(&hands, &a).await;
    assert_eq!(svc.lock().unwrap().pauses.len(), 1, "the next tick wrote it");
}

#[tokio::test]
async fn resume_goes_to_the_service_and_spends_the_overturns() {
    let (base, svc) = start(seeded(vec![], &json!({}))).await;
    svc.lock().unwrap().paused = Some(json!({"by": "auto", "why": "x", "at": 1}));
    let (a, _h) = machine(&base, "alice").await;
    let now = state::now();
    log::append(&a.log_path(), &overturn::overturn_line("nmbd", 1, Some("rpcccccccccc"), now)).unwrap();
    assert!(overturn::resume(&a.log_path(), &a.svc, "alice", now).await.is_ok());
    {
        let s = svc.lock().unwrap();
        assert_eq!((s.pauses[0]["on"].as_bool(), s.pauses[0]["by"].as_str()), (Some(false), Some("alice")));
        assert!(s.paused.is_none());
    }
    assert_eq!(overturn::count(&log::read(&a.log_path()), now + 1), 0);
    assert!(a.svc.pause(false, "auto", "").await.is_err(), "auto may only pause");
}

// ---- GitHub's own search ---------------------------------------------------------------------------------

fn gh_issue(n: u32, created: &str) -> Issue {
    Issue { repo: "nmbd".into(), number: n, title: "t".into(), body: "words\n---\n**Page**: `https://a.balqalam.com/ar/x`\n**Reporter**: TEACHER (id:abc)".into(), labels: vec!["report".into()], url: String::new(), updated_at: created.into(), created_at: created.into() }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn the_github_round_is_claimed_rechecked_and_runs_once() {
    let (base, svc) = start(seeded(vec![], &json!({"service_repos": [], "github_repos": ["nmbd"]}))).await;
    let hands = Hands::new(Verdict::Reject);
    world(&hands, &[7, 8, 9]);
    hands.world.lock().unwrap().searched = vec![gh_issue(7, AT), gh_issue(8, BEFORE), gh_issue(9, AT)];
    // 9 was decided on GitHub between the search and the claim
    hands.world.lock().unwrap().issues.get_mut(&("nmbd".into(), 9)).unwrap().labels.push("accepted".into());
    let (a, _ha) = machine(&base, "alice").await;
    let (b, _hb) = machine(&base, "bob").await;
    let (sa, sb) = tokio::join!(tick_live(&hands, &a), tick_live(&hands, &b));
    assert_eq!(sa.judged + sb.judged, 1, "{sa:?} {sb:?}");
    let w = hands.world.lock().unwrap();
    assert_eq!(w.acted, vec![("nmbd".to_owned(), 7)], "only the new, undecided issue, once");
    assert!(svc.lock().unwrap().claims.contains_key("judge:nmbd#7") && !svc.lock().unwrap().claims.contains_key("judge:nmbd#8"));
}

// ---- fixing ----------------------------------------------------------------------------------------------

#[tokio::test]
async fn a_computer_that_can_fix_starts_the_script_at_most_every_five_minutes() {
    let (base, _svc) = start(seeded(vec![], &json!({"auto_take": true}))).await;
    let mut hands = Hands::new(Verdict::Take);
    hands.able = true;
    let (a, _ha) = machine(&base, "alice").await;
    tick_live(&hands, &a).await;
    assert_eq!(hands.world.lock().unwrap().fixes, 1);
    tick_live(&hands, &a).await;
    assert_eq!(hands.world.lock().unwrap().fixes, 1, "not again inside five minutes");
    state::fix_stamp(&a.dir(), state::now() - state::FIX_EVERY);
    tick_live(&hands, &a).await;
    assert_eq!(hands.world.lock().unwrap().fixes, 2);
}

#[tokio::test]
async fn a_computer_that_cannot_fix_or_has_auto_take_off_never_starts_it() {
    let (base, _svc) = start(seeded(vec![], &json!({"auto_take": true}))).await;
    let hands = Hands::new(Verdict::Take);
    let (a, _ha) = machine(&base, "alice").await;
    tick_live(&hands, &a).await;
    let (base2, _svc2) = start(seeded(vec![], &json!({"auto_take": false}))).await;
    let mut able = Hands::new(Verdict::Take);
    able.able = true;
    let (b, _hb) = machine(&base2, "bob").await;
    tick_live(&able, &b).await;
    assert_eq!((hands.world.lock().unwrap().fixes, able.world.lock().unwrap().fixes), (0, 0));
}

#[test]
fn can_fix_names_the_first_thing_missing() {
    let all = Facts { macos: true, sandbox: true, script: true, modules: true };
    assert_eq!(can_fix(&all), Ok(()));
    assert_eq!(can_fix(&Facts { macos: false, ..all }), Err(Missing::Macos));
    assert_eq!(can_fix(&Facts { sandbox: false, ..all }), Err(Missing::Sandbox));
    assert_eq!(can_fix(&Facts { script: false, ..all }), Err(Missing::Script));
    assert_eq!(can_fix(&Facts { modules: false, ..all }), Err(Missing::Modules));
    assert_eq!(can_fix(&Facts { macos: false, sandbox: false, script: false, modules: false }), Err(Missing::Macos), "the first one");
    assert_eq!([Missing::Macos, Missing::Sandbox, Missing::Script, Missing::Modules].map(Missing::code), ["macos", "sandbox", "script", "modules"]);
}

#[test]
fn a_fix_repo_needs_its_dependencies_cloned_in_the_home() {
    let home = tempfile::tempdir().unwrap();
    let repos = vec!["hogwarts".to_owned()];
    assert!(!has_modules(home.path(), &repos));
    std::fs::create_dir_all(home.path().join("hogwarts")).unwrap();
    assert!(!has_modules(home.path(), &repos), "cloned but not installed");
    std::fs::create_dir_all(home.path().join("hogwarts/node_modules")).unwrap();
    assert!(has_modules(home.path(), &repos));
    assert!(!has_modules(home.path(), &["../hogwarts".to_owned()]), "not a plain name");
}

#[test]
fn the_fix_script_gets_the_login_and_the_proxy_in_its_environment_only() {
    let local = Fixer { login: "alice".into(), proxy: None, able: true };
    assert_eq!(local.env(), vec![("KUN_MACHINE_LOGIN", "alice".to_owned())]);
    let proxied = Fixer { login: "alice".into(), proxy: Some(("https://kun.databayt.org/api/machine/reports".into(), "tok-123456".into())), able: true };
    let env = proxied.env();
    assert!(env.contains(&("KUN_REPORTS_BASE", "https://kun.databayt.org/api/machine/reports".to_owned())) && env.contains(&("KUN_REPORTS_TOKEN", "tok-123456".to_owned())));
    let argv = super::fix::argv(std::path::Path::new("/home/x/kun/scripts/reports/fix.mjs"));
    assert!(argv.iter().all(|a| !a.contains("tok-123456") && !a.contains("alice")));
    assert!(state::fix_due(None, 10) && !state::fix_due(Some(100), 100 + 299) && state::fix_due(Some(100), 100 + 300) && state::fix_due(Some(500), 100));
}

// ---- the work of every computer ---------------------------------------------------------------------------

#[test]
fn the_services_work_is_read_leniently_and_the_newest_wins_with_the_machine_named() {
    let items = vec![
        json!({"repo": "databayt/nmbd", "number": 31, "ref": "rpaaaaaaaaaa", "stage": "fixing", "why": null, "title": "T", "tries": 2, "by": "bob", "files": null, "test": null, "commit": null, "summary": "s", "diffText": "+a", "updatedAt": 1_800_000_100, "startedAt": "2026-12-15T09:00:00Z"}),
        json!({"repo": "nmbd", "number": 32, "stage": "tonight", "updatedAt": 1_800_000_100_000_u64}),
        json!({"repo": "nmbd", "number": 33, "stage": "weird"}),
        json!({"repo": "nmbd", "number": 0, "stage": "fixing"}),
    ];
    let remote = work::from_service(&items);
    assert_eq!(remote.len(), 2, "an unknown stage and a missing number are dropped");
    assert_eq!((remote[0].repo.as_str(), remote[0].by.as_deref(), remote[0].tries, remote[0].diff_text.as_deref()), ("nmbd", Some("bob"), Some(2), Some("+a")));
    assert_eq!(remote[0].updated_at, remote[1].updated_at, "seconds and milliseconds read the same");
    let older = Work { repo: "nmbd".into(), number: 31, stage: "investigating".into(), updated_at: "2026-12-15T07:00:00Z".into(), diff: Some("/x".into()), ..Work::default() };
    let newer = Work { repo: "nmbd".into(), number: 32, stage: "shipped".into(), updated_at: "2099-01-01T00:00:00Z".into(), ..Work::default() };
    let merged = work::merge(vec![older, newer], remote);
    let at = |n: u32| merged.iter().find(|w| w.number == n).unwrap();
    assert_eq!(at(31).stage, "fixing", "the service's is newer");
    assert_eq!(at(32).stage, "shipped", "this computer's file is newer");
    assert_eq!(merged.len(), 2);
}

#[test]
fn a_tie_keeps_this_computers_file_and_learns_who_works_on_it() {
    let local = Work { repo: "nmbd".into(), number: 31, stage: "fixing".into(), updated_at: "2026-12-15T09:00:00Z".into(), diff: Some("/d".into()), ..Work::default() };
    let remote = Work { by: Some("bob".into()), diff_text: Some("+x".into()), ..local.clone() };
    let merged = work::merge(vec![local], vec![remote]);
    assert_eq!((merged[0].diff.as_deref(), merged[0].by.as_deref()), (Some("/d"), Some("bob")));
}

#[test]
fn the_diff_comes_from_the_file_inside_the_state_folder_else_the_services_text() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("d.diff");
    std::fs::write(&file, "from file").unwrap();
    let w = Work { diff: Some(file.to_string_lossy().into_owned()), diff_text: Some("from service".into()), ..Work::default() };
    assert_eq!(work::diff_of(dir.path(), &w).as_deref(), Some("from file"));
    let outside = tempfile::tempdir().unwrap();
    let other = outside.path().join("x.diff");
    std::fs::write(&other, "secret").unwrap();
    let w = Work { diff: Some(other.to_string_lossy().into_owned()), diff_text: Some("from service".into()), ..Work::default() };
    assert_eq!(work::diff_of(dir.path(), &w).as_deref(), Some("from service"), "a path outside the folder is not read");
    assert_eq!(work::diff_of(dir.path(), &Work::default()), None);
    let big = Work { diff_text: Some("é".repeat(200_000)), ..Work::default() };
    assert!(work::diff_of(dir.path(), &big).unwrap().len() <= 200 * 1024);
}

#[test]
fn the_shared_pause_is_read_from_the_services_shape() {
    let p = super::wire::pause_of(&json!({"by": "abdout", "why": null, "at": 1_800_000_000})).unwrap();
    assert_eq!((p.by.as_str(), p.why.as_str(), p.at.starts_with("2027")), ("abdout", "", true));
    assert!(super::wire::pause_of(&Value::Null).is_none());
    assert_eq!(super::wire::pause_of(&json!({"why": "x"})).unwrap().by, "kun");
}

#[test]
fn claim_keys_and_names_are_checked_before_they_are_sent() {
    use super::wire::{valid_by, valid_claim_key};
    assert!(valid_claim_key("judge:rpaaaaaaaaaa") && valid_claim_key("judge:nmbd#31") && valid_claim_key("judge:hogwarts#620"));
    assert!(!valid_claim_key("x:rp") && !valid_claim_key("judge:a b") && !valid_claim_key("judge:../x"));
    assert!(valid_by("alice-2") && !valid_by("") && !valid_by("a b") && !valid_by(&"a".repeat(40)));
    let _ = fake::config(&json!({}));
}
