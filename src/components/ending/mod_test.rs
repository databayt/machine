use std::{path::Path, process::Command};

use super::{
    block, checks, file,
    fold::Fold,
    registry::Runs,
    types::{Ending, EndingError, OpenFrom, OpenItem, Proof, ProofKind},
    verify,
};
use crate::driver::Event;

fn tool(id: &str, name: &str, summary: &str) -> Event {
    Event::Tool { id: Some(id.into()), parent: None, name: name.into(), summary: Some(summary.chars().take(80).collect()), line: Some(summary.into()) }
}

fn result(id: &str, ok: bool, preview: &str) -> Event {
    Event::ToolResult { id: id.into(), ok, preview: preview.into(), lines: 1, diff: false, edit: None }
}

fn text(t: &str) -> Event {
    Event::Text { text: t.into() }
}

/// A run of one command that answered `out`.
fn ran(cmd: &str, ok: bool, out: &str) -> Fold {
    let mut f = Fold::default();
    f.push(&tool("1", "Bash", cmd), 1_000);
    f.push(&result("1", ok, out), 2_000);
    f
}

#[test]
fn small_talk_and_a_plain_answer_have_no_ending() {
    let mut f = Fold::default();
    f.push(&text("Hello! How can I help?"), 1);
    assert!(verify::ending(&f, &[], false).is_none());
    // Reading is not work, and a claim is not proof.
    f.push(&tool("1", "Read", "/etc/hosts"), 2);
    f.push(&result("1", true, ""), 3);
    f.push(&tool("2", "Bash", "ls -la && git status"), 4);
    f.push(&result("2", true, "clean"), 5);
    f.push(&text("Done! I committed 1a2b3c4, all tests pass and I opened https://github.com/databayt/kun/issues/9."), 6);
    assert!(verify::ending(&f, &[], false).is_none());
}

#[test]
fn a_check_is_named_whatever_stands_around_it() {
    for (cmd, want) in [
        ("cargo test --lib ending::", Some(("cargo test", true))),
        ("cd machine && cargo +1.95 clippy --all-targets -- -D warnings", Some(("cargo clippy", true))),
        ("NODE_OPTIONS=--max-old-space-size=8192 pnpm exec tsc --noEmit", Some(("tsc", true))),
        ("pnpm -s test", Some(("pnpm test", true))),
        ("npm run build", Some(("npm run build", true))),
        ("npx playwright test e2e/a.spec.ts", Some(("playwright test", true))),
        ("cargo test 2>&1 | tail -5", Some(("cargo test", false))),
        ("pnpm build; echo done", Some(("pnpm build", false))),
        ("git commit -m 'cargo test passes'", None),
        ("cargo testing", None),
        ("echo pnpm test", None),
    ] {
        assert_eq!(checks::of(cmd), want.map_or((Vec::new(), true), |(n, exit)| (vec![n], exit)), "{cmd}");
    }
    assert_eq!(checks::of("pnpm size && pnpm test"), (vec!["pnpm size", "pnpm test"], true));
    assert_eq!(checks::of("pnpm size\npnpm test"), (vec!["pnpm size", "pnpm test"], false));
}

#[test]
fn the_output_decides_when_a_pipe_hides_the_exit_code() {
    assert_eq!(ran("cargo test | tail -3", true, "test result: FAILED. 3 passed; 1 failed").checks, [("cargo test".to_owned(), false)]);
    assert_eq!(ran("cargo test | tail -3", true, "test result: ok. 3 passed; 0 failed").checks, [("cargo test".to_owned(), true)]);
    assert!(ran("cargo test | grep warning", true, "").checks.is_empty(), "nothing says how it ended");
    assert_eq!(ran("pnpm typecheck", true, "").checks, [("pnpm typecheck".to_owned(), true)]);
    assert_eq!(ran("pnpm typecheck", false, "a.ts(1,1): error TS2322").checks, [("pnpm typecheck".to_owned(), false)]);
    assert_eq!(ran("pnpm test", true, "# pass 10\n# fail 2").checks, [("pnpm test".to_owned(), false)]);
    assert_eq!(ran("pnpm size && pnpm test", true, "# fail 0").checks.len(), 2);
    assert!(ran("pnpm size && pnpm test", false, "").checks.is_empty(), "one of them failed, and nobody can tell which");
    assert!(ran("node --test a.test.ts | tail", true, "src/x.ts(4,15): error TS2459: from a CI log").checks.is_empty(), "another tool's words");
    assert!(ran("pnpm test", false, "PreToolUse:Bash hook error: blocked").checks.is_empty(), "it never ran");
    assert!(ran("pnpm build", true, "Command running in background with ID: x").checks.is_empty());
}

