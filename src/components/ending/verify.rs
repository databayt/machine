//! Looks up on this computer what a run seems to have done: each commit in the clones, each file on disk.

use std::{path::{Path, PathBuf}, process::{Command, Stdio}};

use super::{
    block,
    config::{MAX_CHECKS, MAX_COMMITS, MAX_OPEN, SLACK_MS, THREADS},
    fold::{Fold, Window, bare},
    spoken,
    types::{Ending, OpenFrom, OpenItem, Proof, ProofKind},
};

/// A commit as `git log` tells it. `at` is when it was written: a rebase keeps that.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Commit {
    pub(super) repo: String,
    pub(super) sha: String,
    pub(super) at: u64,
    pub(super) subject: String,
    pub(super) pushed: bool,
}

/// A subject shorter than this, in letters and digits, could be in any command by chance.
const SUBJECT_MIN: usize = 6;

/// Whether a command of the run made this commit. Other sessions commit to the same clones meanwhile, so the time is not
/// enough: the command must hold the commit's subject, or have printed this very sha. Pure.
pub(super) fn made_by(windows: &[Window], c: &Commit) -> bool {
    let subject = bare(&c.subject);
    windows.iter().any(|w| {
        // git keeps whole seconds, so a commit may look a little older than its command.
        let inside = (w.from.saturating_sub(SLACK_MS)..=w.to + SLACK_MS).contains(&c.at);
        inside && ((subject.len() >= SUBJECT_MIN && w.words.contains(&subject)) || w.shas.iter().any(|s| c.sha.starts_with(s.as_str())))
    })
}

fn git(dir: &Path, args: &[&str]) -> Option<String> {
    let out = crate::quiet::hidden(Command::new("git"))
        .arg("-C")
        .arg(dir)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

/// The run's commits in one clone, oldest first.
fn commits_in(dir: &Path, windows: &[Window]) -> Vec<Commit> {
    let Some(from) = windows.iter().map(|w| w.from).min() else { return Vec::new() };
    let since = format!("--since=@{}", from.saturating_sub(SLACK_MS) / 1000);
    let Some(log) = git(dir, &["log", "--all", "--no-merges", "--reverse", &since, "--format=%H%x1f%at%x1f%s"]) else { return Vec::new() };
    let repo = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let mut out: Vec<Commit> = Vec::new();
    for line in log.lines() {
        let mut f = line.splitn(3, '\u{1f}');
        let (Some(sha), Some(at), Some(subject)) = (f.next(), f.next().and_then(|t| t.parse::<u64>().ok()), f.next()) else { continue };
        let c = Commit { repo: repo.clone(), sha: sha.to_owned(), at: at * 1000, subject: block::clean(subject).unwrap_or_default(), pushed: false };
        // A commit rewritten by a rebase is there twice; the later one counts.
        if made_by(windows, &c) {
            out.retain(|o| (o.at, &o.subject) != (c.at, &c.subject));
            out.push(c);
        }
    }
    for c in &mut out {
        c.pushed = git(dir, &["branch", "-r", "--contains", &c.sha]).is_some_and(|b| !b.trim().is_empty());
    }
    out
}

/// The run's commits in every clone, a few clones at a time. Blocking.
fn commits(dirs: &[PathBuf], windows: &[Window]) -> Vec<Commit> {
    if windows.is_empty() || dirs.is_empty() {
        return Vec::new();
    }
    let mut all: Vec<Commit> = std::thread::scope(|s| {
        let jobs: Vec<_> = dirs.chunks(dirs.len().div_ceil(THREADS)).map(|part| s.spawn(move || part.iter().flat_map(|d| commits_in(d, windows)).collect::<Vec<_>>())).collect();
        jobs.into_iter().flat_map(|j| j.join().unwrap_or_default()).collect()
    });
    all.sort_by_key(|c| c.at);
    all
}

/// A file that is part of the work: it exists and is not in a temporary folder.
fn kept(path: &str) -> bool {
    let p = Path::new(path);
    let temp = std::env::temp_dir();
    let scratch = p.starts_with(&temp) || ["/tmp", "/private/tmp", "/private/var"].iter().any(|t| p.starts_with(t)) || path.contains("/.claude/plans/");
    p.is_absolute() && !scratch && p.is_file()
}

fn files_row(paths: &[&String]) -> Option<Proof> {
    let names: Vec<String> = paths.iter().take(3).filter_map(|p| Path::new(p).file_name()).map(|n| n.to_string_lossy().into_owned()).collect();
    (!names.is_empty()).then(|| Proof { kind: ProofKind::Files, text: names.join(", "), repo: None, sha: None, count: u32::try_from(paths.len()).unwrap_or(u32::MAX), ok: true })
}

/// The ending of a run, or none when it left nothing behind and the agent named nothing open. Blocking: it spawns git.
pub(super) fn ending(fold: &Fold, dirs: &[PathBuf], private: bool) -> Option<Ending> {
    let row = |kind, text: String, ok| Proof { kind, text, repo: None, sha: None, count: 1, ok };
    let mut proof: Vec<Proof> = commits(dirs, &fold.windows)
        .into_iter()
        .rev()
        .take(MAX_COMMITS)
        .map(|c| Proof { kind: ProofKind::Commit, text: c.subject, repo: Some(c.repo), sha: Some(c.sha.chars().take(7).collect()), count: 1, ok: c.pushed })
        .collect();
    proof.reverse();
    let committed = !proof.is_empty();
    let paths: Vec<String> = fold.files.iter().filter(|p| kept(p)).cloned().collect();
    proof.extend(files_row(&paths.iter().collect::<Vec<_>>()));
    let checks = &fold.checks[fold.checks.len().saturating_sub(MAX_CHECKS)..];
    proof.extend(checks.iter().map(|(n, ok)| row(ProofKind::Check, n.clone(), *ok)));
    proof.extend(fold.links.iter().map(|u| row(ProofKind::Link, u.clone(), true)));

    let said = fold.said();
    let failed = checks.iter().filter(|(_, ok)| !ok).map(|(n, _)| OpenItem { text: format!("{n} fails"), from: OpenFrom::Run });
    let open: Vec<OpenItem> = failed.chain(said.open.into_iter().map(|text| OpenItem { text, from: OpenFrom::Agent })).take(MAX_OPEN).collect();
    if proof.is_empty() && open.is_empty() && said.next.is_none() {
        return None;
    }
    let (say_en, say_ar) = spoken::sentences(&proof, &open, said.next.as_deref());
    let files = paths.iter().map(|p| fold.edits.change(p)).collect();
    Some(Ending { proof, files, can_undo: !committed && fold.edits.can_undo(&paths), undone: false, open, next: said.next, can_file: !private, say_en, say_ar })
}
