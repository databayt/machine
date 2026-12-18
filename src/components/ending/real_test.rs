//! Real Claude Code sessions of this computer, folded as a run, against what git says each one committed. The truth is
//! independent: every commit carries the link of the session that made it.
//! `cargo test --lib ending::real_tests -- --ignored --nocapture`

use std::{collections::BTreeSet, path::Path, process::Command};

use serde_json::Value;

use super::{fold::Fold, types::ProofKind, verify};

/// Milliseconds of `2026-12-18T10:20:30.123Z`.
fn millis(v: &Value) -> Option<u64> {
    let t = v["timestamp"].as_str()?;
    let day = u64::try_from(crate::calendar::civil::parse_day(t.get(..10)?)?).ok()?;
    let part = |r: std::ops::Range<usize>| t.get(r)?.parse::<u64>().ok();
    Some((((day * 24 + part(11..13)?) * 60 + part(14..16)?) * 60 + part(17..19)?) * 1000 + part(20..23).unwrap_or(0))
}

/// The session link this transcript's commits carry, when it has exactly one.
fn link(text: &str) -> Option<String> {
    let ids: BTreeSet<&str> = text.match_indices("Claude-Session: https://claude.ai/code/session_").filter_map(|(i, m)| text[i + m.len()..].split(|c: char| !c.is_ascii_alphanumeric()).next()).collect();
    (ids.len() == 1).then(|| ids.into_iter().next().unwrap_or_default().to_owned())
}

fn truth(dirs: &[std::path::PathBuf], id: &str) -> BTreeSet<String> {
    let log = |d: &Path| Command::new("git").arg("-C").arg(d).args(["log", "--all", "--no-merges", "--since=30 days ago", "--format=%h", "--abbrev=7", &format!("--grep=session_{id}")]).output().map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default();
    dirs.iter().flat_map(|d| log(d).lines().map(|l| l.chars().take(7).collect()).collect::<Vec<String>>()).collect()
}

#[test]
#[ignore = "reads this computer's own sessions and clones"]
fn each_ending_matches_what_git_says() {
    let dirs = crate::repos::local_dirs();
    let root = dirs::home_dir().unwrap().join(".claude/projects");
    let mut files: Vec<_> = std::fs::read_dir(root).unwrap().flatten().filter_map(|d| std::fs::read_dir(d.path()).ok()).flatten().flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "jsonl")).collect();
    files.sort_by_key(|p| std::cmp::Reverse(p.metadata().and_then(|m| m.modified()).ok()));
    let (mut seen, mut found, mut missed, mut foreign) = (0, 0, 0, 0);
    for f in files {
        let Ok(text) = std::fs::read_to_string(&f) else { continue };
        let Some(id) = link(&text) else { continue };
        let real = truth(&dirs, &id);
        if real.is_empty() || real.len() > super::config::MAX_COMMITS {
            continue;
        }
        let mut fold = Fold::default();
        for v in text.lines().filter_map(|l| serde_json::from_str::<Value>(l).ok()) {
            if let Some(now) = millis(&v) {
                for e in crate::driver::claude_blocks(&v) {
                    fold.push(&e, now);
                }
            }
        }
        let e = verify::ending(&fold, &dirs, false);
        let said: BTreeSet<String> = e.iter().flat_map(|e| &e.proof).filter(|p| p.kind == ProofKind::Commit).filter_map(|p| p.sha.clone()).collect();
        let (hit, gone, wrong) = (said.intersection(&real).count(), real.difference(&said).count(), said.difference(&real).count());
        (seen, found, missed, foreign) = (seen + 1, found + hit, missed + gone, foreign + wrong);
        println!("{}: {hit} right, {gone} missed, {wrong} not its own | {}", &f.file_stem().unwrap().to_string_lossy()[..8], e.map(|e| e.say_en).unwrap_or_default());
        if seen == 12 {
            break;
        }
    }
    println!("{seen} sessions: {found} commits right, {missed} missed, {foreign} not its own");
}
