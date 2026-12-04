use super::*;

const DRY_OK: &str = r#"{"ok":true,"dry":true,"ask":"add a flow","repo":"kun","steps":[{"n":1,"title":"one","acceptance":"it works","dept":"tech","sub":null,"formula":null,"lane":"build","repo":"kun","deps":[],"needsOwner":null},{"n":2,"title":"two","acceptance":"ok","dept":"tech","sub":"web","formula":"f","lane":"build","repo":"kun","deps":[1],"needsOwner":"abdout"}],"order":[0,1],"raw":[{"title":"one","extra":{"any":1}},{"title":"two"}]}"#;
const INVALID: &str = r#"{"ok":false,"errors":["step 1: no title"]}"#;
const OPEN_OK: &str = r#"{"ok":true,"dry":false,"ask":"add a flow","repo":"kun","parent":"kun#12","url":"https://github.com/databayt/kun/issues/12","steps":[{"n":1,"ref":"kun#13","needsOwner":null},{"n":2,"ref":"kun#14","needsOwner":"abdout"}]}"#;
const STATUS_OK: &str = r#"{"ok":true,"parent":"kun#9","closed":1,"total":2,"parentClosed":false,"children":[{"ref":"kun#1","title":"one","state":"closed","dept":"tech","sub":null,"lane":"build","blockedBy":[]},{"ref":"kun#2","title":"two","state":"blocked","dept":"tech","sub":"web","lane":"build","blockedBy":["kun#1"]}]}"#;

#[test]
fn parses_a_dry_run() {
    let p = parse_preview(DRY_OK).unwrap();
    assert_eq!(p.preview.ask, "add a flow");
    assert_eq!(p.preview.repo.as_deref(), Some("kun"));
    assert_eq!(p.preview.steps.len(), 2);
    assert_eq!(p.preview.steps[1].deps, [1]);
    assert_eq!(p.preview.steps[1].sub.as_deref(), Some("web"));
    assert_eq!(p.preview.steps[1].needs_owner.as_deref(), Some("abdout"));
    assert_eq!(p.preview.order, [0, 1]);
    assert_eq!(p.preview.errors, Vec::<String>::new());
    // The raw steps are kept exactly, whatever they hold.
    assert_eq!(p.raw.unwrap()[0]["extra"]["any"], 1);
}

#[test]
fn a_dry_run_after_noise_still_parses() {
    let noisy = format!("planning…\n{{\"progress\":1}} not json\n\n{DRY_OK}\n\n");
    assert_eq!(parse_preview(&noisy).unwrap().preview.steps.len(), 2);
}

