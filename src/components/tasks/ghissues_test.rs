use super::*;
use crate::tasks::{
    gh_args::{
        OWNER, assign_args, assignees_args, dept_label, find_args, sub_label, generated_args, reply_args,
        search_args, take_args, valid_login,
    },
    gh_parse::reason_of,
    gh_run::check,
};

const SAMPLE: &str = r#"[
  {"number": 7, "title": "Fix login", "url": "https://github.com/databayt/hogwarts/issues/7",
   "repository": {"name": "hogwarts", "nameWithOwner": "databayt/hogwarts"},
   "labels": [{"name": "sales"}, {"name": "P1", "color": "d93f0b"}],
   "assignees": [{"login": "abdout"}, {"login": "bad login"}],
   "updatedAt": "2026-11-30T10:00:00Z", "body": null,
   "author": {"login": "osman"}, "createdAt": "2026-11-28T09:00:00Z", "authorAssociation": "MEMBER"},
  {"number": 3, "title": "Old", "url": "u", "repository": {"nameWithOwner": "databayt/kun"},
   "labels": [], "assignees": [], "updatedAt": "2026-10-01T10:00:00Z", "body": "text"},
  {"number": 9, "title": "Newer, other repo", "url": "u", "repository": {"name": "souq"},
   "labels": [], "assignees": [], "updatedAt": "2026-12-01T10:00:00Z", "body": ""},
  {"nope": true}
]"#;

#[test]
fn the_search_text_is_one_argument_after_the_flags() {
    let a = find_args("-rf hogwarts", Some("2026-12-02"));
    assert_eq!(a[a.len() - 2], "--");
    assert_eq!(a[a.len() - 1], "-rf hogwarts");
    assert!(a.contains(&">=2026-12-02".to_owned()));
}

#[test]
fn parses_rows_and_drops_bad_ones() {
    let all = parse(SAMPLE).unwrap();
    assert_eq!(all.len(), 3);
    assert_eq!(all[0].repo, "hogwarts");
    assert_eq!(all[0].labels, ["sales", "P1"]);
    let colors: Vec<_> = all[0].label_colors.iter().map(|l| (l.name.as_str(), l.color.as_str(), l.light)).collect();
    assert_eq!(colors, [("sales", "#ededed", true), ("P1", "#d93f0b", false)]);
    assert_eq!(
        all[0].assignees.len(),
        1,
        "a login with a space is not a login"
    );
    assert_eq!(
        all[0].assignees[0].avatar,
        "https://github.com/abdout.png?size=64"
    );
    assert_eq!(all[0].author.as_ref().unwrap().login, "osman");
    assert_eq!(all[0].created_at, "2026-11-28T09:00:00Z");
    assert_eq!(all[0].author_association, "MEMBER");
    assert!(all[1].author.is_none(), "a row without an author still parses");
    assert_eq!(all[1].author_association, "");
    assert_eq!(all[1].repo, "kun", "falls back to nameWithOwner");
    assert!(parse("not json").is_err());
}

#[test]
fn ranks_the_departments_repos_labels_then_recency() {
    let all = parse(SAMPLE).unwrap();
    let repos = vec!["hogwarts".to_owned(), "kun".to_owned()];
    let out = rank(all.clone(), &repos, "sales");
    let order: Vec<_> = out.iter().map(|i| i.number).collect();
    assert_eq!(
        order,
        [7, 3],
        "souq is not the department's; the labelled issue leads"
    );
    let any = rank(all, &[], "");
    let order: Vec<_> = any.iter().map(|i| i.number).collect();
    assert_eq!(
        order,
        [9, 7, 3],
        "no repos named = every repo, newest first"
    );
}

#[test]
fn names_and_numbers_are_checked_before_gh_sees_them() {
    assert!(valid_repo("hogwarts") && valid_repo("a.b_c-d"));
    for bad in ["", "-rf", "..", ".", "a/b", "a b", "a;b", "a$(x)", "x\n"] {
        assert!(!valid_repo(bad), "{bad:?}");
    }
    assert!(check("kun", 0).is_err());
    assert!(check("--repo", 1).is_err());
    assert!(check("kun", 5).is_ok());
}

#[test]
fn the_argv_is_fixed_and_carries_values_as_single_arguments() {
    assert_eq!(
        take_args("kun", 12),
        [
            "issue",
            "edit",
            "12",
            "-R",
            "databayt/kun",
            "--add-assignee",
            "@me"
        ]
    );
    assert_eq!(
        reply_args("kun", 12),
        [
            "issue",
            "comment",
            "12",
            "-R",
            "databayt/kun",
            "--body-file",
            "-"
        ]
    );
    assert!(search_args("", "", &[]).contains(&"--owner".to_owned()));
}

#[test]
fn a_department_filters_by_its_label_and_widens_the_page() {
    let all = search_args("", "", &[]);
    assert!(!all.contains(&"--label".to_owned()), "All keeps the plain search");
    let at = |a: &[String], k: &str| a.iter().position(|x| x == k).unwrap();
    assert_eq!(all[at(&all, "--limit") + 1], "50");

    let one = search_args("Sales", "", &["mkan".to_owned()]);
    assert!(one.contains(&format!("{OWNER}/mkan")), "one repo is asked of the server");
    let sales = search_args("Sales", "", &[]);
    assert_eq!(sales[at(&sales, "--label") + 1], "dept:sales");
    assert_eq!(sales[at(&sales, "--limit") + 1], "100");
    assert_eq!(sales.iter().filter(|a| *a == "--label").count(), 1);
    assert_eq!(sales.last(), all.last(), "the same fields either way");
}

