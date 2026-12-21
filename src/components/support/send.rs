//! support/send — real Send and Apply for the Support desk.
//!
//! **Send** (the `WhatsApp` door only): a preview of the exact text, a person's yes bound to that text's hash, and the minute timer
//! that lets kun's `loop.mjs outgoing` send one approved reply once the Mac is free. **Apply**: the dry run and the apply of one
//! fix the loop proposed, read from `~/.cache/support/<school>/fixes/<caseId>.json` by Rust itself, so the web view can never
//! invent a verb. Every argument is checked here and passed as one argv entry, never through a shell. An error that reaches the
//! screen is one fixed word (see [`WORDS`]), never the script's message, stderr or a detail.

use std::{fs, path::Path, time::Duration};

use serde_json::Value;

use super::{
    SupportError,
    config::LOOP,
    last_json_line,
    parse::parse_json,
    parse_cases,
    reader,
    run::{env_dirs, exec, node, script},
    send_check::{checked_id, word},
    send_config::{
        APPLY_TIMEOUT, DRY_TIMEOUT, MAX_FILE_BYTES, MAX_NAME_CHARS, OUTGOING_TIMEOUT,
        PREVIEW_TIMEOUT, QUICK_TIMEOUT,
    },
    send_parse::plain,
    send_types::{Loaded, Ran},
    valid_id,
    verdict::apply_gate,
};

pub use super::send_config::{CHECK_REASONS, FIX_REFUSALS, FIX_VERBS, WORDS};
pub use super::send_types::{
    Approval, FixApplied, FixCount, FixDry, FixLine, FixMode, FixPerson, FixView, Outgoing,
    Proposal, SendMeta, SendPreview,
};
pub use super::send_check::{
    allowed_args, approve_args, attach_args, attach_path_in, cancel_args, clear_unknown_args, fix_args, outgoing_args,
    refusal_word, valid_arg, valid_fix_hash, valid_send_hash, valid_tag,
};
pub use super::send_parse::{
    has_approved, parse_approval, parse_fix_line, parse_meta, parse_outgoing, parse_preview,
    parse_proposal, read_sends,
};

async fn run_script(name: &str, args: Vec<String>, timeout: Duration) -> Result<Ran, SupportError> {
    let _busy = crate::health::busy(); // a reply on its way is never cut by a silent update
    let (kun, home) = env_dirs().map_err(|_| word("not-here"))?;
    let file = script(&kun, &home, name).map_err(|_| word("not-here"))?;
    let node = node().map_err(|_| word("not-here"))?;
    let mut full = vec![file];
    full.extend(args);
    let d = exec(node, full, timeout, &home).await.map_err(|e| word(if e.to_string().starts_with("timed out") { "timeout" } else { "failed" }))?;
    Ok(Ran { stdout: d.stdout, stderr: d.stderr })
}

fn home() -> Result<std::path::PathBuf, SupportError> {
    dirs::home_dir().ok_or_else(|| word("not-here"))
}

/// The case a send command is about. `loop.mjs send` DELIVERS at once for the report and chatbot doors, so none of these commands
/// may touch one: a case with those doors, or one not at the send stage, is refused here before any script runs.
///
/// # Errors
/// `bad-input` for an id that is not a case id or a case from another door, `not-ready` when it is unknown or not at the send stage.
pub fn whatsapp_case_in(case_id: &str, claude: &Path) -> Result<super::Case, SupportError> {
    checked_id(case_id)?;
    let list = fs::read_to_string(claude.join("state/support/cases.json")).map(|t| parse_cases(&t)).unwrap_or_default();
    let case = list.cases.into_iter().find(|c| c.id == case_id).ok_or_else(|| word("not-ready"))?;
    if matches!(case.door.as_deref(), Some("report" | "chatbot")) {
        return Err(word("bad-input"));
    }
    if case.stage != "send" || case.draft_path.is_none() {
        return Err(word("not-ready"));
    }
    Ok(case)
}

fn whatsapp_case(case_id: &str) -> Result<(), SupportError> {
    whatsapp_case_in(case_id, &home()?.join(".claude")).map(|_| ())
}