#[test]
fn the_last_run_of_a_check_counts() {
    let mut f = ran("cargo test", false, "test result: FAILED");
    f.push(&tool("2", "Bash", "cargo test"), 3_000);
    f.push(&result("2", true, "test result: ok. 9 passed; 0 failed"), 4_000);
    let e = verify::ending(&f, &[], false).unwrap();
    assert_eq!((e.proof.len(), e.proof[0].ok, e.open.len()), (1, true, 0));
    f.push(&tool("3", "Bash", "cargo test | grep x"), 5_000);
    f.push(&result("3", true, ""), 6_000);
    assert!(f.checks.is_empty(), "run again and unclear: the old result is not proof any more");
    let e = verify::ending(&ran("cargo test", false, "test result: FAILED"), &[], false).unwrap();
    assert_eq!(e.open, [OpenItem { text: "cargo test fails".into(), from: OpenFrom::Run }]);
    assert_eq!(e.say_en, "Done: 1 check failing; 1 thing still open.");
}

#[test]
fn a_link_counts_only_when_a_command_opened_it() {
    let url = "https://github.com/databayt/kun/issues/501";
    assert_eq!(ran("gh issue create --repo databayt/kun --title x", true, &format!("{url}\n")).links, [url]);
    assert_eq!(ran("node scripts/issues/ensure.mjs --json", true, &format!("{{\"url\":\"{url}\"}}")).links, [url]);
    assert!(ran("gh issue list", true, url).links.is_empty());
}

#[test]
fn the_closing_block_says_what_is_left_and_nothing_else() {
    let s = block::said("Done.\n```kun-ending\n{\"open\":[\"Ask Ali\\nfor the list\", \"\", 4],\"next\":\"Deploy\",\"proof\":[\"x\"]}\n```\n\n```kun-remember\n{}\n```");
    assert_eq!((s.open, s.next.as_deref()), (vec!["Ask Ali for the list".to_owned()], Some("Deploy")));
    for broken in ["```kun-ending\n{\"open\":[\"a\"]", "```kun-ending\nnot json\n```", "no block"] {
        assert_eq!(block::said(broken), block::Said::default(), "{broken}");
    }
}

fn git(dir: &Path, args: &[&str]) {
    let who = ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"];
    assert!(Command::new("git").arg("-C").arg(dir).args(who).args(args).output().unwrap().status.success(), "{args:?}");
}

#[test]
fn a_commit_counts_when_this_run_made_it_and_not_when_another_session_did() {
    let root = tempfile::tempdir().unwrap();
    let repo = root.path().join("demo");
    std::fs::create_dir(&repo).unwrap();
    git(&repo, &["init", "-q"]);
    git(&repo, &["commit", "-q", "--allow-empty", "-m", "feat: mine"]);
    let sha = String::from_utf8(Command::new("git").arg("-C").arg(&repo).args(["log", "-1", "--format=%H %at"]).output().unwrap().stdout).unwrap();
    let (sha, at) = sha.trim().split_once(' ').map(|(s, t)| (s.to_owned(), t.parse::<u64>().unwrap() * 1000)).unwrap();
    let run = |cmd: &str, from: u64, out: &str| {
        let mut f = Fold::default();
        f.push(&tool("1", "Bash", cmd), from);
        f.push(&result("1", true, out), from + 1_000);
        verify::ending(&f, std::slice::from_ref(&repo), false)
    };
    let long = format!("cd ~/demo && {}git commit -q -m \"feat: mine\"", "true && ".repeat(40));
    let e = run(&long, at, "").unwrap();
    assert_eq!((e.proof[0].kind, e.proof[0].text.as_str(), e.proof[0].repo.as_deref()), (ProofKind::Commit, "feat: mine", Some("demo")));
    assert!(!e.proof[0].ok, "it is on no remote yet");
    assert!(run("cd demo && ./land.sh", at, &format!("[main {}] feat: mine", &sha[..7])).is_some(), "git printed this sha");
    assert!(run("git commit -q -m 'fix: other'", at, "[main 1234567] fix: other").is_none(), "another session's, made meanwhile");
    assert!(run("git commit -q -m 'feat: mine'", at + 60_000, "").is_none(), "the commit is older than the command");
}

#[test]
fn only_files_that_are_there_count() {
    let home = tempfile::Builder::new().prefix("ending").tempdir_in(dirs::home_dir().unwrap()).unwrap();
    let path = home.path().join("notes.md");
    std::fs::write(&path, "x").unwrap();
    let mut f = Fold::default();
    for (i, p) in [path.to_str().unwrap(), "/no/such/file.rs", "/tmp/scratch.py"].iter().enumerate() {
        f.push(&tool(&i.to_string(), "Write", p), 1);
        f.push(&result(&i.to_string(), true, ""), 2);
    }
    let e = verify::ending(&f, &[], false).unwrap();
    assert_eq!((e.proof.len(), e.proof[0].text.as_str(), e.proof[0].count), (1, "notes.md", 1));
    assert_eq!(e.say_ar, "تم: ملف واحد تغيّر.");
}

