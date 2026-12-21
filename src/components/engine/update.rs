use std::{path::Path, process::Stdio};

use tokio::process::Command;

use super::{
    config::{GIT_TIMEOUT, HEALTH_TIMEOUT, MIRROR, MIRROR_SOURCE, PULL_TIMEOUT},
    parse::{parse_porcelain_z, summarize_pull},
    queries::{LAST_HEALTH, mirror_rel, now_secs, same_bytes},
    run::{check_checkout, find_tool, git, run_capture},
    types::{EngineError, HealthReport, UpdateReport},
};

/// Before a pull of the kun clone: puts back the `.agents/skills` files that `mirror-agents.mjs` rewrote,
/// so a fast-forward that touches them is not refused. A file is restored only when its bytes equal the same
/// path under `.claude/skills` (tracked: back to `HEAD`; untracked or newly staged: removed); a person's own
/// edit and every other file stay as they are. Best effort: a failure here shows up as the pull's own message.
/// Blocking. Returns how many files it restored.
#[must_use]
pub fn restore_skill_mirror(dir: &Path) -> usize {
    let Ok(git) = find_tool("git") else { return 0 };
    let run = |args: &[&str]| {
        crate::quiet::hidden(std::process::Command::new(&git))
            .arg("-C")
            .arg(dir)
            .args(args)
            .env("GIT_TERMINAL_PROMPT", "0")
            .stdin(Stdio::null())
            .output()
    };
    // `all` lists untracked files one by one, never as a folder.
    let Ok(status) = run(&[
        "status",
        "--porcelain",
        "-z",
        "--untracked-files=all",
        "--",
        MIRROR,
    ]) else {
        return 0;
    };
    if !status.status.success() {
        return 0;
    }
    let mut restored = 0;
    for (code, path) in parse_porcelain_z(&status.stdout) {
        let Some(rel) = mirror_rel(&path) else {
            continue;
        };
        if !same_bytes(&dir.join(&path), &dir.join(MIRROR_SOURCE).join(rel)) {
            continue;
        }
        let done = if code == "??" {
            std::fs::remove_file(dir.join(&path)).is_ok()
        } else if code.starts_with('A') {
            // New in the index and not in HEAD: `rm -f` drops both the entry and the copy.
            run(&["rm", "-f", "--quiet", "--", &path]).is_ok_and(|o| o.status.success())
        } else if code.contains(['M', 'T']) {
            run(&["checkout", "HEAD", "--", &path]).is_ok_and(|o| o.status.success())
        } else {
            false
        };
        restored += usize::from(done);
    }
    restored
}

/// Fast-forwards the checkout. Never resets or forces.
///
/// # Errors
/// If there is no checkout, git is missing or the pull times out.
pub async fn pull(dir: &Path) -> Result<UpdateReport, EngineError> {
    let _busy = crate::health::busy(); // a silent app update waits for the pull
    check_checkout(dir)?;
    // The kun clone's skill mirror is rewritten by setup and would block the fast-forward.
    let mirror = dir.to_owned();
    let _ = tokio::task::spawn_blocking(move || restore_skill_mirror(&mirror)).await;
    let before = git(dir, &["rev-parse", "--short", "HEAD"], GIT_TIMEOUT)
        .await
        .ok()
        .map(|c| c.text.trim().to_string());
    let done = git(dir, &["pull", "--ff-only"], PULL_TIMEOUT).await?;
    let after = git(dir, &["rev-parse", "--short", "HEAD"], GIT_TIMEOUT)
        .await
        .ok()
        .map(|c| c.text.trim().to_string());
    Ok(UpdateReport {
        ok: done.ok,
        up_to_date: done.ok && summarize_pull(&done.text),
        before,
        after,
        output: done.text,
    })
}

/// Runs the engine's health script: `health.sh` under bash, or `health.ps1` under `PowerShell` on
/// Windows.
///
/// # Errors
/// If bash is unavailable, the script is missing or it times out.
pub async fn run_health(dir: &Path) -> Result<HealthReport, EngineError> {
    check_checkout(dir)?;
    let name = if cfg!(windows) {
        "health.ps1"
    } else {
        "health.sh"
    };
    let script = dir.join(".claude/scripts").join(name);
    if !script.is_file() {
        return Err(EngineError::NoCheckout(script.display().to_string()));
    }
    let mut cmd;
    if cfg!(windows) {
        cmd = crate::quiet::hidden(Command::new("powershell.exe"));
        cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"])
            .arg(&script);
    } else {
        cmd = crate::quiet::hidden(Command::new(find_tool("bash")?));
        cmd.arg(&script);
    }
    cmd.current_dir(dir);
    let run = run_capture(name, cmd, HEALTH_TIMEOUT).await?;
    let report = HealthReport {
        ok: run.ok,
        at: now_secs(),
        output: run.text,
    };
    if let Ok(mut g) = LAST_HEALTH.lock() {
        *g = Some(report.clone());
    }
    Ok(report)
}