/// The preview of what would be sent. Nothing leaves the Mac; the loop may note that a person asked.
///
/// # Errors
/// A fixed word: see [`WORDS`].
pub async fn preview(case_id: &str) -> Result<SendPreview, SupportError> {
    let args = super::send_args(case_id).map_err(|_| word("bad-input"))?;
    whatsapp_case(case_id)?;
    // The loop saves cases.json: never while an ingest or another send is writing it.
    let _held = reader::INGEST.enter().ok_or_else(|| word("busy"))?;
    let d = run_script(LOOP, args, PREVIEW_TIMEOUT).await?;
    last_json_line(&d.stdout).and_then(|l| parse_preview(&l)).ok_or_else(|| word(refusal_word(&d.stderr)))
}

/// A person's yes to exactly the text with this hash.
///
/// # Errors
/// A fixed word; `changed` when the draft is no longer the one previewed.
pub async fn approve(case_id: &str, hash: &str) -> Result<Approval, SupportError> {
    let args = approve_args(case_id, hash)?;
    whatsapp_case(case_id)?;
    let _held = reader::INGEST.enter().ok_or_else(|| word("busy"))?;
    let d = run_script(LOOP, args, QUICK_TIMEOUT).await?;
    last_json_line(&d.stdout).and_then(|l| parse_approval(&l)).ok_or_else(|| word(refusal_word(&d.stderr)))
}

/// Takes an approval back.
///
/// # Errors
/// A fixed word.
pub async fn cancel(case_id: &str) -> Result<(), SupportError> {
    let args = cancel_args(case_id)?;
    whatsapp_case(case_id)?;
    let _held = reader::INGEST.enter().ok_or_else(|| word("busy"))?;
    let d = run_script(LOOP, args, QUICK_TIMEOUT).await?;
    let done = last_json_line(&d.stdout).and_then(|l| parse_json(&l)).is_some_and(|v| v.get("cancelled").and_then(Value::as_bool) == Some(true));
    if done { Ok(()) } else { Err(word(refusal_word(&d.stderr))) }
}

/// A person looked at the group: lets the case be sent again.
///
/// # Errors
/// A fixed word.
pub async fn clear_unknown(case_id: &str) -> Result<(), SupportError> {
    let args = clear_unknown_args(case_id)?;
    whatsapp_case(case_id)?;
    let _held = reader::INGEST.enter().ok_or_else(|| word("busy"))?;
    let d = run_script(LOOP, args, QUICK_TIMEOUT).await?;
    let done = last_json_line(&d.stdout).and_then(|l| parse_json(&l)).is_some_and(|v| v.get("cleared").and_then(Value::as_bool) == Some(true));
    if done { Ok(()) } else { Err(word(refusal_word(&d.stderr))) }
}

/// What the minute timer runs: `loop.mjs outgoing`, which sends at most one approved reply. The caller holds the shared latch.
///
/// # Errors
/// A fixed word (for the log).
pub async fn run_outgoing() -> Result<String, SupportError> {
    let d = run_script(LOOP, outgoing_args(), OUTGOING_TIMEOUT).await?;
    match last_json_line(&d.stdout).and_then(|l| parse_outgoing(&l)) {
        Some(o) => Ok(o.word().to_owned()),
        None => Err(word(refusal_word(&d.stderr))),
    }
}

/// `<home>/.cache/support/<school>/<dir>/<caseId>.json` read safely: a plain-named school and case, symlinks and `..` resolved
/// inside the support cache, a regular file, not too big. A missing file is `Ok(None)`.
fn private_json_in(school: &str, dir: &str, case_id: &str, home: &Path) -> Result<Option<String>, SupportError> {
    if !valid_id(school) || !valid_id(case_id) {
        return Err(word("bad-input"));
    }
    let file = home.join(".cache/support").join(school).join(dir).join(format!("{case_id}.json"));
    let Ok(real) = file.canonicalize() else { return Ok(None) };
    let root = home.join(".cache/support").canonicalize().map_err(|_| word("not-here"))?;
    if !real.starts_with(&root) {
        return Err(word("bad-input"));
    }
    let meta = fs::metadata(&real).map_err(|_| word("failed"))?;
    if !meta.is_file() || meta.len() > MAX_FILE_BYTES {
        return Ok(None);
    }
    fs::read_to_string(real).map(Some).map_err(|_| word("failed"))
}

/// The name behind a masked tag, from the mask file written on this Mac (`v`, `school` and `caseId` must match); `None` when it is not there.
#[must_use]
pub fn mask_name(mask_text: &str, school: &str, case_id: &str, tag: &str) -> Option<String> {
    let m = parse_json(mask_text)?;
    if m.get("v").and_then(Value::as_u64) != Some(1)
        || m.get("school").and_then(Value::as_str) != Some(school)
        || m.get("caseId").and_then(Value::as_str) != Some(case_id)
    {
        return None;
    }
    plain(m.get("tags")?.get(tag)?.get("value")?.as_str()?, MAX_NAME_CHARS)
}

