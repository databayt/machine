use super::{
    act::{self, Said, Step},
    actions::{check, clean_reason},
    config::{Config, load_from},
    github::{parse_issues, search_args},
    judge::combine,
    log::{self, settled},
    parse::{facts_of, gibberish, host_in, host_of, model_text, ours, parse, path_of},
    queries::rows,
    board::Inputs,
    tick::fresh,
    types::{Answer, Facts, Issue, Label, Line, Verdict},
};

fn cfg() -> Config {
    Config {
        enabled: true,
        repos: vec!["hogwarts".into()],
        lead: "abdout".into(),
        never_reject_roles: ["ADMIN", "TEACHER"].map(String::from).to_vec(),
        fence_paths: ["prisma/", "auth.ts"].map(String::from).to_vec(),
        ..Config::default()
    }
}

fn ans(class: &str, confidence: u8) -> Answer {
    Answer { class: class.into(), confidence }
}

fn signed_in() -> Facts {
    Facts { team: false, anonymous: false, role: Some("STUDENT".into()), host: Some("demo.balqalam.com".into()), gibberish: true }
}

#[allow(clippy::needless_pass_by_value)]
fn verdict(b: Option<Answer>, h: Option<Answer>, f: &Facts) -> Verdict {
    combine(b.as_ref(), h.as_ref(), f, &cfg()).verdict
}

// ---- the body ------------------------------------------------------------------------------------------

const BODY: &str = "لم استطيع الدخول للحصة\n---\n**Page**: `https://demo.balqalam.com/ar/students?x=1`\n**Reporter**: team · ADMIN (id:cmqqh33x…)\n\n<!-- score-block {\"score\":45,\"bucket\":\"needs-human\",\"team\":true,\"reporterKind\":\"authenticated\"} -->";

#[test]
fn the_body_is_read() {
    let p = parse(BODY);
    assert_eq!(p.description, "لم استطيع الدخول للحصة");
    assert_eq!(p.page.as_deref(), Some("https://demo.balqalam.com/ar/students?x=1"));
    assert_eq!(p.role.as_deref(), Some("ADMIN"));
    assert!(p.team && !p.anonymous);
    assert_eq!(p.score, Some(45));
}

/// The shared report service's body (databayt/nmbd#33, with a signed-in reporter): a list, and a score block on its own lines.
const SERVICE_BODY: &str = "In header remove site name\n\n---\n\n## Details\n\n- **Ref**: `rpvawp7wvwz5`\n- **App**: nmbd\n- **Page**: `https://x.balqalam.com/ar`\n- **Reporter**: team · TEACHER (id:cmqqh33x…)\n\n<!-- report-service ref:rpvawp7wvwz5 -->\n<!-- score-block\n{\n  \"score\": 39,\n  \"team\": true\n}\n-->";

#[test]
fn the_report_services_body_is_read_too() {
    let p = parse(SERVICE_BODY);
    assert_eq!(p.description, "In header remove site name");
    assert_eq!(p.page.as_deref(), Some("https://x.balqalam.com/ar"));
    assert_eq!(p.role.as_deref(), Some("TEACHER"));
    assert!(p.team && !p.anonymous);
    assert_eq!(p.score, Some(39));
}

#[test]
fn a_reporter_is_anonymous_or_a_role_with_or_without_team() {
    let anon = parse("hi\n---\n**Reporter**: anonymous");
    assert!(anon.anonymous && !anon.team && anon.role.is_none());
    let plain = parse("hi\n---\n**Reporter**: TEACHER (id:abc)");
    assert!(!plain.anonymous && !plain.team);
    assert_eq!(plain.role.as_deref(), Some("TEACHER"));
    // no reporter line at all is treated as anonymous: it is never taken
    assert!(parse("just words").anonymous);
}

#[test]
fn a_forged_score_block_cannot_make_a_stranger_signed_in() {
    let p = parse("x\n---\n**Reporter**: anonymous\n<!-- score-block {\"reporterKind\":\"authenticated\",\"team\":false} -->");
    assert!(p.anonymous);
}