#[test]
fn a_department_that_is_not_one_word_is_not_a_filter() {
    assert_eq!(dept_label("video").as_deref(), Some("dept:video"));
    for bad in ["", "  ", "a b", "x:y", "--limit", "a\nb", "é"] {
        assert!(dept_label(bad).is_none(), "{bad:?}");
    }
    assert!(dept_label(&"a".repeat(41)).is_none());
}

#[test]
fn assign_carries_the_login_as_one_argument() {
    assert_eq!(
        assign_args("kun", 12, "abdout"),
        [
            "issue",
            "edit",
            "12",
            "-R",
            "databayt/kun",
            "--add-assignee",
            "abdout"
        ]
    );
    assert_eq!(
        assignees_args("kun"),
        ["api", "repos/databayt/kun/assignees", "--paginate", "--jq", ".[].login"]
    );
}

#[test]
fn a_login_is_strict() {
    assert!(valid_login("abdout") && valid_login("a-b-1") && valid_login(&"a".repeat(39)));
    for bad in ["", "-rf", "a b", "a;b", "a/b", "a[bot]", "x\n", "@me"] {
        assert!(!valid_login(bad), "{bad:?}");
    }
    assert!(!valid_login(&"a".repeat(40)));
}

#[test]
fn a_failed_gh_says_why() {
    assert_eq!(
        reason_of("To get started with GitHub CLI, please run:  gh auth login"),
        "gh is not signed in"
    );
    assert_eq!(reason_of(""), "gh failed");
}
fn pair(a: &[String], x: &str, y: &str) -> bool {
    a.windows(2).any(|w| w[0] == x && w[1] == y)
}

#[test]
fn generated_args_sort_newest_first() {
    let a = generated_args("", "");
    assert!(pair(&a, "--sort", "created") && pair(&a, "--order", "desc"));
    assert!(pair(&a, "weight=", "--match") && pair(&a, "--match", "body"), "only sprint tasks are searched");
    assert!(!a.iter().any(|x| x == "--label" || x == "--repo"));
}

#[test]
fn generated_args_carry_the_lane() {
    let a = generated_args("video", "mkan");
    assert!(pair(&a, "--label", "dept:video"));
    assert!(pair(&a, "--repo", "databayt/mkan"));
    let only_dept = generated_args("video", "");
    assert!(pair(&only_dept, "--label", "dept:video") && !only_dept.iter().any(|x| x == "--repo"));
}

#[test]
fn generated_args_lane_cases() {
    // department + repo: both narrow the search
    let both = generated_args("sales", "hogwarts");
    assert!(pair(&both, "--label", "dept:sales") && pair(&both, "--repo", "databayt/hogwarts"));
    // department + empty repo: no --repo, so every repo of the org
    let no_repo = generated_args("sales", "");
    assert!(pair(&no_repo, "--label", "dept:sales"));
    assert!(!no_repo.iter().any(|x| x == "--repo"));
    // an unclean department: no label, the repo still narrows
    let unclean = generated_args("sales; rm", "hogwarts");
    assert!(!unclean.iter().any(|x| x == "--label"));
    assert!(pair(&unclean, "--repo", "databayt/hogwarts"));
}

#[test]
fn generated_args_drop_bad_names() {
    for bad in ["../x", "a b", "--limit", "-x", ".."] {
        let a = generated_args(bad, bad);
        assert!(!a.iter().any(|x| x == "--label" || x == "--repo"), "{bad}");
        assert!(!a.iter().any(|x| x.ends_with(&format!("/{bad}")) || x == &format!("dept:{bad}")), "{bad}");
    }
}

#[test]
fn marker_decides_generated() {
    assert!(is_generated("Body\n<!-- kun: task=s3-gen-video-3; repos=; items=; after=; formula=; weight=2; due=; crm= -->"));
    assert!(!is_generated("<!-- kun: task=machine-issues-tab-simple-card -->\nfiled by hand through ensure.mjs"));
    assert!(!is_generated("<!-- kun: task=x -->\nweight=3 later in the body"));
    assert!(!is_generated("A human wrote this"));
    assert!(!is_generated("<!-- kun-toolkit: [] -->"));
}

#[test]
fn a_sub_adds_a_second_label_that_gh_ands() {
    let at = |a: &[String], k: &str| a.iter().position(|x| x == k).unwrap();
    let base = search_args("Sales", "", &[]);
    let leads = search_args("Sales", "Leads", &["mkan".to_owned()]);
    let labels: Vec<&String> = leads.iter().enumerate().filter(|(_, a)| *a == "--label").map(|(i, _)| &leads[i + 1]).collect();
    assert_eq!(labels, ["dept:sales", "sub:leads"]);
    assert_eq!(leads[at(&leads, "--limit") + 1], "100");
    assert_eq!(search_args("Sales", "  ", &[]), base, "an empty sub is today's search");
    assert_eq!(base.iter().filter(|a| *a == "--label").count(), 1);
}

#[test]
fn an_unclean_sub_or_a_sub_without_a_department_is_no_filter() {
    let base = search_args("Sales", "", &[]);
    for bad in ["a b", "x:y", "--limit", "a\nb", "é", "-x"] {
        assert!(sub_label(bad).is_none(), "{bad:?}");
        assert_eq!(search_args("Sales", bad, &[]), base, "{bad:?}");
    }
    assert!(sub_label(&"a".repeat(41)).is_none());
    assert_eq!(sub_label("leads").as_deref(), Some("sub:leads"));
    assert_eq!(search_args("", "leads", &[]), search_args("", "", &[]), "a sub needs its department");
}
