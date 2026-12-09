use super::*;
use std::path::Path;

#[test]
fn strips_colors_and_cursor_codes() {
    let raw = "\u{1b}[32m✓ ok\u{1b}[0m \u{1b}[1;31mfail\u{1b}[0m\u{1b}[2K";
    assert_eq!(strip_ansi(raw), "✓ ok fail");
}

#[test]
fn strips_osc_titles_and_keeps_arabic() {
    let raw = "\u{1b}]0;title\u{7}صحة المحرك\u{1b}]8;;http://x\u{1b}\\link";
    assert_eq!(strip_ansi(raw), "صحة المحركlink");
}

#[test]
fn carriage_returns() {
    assert_eq!(strip_ansi("a\r\nb"), "a\nb");
    assert_eq!(strip_ansi("10%\r50%\r100%"), "100%");
    assert_eq!(strip_ansi("line1\n10%\r100%"), "line1\n100%");
}

#[test]
fn trailing_escape_is_safe() {
    assert_eq!(strip_ansi("x\u{1b}"), "x");
}

#[test]
fn behind_count() {
    assert_eq!(parse_behind("3\n"), Some(3));
    assert_eq!(parse_behind("0"), Some(0));
    assert_eq!(parse_behind("fatal: no upstream"), None);
}

#[test]
fn pull_summary() {
    assert!(summarize_pull("Already up to date.\n"));
    assert!(!summarize_pull(
        "Updating a..b\nFast-forward\n 1 file changed"
    ));
}

#[test]
fn head_line() {
    assert_eq!(
        parse_head("cd3342e\tfeat(machine): the shell\n"),
        Some(("cd3342e".into(), "feat(machine): the shell".into()))
    );
    assert_eq!(parse_head(""), None);
    assert_eq!(parse_head("nosubject"), None);
}

#[test]
fn clip_keeps_tail_on_char_boundary() {
    let s = "ع".repeat(100);
    let c = clip_tail(&s, 11);
    assert!(c.starts_with('…'));
    assert!(c.ends_with('ع'));
    assert_eq!(clip_tail("short", 100), "short");
}

#[tokio::test]
async fn missing_checkout_is_reported_not_fatal() {
    let dir = tempfile::tempdir().unwrap();
    let st = read_status(dir.path()).await.unwrap();
    assert!(!st.exists);
    assert!(st.note.is_some());
    assert!(matches!(
        pull(dir.path()).await,
        Err(EngineError::NoCheckout(_))
    ));
}

#[tokio::test]
async fn state_file_missing_and_present() {
    let dir = tempfile::tempdir().unwrap();
    assert!(!read_state(dir.path()).await.unwrap().exists);
    std::fs::create_dir_all(dir.path().join("state")).unwrap();
    std::fs::write(dir.path().join("state/aware.md"), "# kun\n").unwrap();
    let s = read_state(dir.path()).await.unwrap();
    assert!(s.exists);
    assert_eq!(s.text, "# kun\n");
}

#[tokio::test]
async fn real_repo_status_and_ff_only_pull() {
    // A scratch repo with an upstream, one commit behind.
    let root = tempfile::tempdir().unwrap();
    let sh = |dir: &Path, args: &[&str]| {
        let ok = std::process::Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(args)
            .env("GIT_AUTHOR_NAME", "t")
            .env("GIT_AUTHOR_EMAIL", "t@t")
            .env("GIT_COMMITTER_NAME", "t")
            .env("GIT_COMMITTER_EMAIL", "t@t")
            .output()
            .unwrap()
            .status
            .success();
        assert!(ok, "git {args:?}");
    };
    let up = root.path().join("up");
    std::fs::create_dir(&up).unwrap();
    sh(&up, &["init", "-q", "-b", "main"]);
    std::fs::write(up.join("a"), "1").unwrap();
    sh(&up, &["add", "a"]);
    sh(&up, &["commit", "-q", "-m", "first"]);
    let me = root.path().join("me");
    sh(
        root.path(),
        &["clone", "-q", up.to_str().unwrap(), me.to_str().unwrap()],
    );
    std::fs::write(up.join("a"), "2").unwrap();
    sh(&up, &["commit", "-q", "-am", "second"]);

    let st = read_status(&me).await.unwrap();
    assert_eq!(st.behind, Some(1));
    assert_eq!(st.branch.as_deref(), Some("main"));
    assert_eq!(st.subject.as_deref(), Some("first"));
    let rep = pull(&me).await.unwrap();
    assert!(rep.ok && !rep.up_to_date);
    assert_ne!(rep.before, rep.after);
    assert!(pull(&me).await.unwrap().up_to_date);
}

mod mirror {
    use std::{path::Path, process::Command};

    use super::{parse_porcelain_z, restore_skill_mirror};

    fn git(dir: &Path, args: &[&str]) -> String {
        let out = Command::new("git")
            .arg("-C")
            .arg(dir)
            .args([
                "-c",
                "user.name=t",
                "-c",
                "user.email=t@t",
                "-c",
                "commit.gpgsign=false",
            ])
            .args(args)
            .output()
            .unwrap();
        assert!(
            out.status.success(),
            "git {args:?}: {}",
            String::from_utf8_lossy(&out.stderr)
        );
        String::from_utf8_lossy(&out.stdout).into_owned()
    }