#[test]
fn a_private_run_files_nothing() {
    let mut runs = Runs::default();
    runs.push("job", false, Some("kun"), &text("hi"), 1);
    runs.push("job", true, Some("kun"), &text("hi"), 2);
    assert!(matches!(runs.item("job", 0), Err(EndingError::Private)), "once private, always private");
    runs.push("open", false, Some("kun"), &text("x\n```kun-ending\n{\"open\":[\"Call the school\"]}\n```"), 3);
    let (fold, private) = runs.take("open").unwrap();
    let e = verify::ending(&fold, &[], private).unwrap();
    assert!(e.can_file);
    runs.keep("open", &e, crate::ending::undo::Edits::default());
    assert_eq!(runs.item("open", 0).unwrap(), ("Call the school".to_owned(), Some("kun".to_owned())));
    assert!(matches!(runs.item("open", 1), Err(EndingError::Gone)));
    assert!(matches!(runs.item("none", 0), Err(EndingError::Gone)));
    let (fold, private) = runs.take("job").unwrap();
    assert!(verify::ending(&fold, &[], private).is_none());
}

#[test]
fn the_issue_is_exactly_what_the_person_read() {
    let args = file::args("Call the school", "hogwarts", "aseel", "Call the school").unwrap();
    assert_eq!(args[..4], ["--repo", "hogwarts", "--title", "Call the school"]);
    assert!(args.contains(&file::body("Call the school")));
    for (title, repo, owner) in [("", "kun", "a"), ("x", "../kun", "a"), ("x", "kun", ""), ("x", "kun", "--dry-run"), ("x", "kun", "a b")] {
        assert!(file::args(title, repo, owner, "i").is_err(), "{title} {repo} {owner}");
    }
    let hit = file::filed("note\n{\"url\":\"https://github.com/databayt/kun/issues/4\",\"created\":false}\n").unwrap();
    assert!(hit.existed && hit.url.ends_with("/4"));
    assert!(file::filed("{\"url\":\"https://evil.example/databayt\"}").is_none());
    let people = file::owners_of(r#"{"people":[{"login":"b","name":"Zed"},{"login":"a","name":"Ann"},{"login":"c"}]}"#);
    assert_eq!(people.iter().map(|o| o.login.as_str()).collect::<Vec<_>>(), ["a", "b"]);
}

#[test]
fn one_sentence_is_enough_to_hear() {
    let commit = |ok| Proof { kind: ProofKind::Commit, text: "feat: x".into(), repo: Some("kun".into()), sha: Some("1a2b3c4".into()), count: 1, ok };
    let check = Proof { kind: ProofKind::Check, text: "cargo test".into(), repo: None, sha: None, count: 1, ok: true };
    let (en, ar) = super::spoken::sentences(&[commit(true), commit(true), check], &[], Some("deploy it."));
    assert_eq!(en, "Done: 2 commits, checks passed; next, deploy it.");
    assert_eq!(ar, "تم: تعديلان محفوظان، والفحوص نجحت، والخطوة التالية: deploy it.");
    let open = [OpenItem { text: "a".into(), from: OpenFrom::Agent }, OpenItem { text: "b".into(), from: OpenFrom::Agent }];
    assert_eq!(super::spoken::sentences(&[], &open, None), ("2 things still open.".to_owned(), "بقي أمران.".to_owned()));
}

#[test]
fn an_edit_on_the_wire_reaches_the_card_and_undoes_once() {
    let dir = tempfile::tempdir().unwrap();
    // Two spaces: the tool row tidies and redacts its path, so only the edit's own path is the real one.
    let file = dir.path().join("a  b.txt");
    std::fs::write(&file, "two\n").unwrap();
    let path = file.display().to_string();
    let call = serde_json::json!({ "type": "assistant", "message": { "content": [{ "type": "tool_use", "id": "t", "name": "Edit", "input": { "file_path": path } }] } });
    let done = serde_json::json!({ "type": "user", "message": { "content": [{ "type": "tool_result", "tool_use_id": "t", "content": "ok" }] },
        "tool_use_result": { "filePath": path, "structuredPatch": [{ "oldStart": 1, "oldLines": 1, "newStart": 1, "newLines": 1, "lines": ["-one", "+two"] }] } });
    let mut runs = Runs::default();
    for line in [call, done] {
        for e in crate::driver::parse_line(crate::driver::DriverKind::Claude, &line.to_string()) {
            // The page never sees what Rust keeps for the undo.
            assert!(!serde_json::to_string(&e).unwrap().contains("hunks"));
            runs.push("j", false, None, &e, 1);
        }
    }
    let (fold, _) = runs.take("j").unwrap();
    // Built by hand: `verify` leaves files in a temporary folder out of a card.
    let paths: Vec<String> = fold.files.iter().cloned().collect();
    let files = paths.iter().map(|p| fold.edits.change(p)).collect();
    let ending = Ending { proof: Vec::new(), files, can_undo: fold.edits.can_undo(&paths), undone: false, open: Vec::new(), next: None, can_file: true, say_en: String::new(), say_ar: String::new() };
    assert_eq!((ending.files.len(), ending.files[0].added, ending.files[0].removed, ending.can_undo), (1, 1, 1, true));
    runs.keep("j", &ending, fold.edits);
    let (edits, paths) = runs.edits("j").unwrap();
    runs.claim_undo("j").unwrap();
    assert!(runs.claim_undo("j").is_err(), "a second press does nothing");
    edits.undo(&paths).unwrap();
    runs.undone("j", true);
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "one\n");
    assert!(runs.ended("j").unwrap().undone);
}
