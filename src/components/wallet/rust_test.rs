use super::*;

const SAMPLE: &str = r#"{"data":{"viewer":{"login":"abdout","contributionsCollection":{
"contributionCalendar":{"weeks":[{"contributionDays":[{"date":"2026-01-01","contributionCount":3},{"date":"2026-01-02","contributionCount":0}]}]},
"totalCommitContributions":10,"totalIssueContributions":2,"totalPullRequestContributions":1,"totalPullRequestReviewContributions":4,
"commitContributionsByRepository":[
 {"repository":{"nameWithOwner":"databayt/kun","owner":{"login":"databayt"}},"contributions":{"totalCount":7}},
 {"repository":{"nameWithOwner":"abdout/x","owner":{"login":"abdout"}},"contributions":{"totalCount":9}},
 {"repository":{"nameWithOwner":"databayt/hogwarts","owner":{"login":"databayt"}},"contributions":{"totalCount":3}}]}}}}"#;

#[test]
fn argv_is_one_entry_per_argument_and_has_no_shell() {
    let a = argv(2026);
    assert_eq!(&a[..2], ["api", "graphql"]);
    assert!(a.contains(&"from=2026-01-01T00:00:00Z".to_owned()));
    assert!(a.contains(&"to=2026-12-31T23:59:59Z".to_owned()));
    assert!(a.iter().any(|x| x.starts_with("query=") && x.contains("commitContributionsByRepository")));
}

#[test]
fn parse_reads_days_totals_and_only_databayt_repos() {
    let c = parse(SAMPLE, 2026).unwrap();
    assert_eq!(c.login, "abdout");
    assert_eq!(c.days, vec![Day { date: "2026-01-01".into(), count: 3 }, Day { date: "2026-01-02".into(), count: 0 }]);
    assert_eq!((c.commits, c.issues, c.pull_requests, c.reviews), (10, 2, 1, 4));
    assert_eq!(c.repos.iter().map(|r| (r.repo.as_str(), r.count)).collect::<Vec<_>>(), [("databayt/kun", 7), ("databayt/hogwarts", 3)]);
}

#[test]
fn parse_passes_on_graphql_errors_and_rejects_garbage() {
    let e = parse(r#"{"errors":[{"message":"Bad credentials"}]}"#, 2026).unwrap_err();
    assert_eq!(e.to_string(), "Bad credentials");
    assert!(parse("nope", 2026).is_err());
    assert!(parse(r#"{"data":{}}"#, 2026).is_err());
}

#[test]
fn signed_out_is_recognised() {
    assert!(signed_out("To get started with GitHub CLI, please run:  gh auth login"));
    assert!(!signed_out("timeout"));
}