#[test]
fn an_invalid_plan_is_a_preview_with_errors_not_an_error() {
    let p = parse_preview(INVALID).unwrap();
    assert_eq!(p.preview.errors, ["step 1: no title"]);
    assert!(p.preview.id.is_empty() && p.preview.steps.is_empty() && p.raw.is_none());
    let p = parse_preview(r#"{"ok":false}"#).unwrap();
    assert_eq!(p.preview.errors.len(), 1);
}

#[test]
fn unreadable_output_is_a_parse_error() {
    assert!(matches!(parse_preview(""), Err(GabrielError::Parse(_))));
    assert!(matches!(parse_preview("Error: boom\n"), Err(GabrielError::Parse(_))));
    assert!(matches!(parse_opened("{"), Err(GabrielError::Parse(_))));
    assert!(matches!(parse_status("nope"), Err(GabrielError::Parse(_))));
}

#[test]
fn explain_names_what_a_failed_run_printed() {
    let r: Result<PlanPreview, _> = explain(Err(GabrielError::Parse("x".into())), "", "gh: not logged in\n", false);
    assert!(matches!(r, Err(GabrielError::Failed(m)) if m == "gh: not logged in"));
    let r: Result<PlanPreview, _> = explain(Err(GabrielError::Parse("x".into())), "garbage", "", true);
    assert!(matches!(r, Err(GabrielError::Parse(_))));
}

#[test]
fn parses_an_open() {
    let o = parse_opened(OPEN_OK).unwrap();
    assert_eq!(o.parent, "kun#12");
    assert_eq!(o.url, "https://github.com/databayt/kun/issues/12");
    assert_eq!(o.steps[0].reference, "kun#13");
    assert_eq!(o.steps[1].needs_owner.as_deref(), Some("abdout"));
    let json = serde_json::to_string(&o).unwrap();
    assert!(json.contains(r#""ref":"kun#13""#) && json.contains("needsOwner"), "{json}");
    assert!(matches!(parse_opened(INVALID), Err(GabrielError::Failed(m)) if m == "step 1: no title"));
}

#[test]
fn parses_a_status() {
    let s = parse_status(STATUS_OK).unwrap();
    assert_eq!((s.parent.as_str(), s.closed, s.total, s.parent_closed), ("kun#9", 1, 2, false));
    assert_eq!(s.children[0].state, "closed");
    assert_eq!(s.children[1].blocked_by, ["kun#1"]);
    assert_eq!(s.children[1].sub.as_deref(), Some("web"));
    let json = serde_json::to_string(&s).unwrap();
    assert!(json.contains("parentClosed") && json.contains("blockedBy"), "{json}");
}

#[test]
fn builds_the_arguments() {
    assert_eq!(plan_args("do it", Some("kun"), true, None), ["plan", "--repo", "kun", "--dry", "--json", "--", "do it"]);
    assert_eq!(plan_args("--dry", None, false, Some(Path::new("/t/s.json"))), ["plan", "--steps-file", "/t/s.json", "--json", "--", "--dry"]);
    assert_eq!(status_args("kun#9"), ["plan", "status", "--json", "--", "kun#9"]);
}

#[test]
fn validates_the_asks_repos_and_parents() {
    assert_eq!(clean_ask("  hi  ").unwrap(), "hi");
    assert!(clean_ask("   ").is_err() && clean_ask("").is_err());
    assert!(clean_ask("status").is_err() && clean_ask("next").is_err());
    assert!(clean_ask("status page for hogwarts").is_ok());
    assert!(clean_ask(&"ا".repeat(4000)).is_ok());
    assert!(clean_ask(&"ا".repeat(4001)).is_err());

    assert!(valid_repo("kun") && valid_repo("a_b.c-d") && valid_repo(&"a".repeat(64)));
    assert!(!valid_repo("") && !valid_repo("a b") && !valid_repo("a/b") && !valid_repo("a;b") && !valid_repo(&"a".repeat(65)));

    assert!(valid_parent("kun#9") && valid_parent("my-repo.x_y#123"));
    for bad in ["", "kun", "kun#", "#9", "kun#9a", "kun #9", "kun#9\n", "a/b#1", "kun#-1", "ku n#1"] {
        assert!(!valid_parent(bad), "{bad:?}");
    }

    assert!(valid_plan_id("0123456789abcdef"));
    for bad in ["", "abc", "0123456789ABCDEF", "../../etc/passwd", "0123456789abcdeg", "0123456789abcdef0"] {
        assert!(!valid_plan_id(bad), "{bad:?}");
    }
}

#[test]
fn ids_are_sixteen_hex_and_distinct() {
    let (a, b) = (new_id(), new_id());
    assert!(valid_plan_id(&a) && valid_plan_id(&b));
    assert_ne!(a, b);
}

#[test]
fn a_plan_is_saved_exactly_and_found_again() {
    let d = tempfile::tempdir().unwrap();
    let raw = serde_json::json!([{"title":"one","extra":[1,2]}]);
    let id = save_plan(d.path(), "ask", Some("kun"), raw.clone()).unwrap();
    let back = load_plan(d.path(), &id).unwrap();
    assert_eq!((back.ask.as_str(), back.repo.as_deref(), back.raw), ("ask", Some("kun"), raw));
    assert!(matches!(load_plan(d.path(), "0000000000000000"), Err(GabrielError::NoPlan)));
    assert!(matches!(load_plan(d.path(), "../x"), Err(GabrielError::BadId)));
}