/// The proposal as the screen shows it, with each person's name looked up on this Mac.
#[must_use]
pub fn fix_view(p: &Proposal, school: &str, case_id: &str, mask_text: Option<&str>) -> FixView {
    let arg = |n: &str| p.args.iter().find(|(k, _)| *k == n).map(|(_, v)| v.clone());
    let people = ["who", "from", "to"]
        .iter()
        .filter_map(|n| {
            let tag = arg(n)?;
            let name = mask_text.and_then(|m| mask_name(m, school, case_id, &tag)).unwrap_or(tag);
            Some(FixPerson { arg: (*n).to_owned(), name })
        })
        .collect();
    FixView { verb: p.verb.to_owned(), people, section_name: arg("section-name"), sections: arg("sections"), role: arg("role") }
}

fn load_fix(case_id: &str) -> Result<Option<Loaded>, SupportError> {
    checked_id(case_id)?;
    let home = home()?;
    let list = fs::read_to_string(home.join(".claude/state/support/cases.json")).map(|t| parse_cases(&t)).unwrap_or_default();
    let Some(case) = list.cases.into_iter().find(|c| c.id == case_id) else { return Ok(None) };
    if !valid_id(&case.school) {
        return Err(word("bad-input"));
    }
    let Some(proposal) = private_json_in(&case.school, "fixes", case_id, &home)?.and_then(|t| parse_proposal(&t)) else { return Ok(None) };
    let mask = private_json_in(&case.school, "masks", case_id, &home).ok().flatten();
    let view = fix_view(&proposal, &case.school, case_id, mask.as_deref());
    Ok(Some(Loaded { school: case.school, proposal, view }))
}

/// The fix proposed for a case, or nothing (no file, an unreadable one, or one that is not exactly a proposal).
///
/// # Errors
/// `bad-input` for a case id that is not one.
pub fn proposal_of(case_id: &str) -> Result<Option<FixView>, SupportError> {
    Ok(load_fix(case_id)?.map(|l| l.view))
}

/// The dry run of the proposed fix: only reads the school database.
///
/// # Errors
/// `no-proposal` when the case has none; otherwise a fixed word.
pub async fn fix_dry(case_id: &str) -> Result<FixDry, SupportError> {
    let loaded = load_fix(case_id)?.ok_or_else(|| word("no-proposal"))?;
    let args = fix_args(&loaded.school, case_id, &loaded.proposal, FixMode::Dry)?;
    let d = run_script("fix.mjs", args, DRY_TIMEOUT).await?;
    let line = last_json_line(&d.stdout).and_then(|l| parse_fix_line(&l)).ok_or_else(|| word("failed"))?;
    // A dry run that says ok but has no plan hash cannot be approved.
    let ok = line.ok && line.hash.is_some();
    Ok(FixDry {
        apply: apply_gate(ok, line.hash.as_deref(), line.window_open, line.live_classes),
        ok,
        refused: if ok { None } else { Some(line.refused.unwrap_or_else(|| "other".to_owned())) },
        fix: loaded.view,
        counts: line.counts,
        sections: line.sections,
        window_open: line.window_open,
        live_classes: line.live_classes,
        hash: line.hash,
    })
}

/// Applies the proposed fix, bound to the hash of the dry run the person saw. `fix.mjs` re-checks the window, live classes and the hash.
///
/// # Errors
/// `no-proposal` when the case has none; otherwise a fixed word.
pub async fn fix_apply(case_id: &str, hash: &str) -> Result<FixApplied, SupportError> {
    let loaded = load_fix(case_id)?.ok_or_else(|| word("no-proposal"))?;
    let args = fix_args(&loaded.school, case_id, &loaded.proposal, FixMode::Apply(hash))?;
    let d = run_script("fix.mjs", args, APPLY_TIMEOUT).await?;
    let line = last_json_line(&d.stdout).and_then(|l| parse_fix_line(&l)).ok_or_else(|| word("failed"))?;
    let applied = line.ok && line.applied;
    Ok(FixApplied { ok: applied, refused: if applied { None } else { Some(line.refused.unwrap_or_else(|| "other".to_owned())) }, pin_stored: applied && line.pin_stored })
}

#[cfg(test)]
#[path = "send_test.rs"]
mod tests;