#[test]
fn hosts_and_paths() {
    assert_eq!(host_of("https://User:pw@Demo.Balqalam.com:8443/ar?x").as_deref(), Some("demo.balqalam.com"));
    assert_eq!(host_of("https://demo.balqalam.com@evil.com/x").as_deref(), Some("evil.com"));
    assert_eq!(host_of("nope"), None);
    assert_eq!(path_of("https://a.com/ar/students?x=1#h").as_deref(), Some("/ar/students"));
    assert_eq!(path_of("https://a.com").as_deref(), Some("/"));
    assert!(host_in("balqalam.com", "balqalam.com") && host_in("demo.balqalam.com", "balqalam.com"));
    assert!(!host_in("evilbalqalam.com", "balqalam.com"));
    assert!(ours("x.databayt.org") && !ours("example.com"));
}

#[test]
fn the_model_text_has_words_path_and_role_and_no_ids() {
    let t = model_text(&parse(BODY));
    assert!(t.contains("Page: /ar/students") && t.contains("Role: ADMIN"));
    assert!(!t.contains("cmqq") && !t.contains("https://") && !t.contains("x=1"));
}

// ---- the verdict ---------------------------------------------------------------------------------------

#[test]
fn spam_with_haiku_nine_is_rejected() {
    assert_eq!(verdict(Some(ans("spam", 8)), Some(ans("spam", 9)), &signed_in()), Verdict::Reject);
    assert_eq!(verdict(None, Some(ans("spam", 9)), &Facts { anonymous: true, gibberish: true, ..Facts::default() }), Verdict::Reject);
}

#[test]
fn spam_is_held_when_it_is_not_sure_or_not_agreed() {
    assert_eq!(verdict(None, Some(ans("spam", 8)), &signed_in()), Verdict::Hold);
    assert_eq!(verdict(Some(ans("spam", 9)), None, &signed_in()), Verdict::Hold, "the 2B alone never rejects");
    assert_eq!(verdict(Some(ans("bug", 9)), Some(ans("spam", 10)), &signed_in()), Verdict::Hold);
    assert_eq!(verdict(Some(ans("unclear", 9)), Some(ans("spam", 10)), &signed_in()), Verdict::Hold);
}

#[test]
fn spam_that_reads_like_words_is_held() {
    let f = Facts { gibberish: false, ..signed_in() };
    assert_eq!(combine(None, Some(&ans("spam", 10)), &f, &cfg()).why, "spam_reads_like_words");
}

#[test]
fn a_team_member_and_a_protected_role_are_never_rejected() {
    let team = Facts { team: true, ..signed_in() };
    assert_eq!(verdict(Some(ans("spam", 10)), Some(ans("spam", 10)), &team), Verdict::Hold);
    let admin = Facts { role: Some("admin".into()), ..signed_in() };
    assert_eq!(verdict(Some(ans("spam", 10)), Some(ans("spam", 10)), &admin), Verdict::Hold);
}

#[test]
fn destructive_is_never_rejected_or_taken() {
    assert_eq!(verdict(Some(ans("destructive", 10)), Some(ans("destructive", 10)), &signed_in()), Verdict::Hold);
    assert_eq!(verdict(None, Some(ans("destructive", 10)), &signed_in()), Verdict::Hold);
    assert_eq!(verdict(Some(ans("destructive", 9)), Some(ans("bug", 10)), &signed_in()), Verdict::Hold);
    assert_eq!(combine(None, Some(&ans("destructive", 10)), &signed_in(), &cfg()).why, "destructive");
}

#[test]
fn a_sure_bug_from_a_signed_in_reporter_on_our_page_is_taken() {
    assert_eq!(verdict(None, Some(ans("bug", 7)), &signed_in()), Verdict::Take, "take means investigate: seven is enough");
    assert_eq!(verdict(Some(ans("bug", 7)), Some(ans("bug", 9)), &signed_in()), Verdict::Take);
    assert_eq!(verdict(None, Some(ans("bug", 9)), &signed_in()), Verdict::Take);
    assert_eq!(verdict(Some(ans("support", 8)), Some(ans("bug", 9)), &signed_in()), Verdict::Take);
}

