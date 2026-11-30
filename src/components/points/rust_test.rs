use super::*;

#[test]
fn the_command_is_node_the_ledger_script_summary_json() {
    let argv = summary_argv(Path::new("/k"));
    // Built the way the product builds it, so the separator is the host's.
    let script = Path::new("/k").join(".claude/scripts/ledger.mjs").display().to_string();
    assert_eq!(argv, ["node", script.as_str(), "summary", "--json"]);
}

#[test]
fn a_good_answer_parses() {
    let v = parse_summary(r#"{"at":"t","sprint":null,"month":{"month":"2026-11","people":{},"total":0},"all":{"from":"2026-01-01","people":{},"total":0}}"#).unwrap();
    assert_eq!(v["month"]["month"], "2026-11");
    assert!(v["sprint"].is_null());
    // A trailing newline (the script prints one) is fine.
    assert!(parse_summary("{\"at\":\"t\"}\n").is_ok());
}

#[test]
fn garbage_and_empty_output_are_one_line_errors() {
    for bad in ["not json", "[1,2]", "42"] {
        let e = parse_summary(bad).unwrap_err().to_string();
        assert!(!e.is_empty() && !e.contains('\n'), "{bad}: {e}");
    }
    assert_eq!(parse_summary("").unwrap_err().to_string(), "the points script printed nothing");
    assert_eq!(parse_summary("  \n ").unwrap_err().to_string(), "the points script printed nothing");
}

#[test]
fn a_failed_run_shows_the_last_stderr_line() {
    assert_eq!(last_line(b"warn\nledger: gh api failed: no network\n\n"), "ledger: gh api failed: no network");
    assert_eq!(last_line(b""), "no output");
}

#[tokio::test]
async fn a_missing_script_is_an_error_not_a_panic() {
    let kun = tempfile::tempdir().unwrap();
    let home = tempfile::tempdir().unwrap();
    let r = run_in(kun.path(), home.path(), Duration::from_secs(1)).await;
    assert!(r.is_err());
}
