#![allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right; the lint's `assert_eq!(x, [] as [T; 0])` needs Debug + PartialEq on every element type

use super::*;

#[test]
fn args_carry_the_text_as_one_argument() {
    let a = preview_args("follow up the school -- that replied", "sales", Some("hogwarts")).unwrap();
    assert_eq!(
        a,
        ["--json", "follow up the school -- that replied", "--dept", "sales", "--repo", "hogwarts"]
    );
    // No repo, or an empty one: no flag.
    assert_eq!(preview_args("hi", "sales", None).unwrap(), ["--json", "hi", "--dept", "sales"]);
    assert_eq!(preview_args("hi", "sales", Some("")).unwrap(), ["--json", "hi", "--dept", "sales"]);
}

#[test]
fn args_refuse_bad_input() {
    assert_eq!(preview_args("   ", "sales", None), Err(Refusal::EmptyText));
    assert_eq!(preview_args("\0\0", "sales", None), Err(Refusal::EmptyText));
    assert_eq!(preview_args("---", "sales", None), Err(Refusal::EmptyText));
    assert_eq!(preview_args("hi", "../x", None), Err(Refusal::BadDepartment));
    assert_eq!(preview_args("hi", "", None), Err(Refusal::BadDepartment));
    assert_eq!(preview_args("hi", "sales", Some("a b")), Err(Refusal::BadRepo));
}

#[test]
fn text_is_cleaned_and_capped() {
    assert_eq!(clean_text("  a\0b  "), "ab");
    // A leading dash can never read as a flag.
    assert_eq!(clean_text("--dept x"), "dept x");
    assert_eq!(clean_text(&"é".repeat(MAX_TEXT_CHARS + 50)).chars().count(), MAX_TEXT_CHARS);
    // Lines are kept: the router reads the whole request.
    assert_eq!(clean_text("one\ntwo"), "one\ntwo");
}

const REAL: &str = r#"{"skill":"funnel","agent":"funnel","mcp":["twenty"],"lane":"crm","repo":null,"blocks":[],"dept":"sales","data":"private","words":["follow up"],"preface":"<kun-route>\nskill funnel\n</kun-route>","index":true}"#;

#[test]
fn the_real_shape_is_read() {
    let p = parse_preview(REAL).unwrap();
    assert_eq!(p.skill.as_deref(), Some("funnel"));
    assert_eq!(p.agent.as_deref(), Some("funnel"));
    assert_eq!(p.mcp, ["twenty"]);
    assert_eq!(p.lane.as_deref(), Some("crm"));
    assert_eq!(p.repo, None);
    assert_eq!(p.dept.as_deref(), Some("sales"));
    assert_eq!(p.data, "private");
    assert_eq!(p.words, ["follow up"]);
    assert!(p.preface.starts_with("<kun-route>"));
    assert!(p.index);
}

#[test]
fn an_empty_route_still_parses_and_noise_before_it_is_skipped() {
    let p = parse_preview(r#"{"skill":null,"mcp":[],"data":"own","preface":"","index":false}"#).unwrap();
    assert!(p.preface.is_empty());
    assert_eq!(p.data, "own");
    let noisy = format!("loading index…\n{REAL}\n");
    assert_eq!(parse_preview(&noisy).unwrap().skill.as_deref(), Some("funnel"));
}

#[test]
fn lenient_fields_never_fail_the_read() {
    let p = parse_preview(r#"{"preface":"x","skill":5,"mcp":"no","data":"weird","words":[1,"a"]}"#).unwrap();
    assert_eq!(p.skill, None);
    assert!(p.mcp.is_empty());
    // Anything that is not `private` is own.
    assert_eq!(p.data, "own");
    assert_eq!(p.words, ["a"]);
}

#[test]
fn an_older_kun_or_garbage_is_no_route() {
    // The older shape has no `preface`.
    assert_eq!(parse_preview(r#"{"skill":"funnel","reason":"follow up"}"#), None);
    assert_eq!(parse_preview(r#"{"preface":7}"#), None);
    assert_eq!(parse_preview(""), None);
    assert_eq!(parse_preview("not json"), None);
    assert_eq!(parse_preview("[1,2]"), None);
}
