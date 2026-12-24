use super::{
    types::{LoopError, Want},
    validation::{decide_args, run_id, want_args},
};

fn want(line: &str, issue: &str) -> Want {
    Want { line: line.to_owned(), issue: Some(issue.to_owned()), ..Want::default() }
}

#[test]
fn only_plain_words_reach_the_command_line() {
    assert_eq!(want_args("start", &want("copy", "night")).unwrap(), ["start", "--line", "copy", "--issue", "night"]);
    let care = Want { level: Some("high".to_owned()), ..want("copy", "night") };
    assert_eq!(want_args("start", &care).unwrap()[5..], ["--level", "high"]);
    // A choice that was not made is left out.
    assert_eq!(want_args("lines", &want("copy", "")).unwrap(), ["lines", "--line", "copy"]);
    for bad in ["--yes", "a b", "../x", "A", "$(x)", "aaaaaaaaaaaaaaaaaaaaaaaaaaaa"] {
        assert_eq!(want_args("start", &want("copy", bad)), Err(LoopError::Bad), "{bad}");
    }
}

#[test]
fn a_run_is_a_folder_name_and_never_a_path() {
    assert!(run_id("20261224-045942943-copy-night").is_ok());
    for bad in ["", "..", "../1", "1/2", "-1", "1 2", "1\\2", "1.json"] {
        assert_eq!(run_id(bad), Err(LoopError::Bad), "{bad}");
    }
}

#[test]
fn sending_back_needs_a_reason() {
    let id = "1-copy";
    assert_eq!(decide_args(id, true, &[], &[]).unwrap(), ["decide", id, "--yes"]);
    assert_eq!(decide_args(id, false, &[], &[]), Err(LoopError::Bad));
    let why = ["face".to_owned(), "calm".to_owned()];
    assert_eq!(decide_args(id, false, &why, &[2, 3]).unwrap(), ["decide", id, "--back", "face,calm", "--pages", "2,3"]);
    assert_eq!(decide_args(id, false, &["--yes".to_owned()], &[]), Err(LoopError::Bad));
}