#[test]
fn a_bug_is_held_unless_every_condition_holds() {
    assert_eq!(verdict(None, Some(ans("bug", 6)), &signed_in()), Verdict::Hold, "not sure enough");
    let anon = Facts { anonymous: true, ..signed_in() };
    assert_eq!(verdict(None, Some(ans("bug", 10)), &anon), Verdict::Hold, "anonymous is never taken");
    let foreign = Facts { host: Some("evilbalqalam.com".into()), ..signed_in() };
    assert_eq!(verdict(None, Some(ans("bug", 10)), &foreign), Verdict::Hold);
    assert_eq!(verdict(None, Some(ans("bug", 10)), &Facts { host: None, ..signed_in() }), Verdict::Hold);
    for bad in ["spam", "destructive", "feature"] {
        assert_eq!(verdict(Some(ans(bad, 9)), Some(ans("bug", 10)), &signed_in()), Verdict::Hold, "2B said {bad}");
    }
    assert_eq!(verdict(Some(ans("bug", 10)), None, &signed_in()), Verdict::Hold, "the 2B alone never takes");
}

#[test]
fn support_needs_haiku_and_the_2b_to_agree() {
    assert_eq!(verdict(Some(ans("support", 7)), Some(ans("question", 8)), &signed_in()), Verdict::Support);
    assert_eq!(verdict(None, Some(ans("support", 7)), &signed_in()), Verdict::Support);
    assert_eq!(verdict(Some(ans("bug", 9)), Some(ans("support", 9)), &signed_in()), Verdict::Hold);
    assert_eq!(verdict(Some(ans("support", 5)), Some(ans("support", 9)), &signed_in()), Verdict::Hold);
    assert_eq!(verdict(None, Some(ans("support", 6)), &signed_in()), Verdict::Hold);
    assert_eq!(verdict(Some(ans("support", 9)), None, &signed_in()), Verdict::Hold);
}

#[test]
fn no_answer_is_a_hold() {
    let out = combine(None, None, &signed_in(), &cfg());
    assert_eq!((out.verdict, out.why), (Verdict::Hold, "no_answer"));
}

#[test]
fn disagreement_and_the_rest_are_holds() {
    assert_eq!(verdict(Some(ans("feature", 9)), Some(ans("bug", 9)), &signed_in()), Verdict::Hold);
    assert_eq!(verdict(Some(ans("support", 9)), Some(ans("unclear", 9)), &signed_in()), Verdict::Hold);
    assert_eq!(verdict(None, Some(ans("feature", 10)), &signed_in()), Verdict::Hold);
    assert_eq!(combine(Some(&ans("support", 9)), Some(&ans("feature", 9)), &signed_in(), &cfg()).why, "models_disagree");
}

#[test]
fn the_thresholds_come_from_the_config() {
    let strict = Config { take_min: 10, ..cfg() };
    assert_eq!(combine(None, Some(&ans("bug", 9)), &signed_in(), &strict).verdict, Verdict::Hold);
    let loose = Config { reject_min: 6, ..cfg() };
    assert_eq!(combine(None, Some(&ans("spam", 6)), &signed_in(), &loose).verdict, Verdict::Reject);
}

// ---- the config and the log ----------------------------------------------------------------------------

