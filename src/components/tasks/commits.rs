//! The commits a run left behind, for the receipt: read from the task's local clones with `git log`.
//!
//! A commit belongs to the task when its message names it: `<repo>#<n>` (or `databayt/<repo>#<n>`) in any repo
//! the task's kun block lists, or a bare `#<n>` in the task's own repo. Nothing is invented: no clone, no
//! git, or no match simply means no commits.

use std::{
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

/// The most commits one receipt lists.
pub const MAX_COMMITS: usize = 50;
/// The receipt schema allows 200 characters per commit line.
const MAX_LINE: usize = 200;

/// Whether `text` names issue `number`. `own` is the task's own repo (a bare `#n` counts there); elsewhere the
/// reference must be `<own_repo>#<n>`, never a bare number, which would be another repo's issue.
#[must_use]
pub fn mentions(text: &str, own_repo: &str, number: u32, bare_ok: bool) -> bool {
    let needle = format!("#{number}");
    let mut from = 0;
    while let Some(i) = text[from..].find(&needle) {
        let at = from + i;
        let after = at + needle.len();
        from = after;
        if text[after..].chars().next().is_some_and(|c| c.is_ascii_digit()) {
            continue;
        }
        if bare_ok {
            return true;
        }
        let before = &text[..at];
        if let Some(head) = before.strip_suffix(own_repo) {
            let prev = head.chars().next_back();
            if !prev.is_some_and(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.')) {
                return true;
            }
        }
    }
    false
}

/// `git log` output in our format (`%H<US>%s<US>%b<RS>` per commit) → `(sha, subject, message)` rows.
fn parse(out: &str) -> Vec<(String, String, String)> {
    out.split('\u{1e}')
        .filter_map(|rec| {
            let mut f = rec.trim_start_matches('\n').splitn(3, '\u{1f}');
            let sha = f.next()?.trim().to_owned();
            let subject = f.next()?.trim().to_owned();
            let body = f.next().unwrap_or_default().to_owned();
            (!sha.is_empty()).then(|| {
                let msg = format!("{subject}\n{body}");
                (sha, subject, msg)
            })
        })
        .collect()
}

fn log(dir: &Path, number: u32, since_secs: u64) -> Option<String> {
    let out = crate::quiet::hidden(Command::new("git"))
        .arg("-C")
        .arg(dir)
        .args(["log", "--all", "--no-merges", "--fixed-strings"])
        .arg(format!("--since={since_secs} seconds ago"))
        .arg(format!("--grep=#{number}"))
        .arg("--format=%H%x1f%s%x1f%b%x1e")
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

/// Short sha and subject for each matching commit across `dirs`, newest first within a repo, deduplicated by
/// full sha, capped at [`MAX_COMMITS`]. `dirs` pairs a clone with whether it is the task's own repo.
/// Blocking (spawns git): call off the async thread.
#[must_use]
pub fn collect(dirs: &[(PathBuf, bool)], own_repo: &str, number: u32, since_secs: u64) -> Vec<String> {
    let mut seen = std::collections::HashSet::new();
    let mut lines = Vec::new();
    for (dir, own) in dirs {
        let Some(out) = log(dir, number, since_secs) else { continue };
        for (sha, subject, msg) in parse(&out) {
            if lines.len() >= MAX_COMMITS {
                return lines;
            }
            if !mentions(&msg, own_repo, number, *own) || !seen.insert(sha.clone()) {
                continue;
            }
            let short: String = sha.chars().take(7).collect();
            lines.push(format!("{short} {subject}").chars().take(MAX_LINE).collect());
        }
    }
    lines
}

#[cfg(test)]
#[allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right; the lint's `assert_eq!` form needs Debug + PartialEq on the element type
mod tests {
    use super::*;

    #[test]
    fn a_bare_number_counts_only_in_the_tasks_own_repo() {
        assert!(mentions("fix: x\n\nRefs #214", "kun", 214, true));
        assert!(!mentions("fix: x\n\nRefs #214", "kun", 214, false));
        assert!(mentions("fix: x (kun#214)", "kun", 214, false));
        assert!(mentions("Closes databayt/kun#214.", "kun", 214, false));
    }

    #[test]
    fn a_longer_number_or_repo_name_is_not_a_match() {
        assert!(!mentions("Refs #2145", "kun", 214, true));
        assert!(!mentions("Refs hogkun#214", "kun", 214, false));
        assert!(mentions("Refs #2145 and #214", "kun", 214, true));
    }

    #[test]
    fn parses_the_log_format() {
        let out = "aaaaaaaaaa1\u{1f}feat: one\u{1f}Refs #1\u{1e}\nbbbbbbbbbb2\u{1f}fix: two\u{1f}\u{1e}";
        let rows = parse(out);
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].1, "feat: one");
        assert!(rows[0].2.contains("#1"));
        assert_eq!(rows[1].0, "bbbbbbbbbb2");
    }

    #[test]
    fn collects_from_a_real_repo_and_dedupes() {
        let dir = tempfile::tempdir().unwrap();
        let git = |args: &[&str]| {
            let ok = crate::quiet::hidden(Command::new("git"))
                .arg("-C")
                .arg(dir.path())
                .args(["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"])
                .args(args)
                .output()
                .is_ok_and(|o| o.status.success());
            assert!(ok, "git {args:?}");
        };
        git(&["init", "-q"]);
        git(&["commit", "-q", "--allow-empty", "-m", "feat: mine\n\nRefs #214"]);
        git(&["commit", "-q", "--allow-empty", "-m", "feat: other\n\nRefs #99"]);
        let dirs = vec![(dir.path().to_path_buf(), true), (dir.path().to_path_buf(), true)];
        let got = collect(&dirs, "kun", 214, 3600);
        assert_eq!(got.len(), 1, "{got:?}");
        assert!(got[0].ends_with("feat: mine"));
        assert!(collect(&[(dir.path().to_path_buf(), false)], "kun", 214, 3600).is_empty());
    }
}