    fn put(dir: &Path, rel: &str, text: &str) {
        let path = dir.join(rel);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }

    fn read(dir: &Path, rel: &str) -> String {
        std::fs::read_to_string(dir.join(rel)).unwrap()
    }

    /// An upstream and a clone whose skill `a` is at v1 in `.claude`, with a stale v0 mirror.
    fn pair() -> (tempfile::TempDir, std::path::PathBuf, std::path::PathBuf) {
        let root = tempfile::tempdir().unwrap();
        let up = root.path().join("up");
        let me = root.path().join("me");
        std::fs::create_dir_all(&up).unwrap();
        git(&up, &["init", "-q", "-b", "main"]);
        git(&up, &["config", "receive.denyCurrentBranch", "ignore"]);
        put(&up, ".claude/skills/a/SKILL.md", "v0");
        put(&up, ".agents/skills/a/SKILL.md", "v0");
        put(&up, "README.md", "readme");
        git(&up, &["add", "-A"]);
        git(&up, &["commit", "-q", "-m", "one"]);
        put(&up, ".claude/skills/a/SKILL.md", "v1");
        git(&up, &["commit", "-q", "-am", "two"]);
        let clone = Command::new("git")
            .args(["clone", "-q"])
            .arg(&up)
            .arg(&me)
            .output()
            .unwrap();
        assert!(clone.status.success());
        (root, up, me)
    }

    fn pull(me: &Path) -> bool {
        Command::new("git")
            .arg("-C")
            .arg(me)
            .args(["pull", "--ff-only", "-q"])
            .output()
            .unwrap()
            .status
            .success()
    }

    #[test]
    fn a_rewritten_tracked_copy_is_put_back_and_the_pull_goes_through() {
        let (_root, up, me) = pair();
        // Upstream brings the mirror up to v1; here the setup step already wrote v1 over the v0 copy.
        put(&up, ".agents/skills/a/SKILL.md", "v1");
        git(&up, &["commit", "-q", "-am", "three"]);
        put(&me, ".agents/skills/a/SKILL.md", "v1");
        assert!(
            !pull(&me),
            "the pull is refused while the copy is rewritten"
        );
        assert_eq!(restore_skill_mirror(&me), 1);
        assert!(pull(&me));
        assert_eq!(read(&me, ".agents/skills/a/SKILL.md"), "v1");
    }

    #[test]
    fn an_untracked_copy_is_removed_one_file_at_a_time() {
        let (_root, up, me) = pair();
        put(&up, ".claude/skills/b/SKILL.md", "b1");
        put(&up, ".agents/skills/b/SKILL.md", "b1");
        put(&up, ".agents/skills/b/extra.md", "e1");
        git(&up, &["add", "-A"]);
        git(&up, &["commit", "-q", "-m", "three"]);
        // The copy of b exists here, untracked, next to a file of the person's own in the same folder.
        put(&me, ".claude/skills/b/SKILL.md", "b1");
        put(&me, ".agents/skills/b/SKILL.md", "b1");
        put(&me, ".agents/skills/b/mine.md", "mine");
        assert_eq!(restore_skill_mirror(&me), 1);
        assert!(!me.join(".agents/skills/b/SKILL.md").exists());
        assert_eq!(read(&me, ".agents/skills/b/mine.md"), "mine");
    }

    #[test]
    fn a_persons_own_edit_and_other_dirty_files_stay() {
        let (_root, _up, me) = pair();
        put(&me, ".agents/skills/a/SKILL.md", "my own words");
        put(&me, ".agents/skills/own/SKILL.md", "no source for this");
        put(&me, "README.md", "edited");
        put(&me, "notes.txt", "scratch");
        put(&me, ".claude/skills/a/extra.md", "tracked nowhere");
        assert_eq!(restore_skill_mirror(&me), 0);
        assert_eq!(read(&me, ".agents/skills/a/SKILL.md"), "my own words");
        assert_eq!(
            read(&me, ".agents/skills/own/SKILL.md"),
            "no source for this"
        );
        assert_eq!(read(&me, "README.md"), "edited");
        assert_eq!(read(&me, "notes.txt"), "scratch");
        assert_eq!(read(&me, ".claude/skills/a/extra.md"), "tracked nowhere");
    }

    #[test]
    fn a_staged_new_copy_is_dropped_too() {
        let (_root, _up, me) = pair();
        put(&me, ".claude/skills/c/SKILL.md", "c");
        put(&me, ".agents/skills/c/SKILL.md", "c");
        git(&me, &["add", ".agents/skills/c/SKILL.md"]);
        assert_eq!(restore_skill_mirror(&me), 1);
        assert!(!me.join(".agents/skills/c/SKILL.md").exists());
        assert_eq!(git(&me, &["status", "--porcelain", "--", ".agents"]), "");
    }

    #[test]
    fn porcelain_entries_split_on_nul_and_renames_drop_their_origin() {
        let raw = b" M .agents/skills/a/x y.md\0?? .agents/skills/b/z.md\0R  new.md\0old.md\0";
        assert_eq!(
            parse_porcelain_z(raw),
            [
                (" M".to_owned(), ".agents/skills/a/x y.md".to_owned()),
                ("??".to_owned(), ".agents/skills/b/z.md".to_owned()),
                ("R".to_owned(), "new.md".to_owned()),
            ]
        );
    }
}
