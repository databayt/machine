//! support/notify — after each tick, one macOS notification for each case that newly entered the `waiting` queue because a person
//! is needed. The ids already told are kept in `~/.kun/machine/support-notified.json`, so a case is announced once. The first run
//! (no file) only records what is waiting now, so an old backlog never floods the screen. Texts are fixed words: no case title,
//! school message or name ever reaches a notification.

use std::{collections::BTreeSet, fs, io, path::Path, process::Stdio};

use serde_json::Value;

use super::{parse::parse_json, parse_cases, types::Case};

/// The wait reasons that need a person.
pub(super) const NOTIFY_REASONS: [&str; 3] = ["needs-human", "fix-pending", "brain-failed"];

const FILE: &str = "support-notified.json";

/// The cases to announce now: in the `waiting` queue for a reason that needs a person, and not announced before.
#[must_use]
pub(super) fn newly_waiting<'a>(cases: &'a [Case], told: &BTreeSet<String>) -> Vec<&'a Case> {
    cases
        .iter()
        .filter(|c| c.queue == "waiting" && c.wait_reason.as_deref().is_some_and(|r| NOTIFY_REASONS.contains(&r)) && !told.contains(&c.id))
        .collect()
}

/// The ids kept after a round: those told before or now, minus the cases that left the list (so the file never grows without end).
#[must_use]
pub(super) fn kept(cases: &[Case], told: &BTreeSet<String>, now: &[&Case]) -> BTreeSet<String> {
    let alive: BTreeSet<&str> = cases.iter().map(|c| c.id.as_str()).collect();
    told.iter().filter(|id| alive.contains(id.as_str())).cloned().chain(now.iter().map(|c| c.id.clone())).collect()
}

/// The notified ids; `None` when there is no readable file (the first run).
#[must_use]
pub(super) fn load_told(dir: &Path) -> Option<BTreeSet<String>> {
    let v = parse_json(&fs::read_to_string(dir.join(FILE)).ok()?)?;
    Some(v.get("ids")?.as_array()?.iter().filter_map(Value::as_str).map(str::to_owned).collect())
}

/// Writes the notified ids atomically.
///
/// # Errors
/// When the folder or the file cannot be written.
pub(super) fn save_told(dir: &Path, ids: &BTreeSet<String>) -> io::Result<()> {
    fs::create_dir_all(dir)?;
    let json = serde_json::to_string_pretty(&serde_json::json!({ "ids": ids })).map_err(io::Error::other)?;
    let tmp = dir.join(format!("{FILE}.tmp"));
    fs::write(&tmp, json)?;
    fs::rename(&tmp, dir.join(FILE))
}

/// The notification body for a reason: a fixed sentence (Arabic first, English after it).
#[must_use]
pub(super) fn body_of(reason: &str) -> &'static str {
    match reason {
        "needs-human" => "حالة تحتاج إنسانًا · A case needs a person",
        "fix-pending" => "إصلاح بانتظار موافقتك · A fix waits for you",
        _ => "تعذّر على الوكيل الإجابة · The agent could not answer",
    }
}

/// The `AppleScript` for one notification; both texts are fixed, so nothing a school wrote is ever put in a script.
#[must_use]
pub(super) fn script_of(reason: &str) -> String {
    format!("display notification \"{}\" with title \"الدعم · Support\"", body_of(reason))
}

/// One round: reads `cases.json`, announces what is new and remembers it. Never fails the tick: a problem is a log line.
pub(super) async fn after_tick() {
    let (Some(home), Ok(dir)) = (dirs::home_dir(), crate::pack::machine_dir()) else { return };
    let Ok(text) = fs::read_to_string(home.join(".claude/state/support/cases.json")) else { return };
    let cases = parse_cases(&text).cases;
    let first = load_told(&dir);
    let told = first.clone().unwrap_or_default();
    let fresh = newly_waiting(&cases, &told);
    if let Err(e) = save_told(&dir, &kept(&cases, &told, &fresh)) {
        tracing::warn!("support: could not remember the notified cases: {e}");
        return; // never announce what cannot be remembered: it would repeat every tick
    }
    if first.is_none() || !cfg!(target_os = "macos") {
        return;
    }
    for c in fresh {
        let Some(reason) = c.wait_reason.as_deref() else { continue };
        let status = crate::quiet::hidden(tokio::process::Command::new("/usr/bin/osascript"))
            .args(["-e", &script_of(reason)])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .status()
            .await;
        if !status.is_ok_and(|s| s.success()) {
            tracing::warn!("support: a notification did not show");
        }
    }
}