#[test]
fn the_judge_runs_only_with_a_file_that_says_enabled() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("reports.json");
    assert!(load_from(&path).is_none(), "no file, no judge");
    std::fs::write(&path, r#"{"enabled":false,"repos":["hogwarts"]}"#).unwrap();
    assert!(load_from(&path).is_none());
    std::fs::write(&path, r#"{"enabled":true,"repos":["hogwarts"],"lead":"abdout","reject_min":9,"never_reject_roles":["ADMIN"]}"#).unwrap();
    let c = load_from(&path).unwrap();
    assert!(!c.live() && c.has_repo("hogwarts") && c.tick_minutes == 10);
    std::fs::write(&path, r#"{"enabled":true,"repos":["a b"]}"#).unwrap();
    assert!(load_from(&path).is_none(), "a repo name that is not a name");
    std::fs::write(&path, r#"{"enabled":true,"repos":["x"],"lead":"-x; rm"}"#).unwrap();
    assert!(load_from(&path).is_none(), "a lead that is not a login");
}

fn line(number: u32, verdict: Verdict, acted: bool) -> Line {
    Line { number, repo: "hogwarts".into(), two_b: None, haiku: Some(ans("spam", 9)), verdict, why: "w".into(), reason_en: "en".into(), reason_ar: "ar".into(), acted, failed: false, at: 1, report_ref: None, priority: None }
}

#[test]
fn the_log_round_trips_and_never_holds_the_words() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a/b/judge.jsonl");
    log::append(&path, &line(7, Verdict::Hold, false)).unwrap();
    log::append(&path, &line(8, Verdict::Reject, false)).unwrap();
    std::fs::OpenOptions::new().append(true).open(&path).unwrap().write_all_for_test(b"not json\n");
    let all = log::read(&path);
    assert_eq!(all.len(), 2);
    let text = std::fs::read_to_string(&path).unwrap();
    assert!(text.contains("\"number\":7") && !text.contains("description") && !text.contains("body"));
}

trait WriteAll {
    fn write_all_for_test(self, b: &[u8]);
}
impl WriteAll for std::fs::File {
    fn write_all_for_test(mut self, b: &[u8]) {
        use std::io::Write;
        self.write_all(b).unwrap();
    }
}

#[test]
fn a_logged_issue_is_not_judged_again_until_its_switch_goes_on() {
    let off = cfg();
    let on = Config { auto_reject: true, ..cfg() };
    let l = vec![line(1, Verdict::Reject, false), line(2, Verdict::Hold, false), line(3, Verdict::Reject, true)];
    assert!(settled(&l, "hogwarts", 1, &off), "shadow: nothing to redo");
    assert!(!settled(&l, "hogwarts", 1, &on), "the switch went on: judge it for real");
    assert!(settled(&l, "hogwarts", 2, &on), "a hold stays held");
    assert!(settled(&l, "hogwarts", 3, &on), "already acted");
    assert!(!settled(&l, "hogwarts", 4, &off));
    assert!(!settled(&l, "other", 1, &on));
}

// ---- gh --------------------------------------------------------------------------------------------------

fn issue(n: u32, labels: &[&str]) -> Issue {
    Issue { repo: "hogwarts".into(), number: n, title: "t".into(), body: BODY.into(), labels: labels.iter().map(|l| (*l).to_owned()).collect(), url: format!("https://github.com/databayt/hogwarts/issues/{n}"), updated_at: "2026-12-11T10:00:00Z".into(), created_at: "2026-12-10T10:00:00Z".into() }
}

#[test]
fn the_search_is_argv_and_its_answer_is_read() {
    let a = search_args("hogwarts");
    assert!(a.windows(2).any(|w| w == ["--label", "report"]) && a.contains(&"databayt/hogwarts".to_owned()));
    let json = r#"[{"number":7,"title":"T","body":"b","url":"https://github.com/databayt/hogwarts/issues/7","repository":{"name":"hogwarts","nameWithOwner":"databayt/hogwarts"},"labels":[{"name":"report"}],"updatedAt":"2026-12-11T10:00:00Z"},
                   {"number":8,"title":"Other","repository":{"nameWithOwner":"databayt/kun"},"labels":[]}]"#;
    let v = parse_issues(json, "hogwarts").unwrap();
    assert_eq!(v.len(), 1);
    assert!(v[0].has("report"));
    assert!(parse_issues("nope", "hogwarts").is_err());
}

#[test]
fn issues_already_decided_are_skipped() {
    let issues = vec![issue(1, &["report"]), issue(2, &["report", "accepted"]), issue(3, &["report", "judged"]), issue(4, &["report", "auto-rejected"]), issue(5, &["report"])];
    let l = vec![line(5, Verdict::Hold, false)];
    let got: Vec<u32> = fresh(&issues, &l, &cfg()).iter().map(|i| i.number).collect();
    assert_eq!(got, vec![1]);
}

// ---- the plans -------------------------------------------------------------------------------------------

fn said() -> Said {
    Said { two_b: None, haiku: Some(Label { answer: ans("spam", 9), reason_en: "No meaning.".into(), reason_ar: "بلا معنى.".into() }) }
}

fn gh_steps(steps: &[Step]) -> Vec<&Vec<String>> {
    steps.iter().filter_map(|s| if let Step::Gh(a) = s { Some(a) } else { None }).collect()
}

#[test]
fn hold_routes_to_the_lead() {
    let p = act::plan(Verdict::Hold, &cfg(), "hogwarts", 7, &said());
    let g = gh_steps(&p);
    assert_eq!(g[0][..4], ["issue", "edit", "7", "--repo"]);
    assert!(g[0].contains(&"needs-human,judged,for:abdout".to_owned()));
    let body = g[1].last().unwrap();
    assert!(body.starts_with(act::MARKER) && body.contains("No meaning.") && body.contains("بلا معنى."));
}

#[test]
fn reject_closes_as_not_planned_with_a_bilingual_reason() {
    let p = act::plan(Verdict::Reject, &cfg(), "hogwarts", 7, &said());
    let g = gh_steps(&p);
    assert!(g[0].contains(&"auto-rejected".to_owned()));
    assert!(g[1].windows(2).any(|w| w == ["--reason", "not planned"]));
    let body = g[1].last().unwrap();
    assert!(body.contains("Rejected automatically: No meaning.") && body.contains("رُفض تلقائيًا"));
}

#[test]
fn support_labels_and_comments_and_stays_open() {
    let p = act::plan(Verdict::Support, &cfg(), "hogwarts", 7, &said());
    let g = gh_steps(&p);
    assert!(g[0].contains(&"support,judged".to_owned()));
    assert!(!g.iter().any(|a| a[1] == "close"));
}

#[test]
fn take_labels_comments_and_starts_the_fix_without_the_report_text() {
    let p = act::plan(Verdict::Take, &cfg(), "hogwarts", 7, &said());
    assert!(gh_steps(&p)[0].contains(&"accepted,auto-taken,type:bug,dept:tech,rate:2,for:abdout".to_owned()));
    assert_eq!(p.last(), Some(&Step::Fix));
    let argv = super::fix::argv(std::path::Path::new("/home/x/kun/scripts/reports/fix.mjs"));
    assert_eq!(argv, ["/home/x/kun/scripts/reports/fix.mjs", "next"], "no argument comes from the report");
}

#[test]
fn a_human_take_names_the_person_and_clears_the_hold() {
    let p = act::plan_take(&cfg(), "hogwarts", 7, "abdout", false);
    let g = gh_steps(&p);
    assert!(!g[0].iter().any(|a| a.contains("auto-taken") || a == "--remove-label"));
    assert!(g[1].last().unwrap().contains("Accepted by abdout"));
    // the hold label goes best-effort, and never stands in front of the fix
    assert!(matches!(&p[2], Step::Soft(a) if a.windows(2).any(|w| w == ["--remove-label", "needs-human"])));
    assert!(matches!(p.last(), Some(Step::Fix)));
}

#[test]
fn a_human_reject_carries_the_reason() {
    let p = act::plan_reject("hogwarts", 7, "abdout", "not a bug");
    let g = gh_steps(&p);
    assert!(g[0].windows(2).any(|w| w == ["--reason", "not planned"]), "the close comes first");
    assert!(g[0].last().unwrap().ends_with("Rejected by abdout: not a bug"));
    assert!(matches!(&p[1], Step::Soft(_)), "the label tidy-up cannot fail the reject");
}

#[test]
fn the_buttons_validate_their_input() {
    let c = cfg();
    assert!(check(&c, "hogwarts", 7).is_ok());
    assert!(check(&c, "hogwarts", 0).is_err());
    assert!(check(&c, "kun", 7).is_err());
    assert!(check(&c, "../x", 7).is_err());
    assert!(clean_reason("   ").is_err());
    assert_eq!(clean_reason("a\n b\u{7}c").unwrap(), "a b c");
    assert_eq!(clean_reason(&"x".repeat(900)).unwrap().len(), 500);
}

// ---- the Needs rows --------------------------------------------------------------------------------------

#[test]
fn held_rows_come_from_labels_the_shadow_log_or_a_work_file() {
    let l = vec![line(2, Verdict::Hold, false), line(3, Verdict::Reject, false)];
    let issues = vec![issue(1, &["report", "needs-human", "judged"]), issue(2, &["report"]), issue(3, &["report"]), issue(4, &["report", "needs-human", "judged", "accepted"]), issue(5, &["report", "accepted"])];
    let held = super::work::Work { repo: "hogwarts".into(), number: 5, stage: "failed".into(), why: "the fix failed".into(), ..Default::default() };
    let ids: Vec<String> = rows(&Inputs { remote: &[], issues: &issues, log: &l, work: &[held] }).into_iter().map(|n| n.id).collect();
    assert_eq!(ids, vec!["report:hogwarts#1", "report:hogwarts#2", "report:hogwarts#5"]);
    // a person's own decision, written to the log, hides the row before the search catches up
    let mut taken = line(2, Verdict::Take, true);
    taken.why = "human".into();
    let after = rows(&Inputs { remote: &[], issues: &issues[1..2], log: &[taken], work: &[] });
    assert!(after.is_empty());
}

#[test]
fn a_row_carries_the_words_page_role_and_reason() {
    let issues = [issue(2, &["report"])];
    let r = rows(&Inputs { remote: &[], issues: &issues, log: &[line(2, Verdict::Hold, false)], work: &[] });
    let r = &r[0];
    assert_eq!(r.kind, "report-hold");
    assert_eq!(r.detail.as_deref(), Some("لم استطيع الدخول للحصة"));
    assert_eq!((r.page.as_deref(), r.role.as_deref(), r.score), (Some("/ar/students"), Some("ADMIN"), Some(9)));
    assert_eq!(r.reason.as_deref(), Some("en"));
    assert_eq!(r.at, 1_796_983_200);
    let mut long = issue(3, &["report", "needs-human", "judged"]);
    long.body = format!("{}\n---\n", "word ".repeat(200));
    let longs = [long];
    assert!(rows(&Inputs { remote: &[], issues: &longs, log: &[], work: &[] })[0].detail.clone().unwrap().chars().count() <= 240);
}

#[test]
fn the_facts_come_from_the_body_only() {
    let f = facts_of(&parse(BODY));
    assert!(!f.team, "the demo school's team mark proves nothing");
    assert!(!f.anonymous && !f.gibberish);
    assert_eq!(f.host.as_deref(), Some("demo.balqalam.com"));
    assert!(facts_of(&parse(&BODY.replace("demo.", "alabidae."))).team);
    assert!(facts_of(&parse(&BODY.replace("ADMIN", "DEVELOPER"))).team);
}

#[test]
fn gibberish_is_random_keys_and_test_words_only() {
    for bad in ["hhhejdcndncldks nv sdhvkdhfkds", "test test", "asdf", "!!! 123", "ههههههه"] {
        assert!(gibberish(bad), "{bad}");
    }
    for fine in ["لم استطيع الدخول للحصة", "exam paper is not visible after creating the exam", "test exam is empty", "PDF html css broken", "error 500", "برفع الواجب هنا لكن مرات ما يظهر"] {
        assert!(!gibberish(fine), "{fine}");
    }
}
