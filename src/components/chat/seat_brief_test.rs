use std::process::Command;

use super::{BRIEF_MAX_BYTES, INTRO, build, compose, is_public, seat_text, tree_of};

const REGISTRY: &str = r#"{"repositories":{"core":[
  {"id":"codebase","visibility":"public"},
  {"id":"hogwarts","visibility":"private"},
  {"id":"unmarked","url":"https://github.com/databayt/unmarked"}]}}"#;

#[test]
fn only_a_repo_marked_public_is_public() {
    assert!(is_public(REGISTRY, "codebase"));
    for no in ["hogwarts", "unmarked", "missing"] {
        assert!(!is_public(REGISTRY, no), "{no}");
    }
    assert!(!is_public("not json", "codebase") && !is_public("{}", "codebase"));
}

#[test]
fn the_tree_is_two_levels_deduped_capped_and_leaves_secrets_out() {
    let raw = "README.md\0src/a.ts\0src/b/c.ts\0src/b/d.ts\0.env\0app/.env.local\0../x\0docs/x/y/z.md\0";
    assert_eq!(tree_of(raw), ["README.md", "src/a.ts", "src/b/", "docs/x/"]);
    let many = (0..500).map(|i| format!("f{i}.ts")).collect::<Vec<_>>().join("\n");
    assert_eq!(tree_of(&many).len(), 120);
}

#[test]
fn a_brief_always_has_the_intro_and_a_public_repo_adds_tree_and_notes() {
    let tree = vec!["src/".to_owned(), "README.md".to_owned()];
    let plain = compose(None, &[], None, BRIEF_MAX_BYTES);
    assert_eq!(plain, INTRO);
    assert!(plain.contains("write the prompt") && plain.contains("Claude Code"));
    let full = compose(Some("codebase"), &tree, Some("# Rules\nUse pnpm."), BRIEF_MAX_BYTES);
    assert!(full.starts_with(INTRO) && full.contains("Files in codebase") && full.contains("src/\nREADME.md") && full.contains("Use pnpm."));
}

#[test]
fn the_brief_is_capped_the_tree_goes_first_and_nothing_fits_means_nothing() {
    let tree: Vec<String> = (0..120).map(|i| format!("some/long/path/{i}/")).collect();
    let notes = "n".repeat(4000);
    let capped = compose(Some("r"), &tree, Some(&notes), 12 * 1024);
    assert!(capped.len() <= 12 * 1024);
    let tight = compose(Some("r"), &tree, Some(&notes), INTRO.len() + 600);
    assert!(tight.len() <= INTRO.len() + 600 && tight.contains("instructions") && !tight.contains("some/long"), "{}", tight.len());
    assert_eq!(compose(Some("r"), &tree, Some(&notes), INTRO.len()), INTRO);
    assert_eq!(compose(Some("r"), &tree, Some(&notes), INTRO.len() - 1), "");
    assert!(compose(Some("r"), &tree, Some(&notes), 1_000_000).len() <= BRIEF_MAX_BYTES, "never above 12 KB");
}

fn git(dir: &std::path::Path, args: &[&str]) {
    let ok = Command::new("git").arg("-C").arg(dir).args(args).env("GIT_CONFIG_GLOBAL", "/dev/null").status().is_ok_and(|s| s.success());
    assert!(ok, "git {args:?}");
}

#[test]
fn a_public_repo_gets_its_tree_and_a_clipped_excerpt_a_private_or_unknown_one_nothing() {
    let dir = tempfile::tempdir().unwrap();
    let d = dir.path();
    git(d, &["init", "-q"]);
    std::fs::create_dir_all(d.join("src/deep/er")).unwrap();
    std::fs::write(d.join("src/deep/er/x.ts"), "x").unwrap();
    std::fs::write(d.join("README.md"), "r").unwrap();
    std::fs::write(d.join(".env"), "SECRET=1").unwrap();
    std::fs::write(d.join("CLAUDE.md"), format!("{}END", "é".repeat(5000))).unwrap();
    git(d, &["add", "-A"]);
    let brief = build(Some("codebase"), Some(d), Some(REGISTRY), BRIEF_MAX_BYTES);
    assert!(brief.contains("src/deep/") && brief.contains("README.md") && !brief.contains("x.ts"), "{brief}");
    assert!(!brief.contains("SECRET") && !brief.contains(".env"));
    assert_eq!(brief.matches('é').count(), 4000, "the first 4,000 characters");
    assert!(!brief.contains("END") && !brief.contains(d.to_str().unwrap()), "no path outside the repo");
    for repo in ["hogwarts", "unmarked", "missing"] {
        assert_eq!(build(Some(repo), Some(d), Some(REGISTRY), BRIEF_MAX_BYTES), INTRO, "{repo}");
    }
    assert_eq!(build(Some("codebase"), Some(d), None, BRIEF_MAX_BYTES), INTRO, "no registry: private");
    assert_eq!(build(None, None, Some(REGISTRY), BRIEF_MAX_BYTES), INTRO);
}

#[test]
fn the_seat_gets_the_brief_then_the_context_line_then_the_persons_words() {
    assert_eq!(seat_text("hello", Some("Context: sales"), None), "Context: sales\n\nhello");
    assert_eq!(seat_text("hello", Some("Context: sales"), Some("")), "Context: sales\n\nhello");
    assert_eq!(seat_text("hello", None, Some("BRIEF")), "BRIEF\n\nhello");
}

#[test]
fn a_thread_id_is_kept_for_a_seat_only_and_must_be_valid() {
    use super::thread_of;
    assert_eq!(thread_of(Some("chat-1".into()), true).unwrap().as_deref(), Some("chat-1"));
    assert_eq!(thread_of(Some("chat-1".into()), false).unwrap(), None, "another target ignores it");
    assert_eq!(thread_of(Some("not valid/".into()), false).unwrap(), None);
    assert!(thread_of(Some("not valid/".into()), true).is_err());
    assert!(thread_of(Some(String::new()), true).is_err());
    assert_eq!(thread_of(None, true).unwrap(), None);
}
