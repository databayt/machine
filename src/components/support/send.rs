//! support/send — real Send and Apply for the Support desk.
//!
//! **Send** (the `WhatsApp` door only): a preview of the exact text, a person's yes bound to that text's hash, and the minute timer
//! that lets kun's `loop.mjs outgoing` send one approved reply once the Mac is free. **Apply**: the dry run and the apply of one
//! fix the loop proposed, read from `~/.cache/support/<school>/fixes/<caseId>.json` by Rust itself, so the web view can never
//! invent a verb. Every argument is checked here and passed as one argv entry, never through a shell. An error that reaches the
//! screen is one fixed word (see [`WORDS`]), never the script's message, stderr or a detail.

use std::{fs, path::Path, time::Duration};

use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

use super::{LOOP, SupportError, env_dirs, exec, last_json_line, node, parse_cases, parse_json, reader, script, valid_id};

/// A preview runs `send.mjs --check` (up to its own 120 s limit).
const PREVIEW_TIMEOUT: Duration = Duration::from_secs(150);
/// Approve, take back and clear only touch two small files.
const QUICK_TIMEOUT: Duration = Duration::from_mins(1);
/// `outgoing` spawns `send --go` (180 s): never cut a press short.
const OUTGOING_TIMEOUT: Duration = Duration::from_mins(4);
/// The dry run reads the school database.
const DRY_TIMEOUT: Duration = Duration::from_mins(2);
/// Apply: the write, and for `first-login` a 120 s child.
const APPLY_TIMEOUT: Duration = Duration::from_mins(4);
/// The biggest proposal or mask the app reads, in bytes.
const MAX_FILE_BYTES: u64 = 256 * 1024;
/// The biggest draft text a preview carries to the screen, in characters.
const MAX_PREVIEW_CHARS: usize = 4000;
/// The longest name or chat title shown, in characters.
const MAX_NAME_CHARS: usize = 80;

/// The words an error to the screen can be. The web view maps each to a sentence; anything else reads as `failed`.
pub const WORDS: [&str; 10] =
    ["bad-input", "not-here", "not-ready", "busy", "changed", "unknown-send", "refused", "timeout", "failed", "no-proposal"];

/// Why `send.mjs --check` may refuse (its `REASONS`), plus `other` for a word this app does not know.
pub const CHECK_REASONS: [&str; 29] = [
    "no-school", "no-text-file", "no-reply-chat", "read-only-chat", "empty-text", "too-long", "unfilled-tag", "pin-like", "db-error",
    "no-chat-title", "duplicate-title", "lock-held", "locked", "user-active", "not-running", "cannot-read-title", "cannot-read-composer",
    "wrong-chat-open", "cannot-open-chat", "composer-not-empty", "title-changed", "fill-failed", "composer-mismatch", "submit-failed",
    "row-not-confirmed", "wrong-chat", "no-access", "no-result", "other",
];

/// Why a send ended unknown or is in flight (`sendUnknown.reason`): the check reasons plus `in-flight`.
const IN_FLIGHT: &str = "in-flight";

/// The fix verbs, as `fix.mjs` names them.
pub const FIX_VERBS: [&str; 4] = ["place-student", "move-classes", "set-role", "first-login"];

/// What `fix.mjs` may refuse with (its `REFUSALS`); `other` for a word this app does not know.
pub const FIX_REFUSALS: [&str; 34] = [
    "bad-args", "unknown-school", "unknown-verb", "no-mask", "unknown-tag", "wrong-kind", "not-found", "ambiguous", "window-closed", "live-class",
    "need-expect", "hash-mismatch", "rolled-back", "backup-failed", "db-error", "no-grade", "already-placed", "grade-has-no-section",
    "needs-section", "section-not-in-grade", "same-teacher", "target-inactive", "section-not-found", "nothing-to-move", "splits-combined-class",
    "clash", "role-not-supported", "already-that-role", "suspended", "no-login", "already-has-login", "inactive", "issue-login-failed", "other",
];

fn word(w: &str) -> SupportError {
    debug_assert!(WORDS.contains(&w), "{w} is not an error word");
    SupportError::Bad(w.to_owned())
}

// ---------------------------------------------------------------------------------------------
// What the person sees of a send: the state in cases-meta.json
// ---------------------------------------------------------------------------------------------

/// One case's send state, from `cases-meta.json` (only a case with an approval or an unknown send has a row).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct SendMeta {
    pub case_id: String,
    /// A person approved the exact text; it goes out when the Mac is free.
    pub approved: bool,
    pub approved_at: Option<String>,
    /// `in-flight` while a send is pressing, else the reason it ended unknown (a fixed word).
    pub unknown: Option<String>,
    /// When that unknown/in-flight mark was written.
    pub unknown_at: Option<String>,
}

fn text(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(Value::as_str).filter(|s| !s.is_empty() && s.len() <= 64).map(str::to_owned)
}

/// `cases-meta.json`: `{ "<caseId>": { approved: {hash, at}, sendUnknown: {reason, at, ...}, ... } }`. A case with neither is left out; a wrong
/// shape is nothing. Only fixed words and times come out: never the hash, `note` or `detail`.
#[must_use]
pub fn parse_meta(text_in: &str) -> Vec<SendMeta> {
    let Some(root) = parse_json(text_in) else { return Vec::new() };
    root.as_object()
        .into_iter()
        .flatten()
        .filter(|(id, m)| valid_id(id) && m.is_object())
        .filter_map(|(id, m)| {
            let approved = m.get("approved").filter(|a| a.is_object());
            let unknown = m.get("sendUnknown").filter(|u| u.is_object());
            if approved.is_none() && unknown.is_none() {
                return None;
            }
            Some(SendMeta {
                case_id: id.clone(),
                approved: approved.is_some(),
                approved_at: approved.and_then(|a| text(a, "at")),
                unknown: unknown.map(|u| {
                    text(u, "reason").filter(|r| r == IN_FLIGHT || CHECK_REASONS.contains(&r.as_str())).unwrap_or_else(|| "other".to_owned())
                }),
                unknown_at: unknown.and_then(|u| text(u, "at")),
            })
        })
        .collect()
}

/// `<claude>/state/support/cases-meta.json`; none yet is nothing.
#[must_use]
pub fn read_sends(claude: &Path) -> Vec<SendMeta> {
    fs::read_to_string(claude.join("state/support/cases-meta.json")).map(|t| parse_meta(&t)).unwrap_or_default()
}

/// Whether any case has an approved reply waiting: the minute timer's only reason to run.
#[must_use]
pub fn has_approved(meta_text: &str) -> bool {
    parse_meta(meta_text).iter().any(|m| m.approved)
}

// ---------------------------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------------------------

/// A sha-256 as 64 lowercase hex digits (the send preview's hash).
#[must_use]
pub fn valid_send_hash(h: &str) -> bool {
    h.len() == 64 && h.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// A plan hash as 16 lowercase hex digits (`fix.mjs`'s).
#[must_use]
pub fn valid_fix_hash(h: &str) -> bool {
    h.len() == 16 && h.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn checked_id(case_id: &str) -> Result<(), SupportError> {
    if valid_id(case_id) { Ok(()) } else { Err(word("bad-input")) }
}

/// `loop.mjs send <caseId> --approve --expect <hash>`.
///
/// # Errors
/// On an id that is not a case id or a hash that is not 64 lowercase hex digits.
pub fn approve_args(case_id: &str, hash: &str) -> Result<Vec<String>, SupportError> {
    checked_id(case_id)?;
    if !valid_send_hash(hash) {
        return Err(word("bad-input"));
    }
    Ok(["send", case_id, "--approve", "--expect", hash].map(str::to_owned).to_vec())
}

/// `loop.mjs send <caseId> --cancel` (takes an approval back).
///
/// # Errors
/// On an id that is not a case id.
pub fn cancel_args(case_id: &str) -> Result<Vec<String>, SupportError> {
    checked_id(case_id)?;
    Ok(["send", case_id, "--cancel"].map(str::to_owned).to_vec())
}

/// `loop.mjs send <caseId> --clear-unknown` (a person looked at the group).
///
/// # Errors
/// On an id that is not a case id.
pub fn clear_unknown_args(case_id: &str) -> Result<Vec<String>, SupportError> {
    checked_id(case_id)?;
    Ok(["send", case_id, "--clear-unknown"].map(str::to_owned).to_vec())
}

/// `loop.mjs outgoing`.
#[must_use]
pub fn outgoing_args() -> Vec<String> {
    vec!["outgoing".to_owned()]
}

/// A refusal's exit-2 stderr as one fixed word, so no message text reaches the screen.
#[must_use]
pub fn refusal_word(stderr: &str) -> &'static str {
    if stderr.contains("hash mismatch") {
        "changed"
    } else if stderr.contains("ended unknown") {
        "unknown-send"
    } else if stderr.contains("nothing to send") || stderr.contains("draft is missing") {
        "not-ready"
    } else {
        "refused"
    }
}

// ---------------------------------------------------------------------------------------------
// The preview and the approval
// ---------------------------------------------------------------------------------------------

/// What `loop.mjs send <case>` shows before anything is sent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct SendPreview {
    /// The exact text that will go out.
    pub text: String,
    /// The title of the chat it goes to (as `WhatsApp` names it); missing when the check could not find it.
    pub chat_title: Option<String>,
    /// Every check passed right now.
    pub ready: bool,
    /// Why a check refused: a word of [`CHECK_REASONS`]. `user-active` is normal while a person sits at the Mac.
    pub reason: Option<String>,
    /// sha-256 of the text; the approval is bound to it.
    pub hash: String,
}

/// Control characters and direction marks out, trimmed, cut to `max` characters; empty is none.
fn plain(s: &str, max: usize) -> Option<String> {
    let marks = |c: char| matches!(c, '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}' | '\u{061c}' | '\u{feff}');
    let t: String = s.chars().filter(|c| !c.is_control() && !marks(*c)).take(max).collect();
    let t = t.trim().to_owned();
    (!t.is_empty()).then_some(t)
}

/// The preview line; `None` for anything that is not one (the caller turns that into a word).
#[must_use]
pub fn parse_preview(line: &str) -> Option<SendPreview> {
    let v = parse_json(line)?;
    if v.get("preview").and_then(Value::as_bool) != Some(true) {
        return None;
    }
    let body = v.get("text").and_then(Value::as_str).filter(|t| !t.trim().is_empty() && t.chars().count() <= MAX_PREVIEW_CHARS)?;
    let hash = v.get("hash").and_then(Value::as_str).filter(|h| valid_send_hash(h))?;
    let check = v.get("check").filter(|c| c.is_object());
    let ready = check.and_then(|c| c.get("ok")).and_then(Value::as_bool).unwrap_or(false);
    let reason = if ready {
        None
    } else {
        Some(
            check
                .and_then(|c| c.get("reason"))
                .and_then(Value::as_str)
                .filter(|r| CHECK_REASONS.contains(r))
                .unwrap_or("other")
                .to_owned(),
        )
    };
    Some(SendPreview {
        text: body.trim().to_owned(),
        chat_title: v.get("chatTitle").and_then(Value::as_str).and_then(|t| plain(t, MAX_NAME_CHARS)),
        ready,
        reason,
        hash: hash.to_owned(),
    })
}

/// `{approved:true, expiresAt}` after an approval.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Approval {
    pub expires_at: Option<String>,
}

/// The approval line; `None` when the loop did not say `approved`.
#[must_use]
pub fn parse_approval(line: &str) -> Option<Approval> {
    let v = parse_json(line)?;
    (v.get("approved").and_then(Value::as_bool) == Some(true)).then(|| Approval { expires_at: text(&v, "expiresAt") })
}

/// What one `outgoing` run did, as a word for the log.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outgoing {
    /// Nothing was approved.
    Idle,
    /// One reply went out (and was confirmed).
    Sent,
    /// The Mac is not free yet: the reply stays approved.
    Waiting,
    /// The send ended unknown: a person must look at the group.
    Unknown,
}

impl Outgoing {
    #[must_use]
    pub const fn word(self) -> &'static str {
        match self {
            Self::Idle => "idle",
            Self::Sent => "sent",
            Self::Waiting => "waiting",
            Self::Unknown => "unknown",
        }
    }
}

/// The `outgoing` line: `{outgoing:true, waiting:0}` or `{outgoing:true, case, sent:true|false|"unknown", reason}`.
#[must_use]
pub fn parse_outgoing(line: &str) -> Option<Outgoing> {
    let v = parse_json(line)?;
    if v.get("outgoing").and_then(Value::as_bool) != Some(true) {
        return None;
    }
    if v.get("case").is_none() {
        return Some(Outgoing::Idle);
    }
    Some(match v.get("sent") {
        Some(Value::Bool(true)) => Outgoing::Sent,
        Some(Value::String(s)) if s == "unknown" => Outgoing::Unknown,
        _ => Outgoing::Waiting,
    })
}

// ---------------------------------------------------------------------------------------------
// Running: the same no-shell run as the rest of the desk, errors as words
// ---------------------------------------------------------------------------------------------

struct Ran {
    stdout: String,
    stderr: String,
}

async fn run_script(name: &str, args: Vec<String>, timeout: Duration) -> Result<Ran, SupportError> {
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

// ---------------------------------------------------------------------------------------------
// Apply: the proposal, its arguments, the dry run
// ---------------------------------------------------------------------------------------------

/// The argument names a verb may carry, in the order they are passed.
#[must_use]
pub fn allowed_args(verb: &str) -> &'static [&'static str] {
    match verb {
        "place-student" => &["who", "section", "section-name"],
        "move-classes" => &["from", "to", "sections"],
        "set-role" => &["who", "role"],
        "first-login" => &["who"],
        _ => &[],
    }
}

fn required_args(verb: &str) -> &'static [&'static str] {
    match verb {
        "place-student" | "first-login" => &["who"],
        "move-classes" => &["from", "to", "sections"],
        "set-role" => &["who", "role"],
        _ => &[],
    }
}

/// `[STUDENT_1]`, `[TEACHER_2]`, `[GUARDIAN_3]` or `[PERSON_4]`: a masked person, never a name.
#[must_use]
pub fn valid_tag(s: &str) -> bool {
    let Some(inner) = s.strip_prefix('[').and_then(|r| r.strip_suffix(']')) else { return false };
    let Some((kind, n)) = inner.split_once('_') else { return false };
    ["STUDENT", "TEACHER", "GUARDIAN", "PERSON"].contains(&kind) && (1..=6).contains(&n.len()) && n.bytes().all(|b| b.is_ascii_digit())
}

fn valid_section_id(s: &str) -> bool {
    (1..=64).contains(&s.len()) && s.starts_with(|c: char| c.is_ascii_alphanumeric()) && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-'))
}

/// A section's name as typed in the school (Arabic or Latin): letters, digits, `_` `-` `.` and single spaces, starting with a letter or digit.
fn valid_section_name(s: &str) -> bool {
    s.chars().count() <= 40
        && s.starts_with(char::is_alphanumeric)
        && !s.ends_with(' ')
        && !s.contains("  ")
        && s.chars().all(|c| c.is_alphanumeric() || matches!(c, '_' | '-' | '.' | ' '))
}

fn valid_section_token(s: &str) -> bool {
    s != "apply" && (valid_section_id(s) || valid_section_name(s))
}

/// One argument's value for one name; the allowlist for what `fix.mjs` is ever handed.
#[must_use]
pub fn valid_arg(name: &str, value: &str) -> bool {
    match name {
        "who" | "from" | "to" => valid_tag(value),
        "role" => matches!(value, "ADMIN" | "TEACHER"),
        "section" => valid_section_token(value) && valid_section_id(value),
        "section-name" => valid_section_token(value),
        "sections" => {
            value == "all" || ((1..=20).contains(&value.split(',').count()) && value.len() <= 200 && value.split(',').all(valid_section_token))
        }
        _ => false,
    }
}

/// A fix the loop proposed, checked: a verb from the fixed list and only its own arguments, in order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Proposal {
    pub verb: &'static str,
    pub args: Vec<(&'static str, String)>,
}

/// `<school>/fixes/<caseId>.json` = `{"v":1,"playbook","verb","args":{…},"finding"}`; anything that is not exactly that is no proposal.
#[must_use]
pub fn parse_proposal(text_in: &str) -> Option<Proposal> {
    let v = parse_json(text_in)?;
    if v.get("v").and_then(Value::as_u64) != Some(1) {
        return None;
    }
    let verb = *FIX_VERBS.iter().find(|x| Some(**x) == v.get("verb").and_then(Value::as_str))?;
    let given = v.get("args").and_then(Value::as_object)?;
    let allowed = allowed_args(verb);
    if given.keys().any(|k| !allowed.contains(&k.as_str())) {
        return None;
    }
    let mut args = Vec::new();
    for name in allowed {
        if let Some(value) = given.get(*name) {
            let value = value.as_str()?;
            if !valid_arg(name, value) {
                return None;
            }
            args.push((*name, value.to_owned()));
        }
    }
    if required_args(verb).iter().any(|r| !args.iter().any(|(n, _)| n == r)) {
        return None;
    }
    if args.iter().any(|(n, _)| *n == "section") && args.iter().any(|(n, _)| *n == "section-name") {
        return None;
    }
    Some(Proposal { verb, args })
}

/// Whether the fix is only looked at or really done.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FixMode<'a> {
    Dry,
    Apply(&'a str),
}

/// `fix.mjs <school> <verb> --case <id> --<arg> <value> … [apply --expect <hash>]`, every value checked again.
///
/// # Errors
/// On a school or case id that is not a plain name, a value outside its allowlist, or a hash that is not 16 hex digits.
pub fn fix_args(school: &str, case_id: &str, p: &Proposal, mode: FixMode) -> Result<Vec<String>, SupportError> {
    if !valid_id(school) || !valid_id(case_id) || !FIX_VERBS.contains(&p.verb) {
        return Err(word("bad-input"));
    }
    let mut args = vec![school.to_owned(), p.verb.to_owned(), "--case".to_owned(), case_id.to_owned()];
    for (name, value) in &p.args {
        if !allowed_args(p.verb).contains(name) || !valid_arg(name, value) {
            return Err(word("bad-input"));
        }
        args.push(format!("--{name}"));
        args.push(value.clone());
    }
    if let FixMode::Apply(hash) = mode {
        if !valid_fix_hash(hash) {
            return Err(word("bad-input"));
        }
        args.extend(["apply".to_owned(), "--expect".to_owned(), hash.to_owned()]);
    }
    Ok(args)
}

/// A person in a proposal, by the name this Mac has for the tag (the tag itself when it has none).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
pub struct FixPerson {
    /// `who`, `from` or `to`.
    pub arg: String,
    pub name: String,
}

/// What a proposed fix is, in words the screen can say. Never an id.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct FixView {
    pub verb: String,
    pub people: Vec<FixPerson>,
    /// The section's name (never its id).
    pub section_name: Option<String>,
    /// `all`, or the sections' names/ids as the playbook wrote them.
    pub sections: Option<String>,
    pub role: Option<String>,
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

/// Everything a fix command needs about a case: its school, the proposal, and the view of it.
struct Loaded {
    school: String,
    proposal: Proposal,
    view: FixView,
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

/// One count of a dry run (`timetables`, `students`, …).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
pub struct FixCount {
    pub name: String,
    pub n: u32,
}

/// The dry run (or a refusal of it): what would change, and whether it may run now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct FixDry {
    /// The dry run worked and has a plan hash to approve.
    pub ok: bool,
    /// A word of [`FIX_REFUSALS`] when it did not.
    pub refused: Option<String>,
    pub fix: FixView,
    pub counts: Vec<FixCount>,
    /// How many sections the grade has (a `place-student` fact), when it said.
    pub sections: Option<u32>,
    /// The school's quiet hours are over: production may be written.
    pub window_open: bool,
    /// Non-practice classes live right now.
    pub live_classes: u32,
    /// The plan's hash: `apply` is bound to exactly it.
    pub hash: Option<String>,
}

/// The result of an apply.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct FixApplied {
    pub ok: bool,
    pub refused: Option<String>,
    /// `first-login`: the PIN is saved in the private folder on this Mac (never shown, never read by the app).
    pub pin_stored: bool,
}

/// What a `fix.mjs` JSON line says, reduced to what the screen needs.
#[derive(Debug, Clone, PartialEq, Eq)]
#[allow(clippy::struct_excessive_bools)] // one flag per key the script prints
pub struct FixLine {
    pub ok: bool,
    pub applied: bool,
    pub refused: Option<String>,
    pub counts: Vec<FixCount>,
    pub sections: Option<u32>,
    pub window_open: bool,
    pub live_classes: u32,
    pub hash: Option<String>,
    pub pin_stored: bool,
}

fn small_count(v: &Value, key: &str) -> Option<u32> {
    v.get(key).and_then(Value::as_u64).and_then(|n| u32::try_from(n).ok())
}

/// The one line `fix.mjs` prints. The refusal is read from `refused` (not `error`/`reason`) and kept only if it is a known word.
#[must_use]
pub fn parse_fix_line(line: &str) -> Option<FixLine> {
    let v = parse_json(line)?;
    let ok = v.get("ok").and_then(Value::as_bool)?;
    let refused = (!ok).then(|| v.get("refused").and_then(Value::as_str).filter(|r| FIX_REFUSALS.contains(r)).unwrap_or("other").to_owned());
    let mut counts: Vec<FixCount> = v
        .get("counts")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(k, _)| (1..=24).contains(&k.len()) && k.chars().all(|c| c.is_ascii_alphabetic()))
        .filter_map(|(k, n)| Some(FixCount { name: k.clone(), n: u32::try_from(n.as_u64()?).ok()? }))
        .collect();
    counts.sort_by(|a, b| a.name.cmp(&b.name));
    Some(FixLine {
        ok,
        applied: v.get("applied").and_then(Value::as_bool).unwrap_or(false),
        refused,
        counts,
        sections: small_count(&v, "sectionsInGrade").or_else(|| small_count(&v, "sections")),
        window_open: v.get("windowOpen").and_then(Value::as_bool).unwrap_or(false),
        live_classes: small_count(&v, "liveClasses").unwrap_or(0),
        hash: v.get("hash").and_then(Value::as_str).filter(|h| valid_fix_hash(h)).map(str::to_owned),
        pin_stored: v.get("pinStored").and_then(Value::as_str).is_some_and(|s| s == "private-pins-folder"),
    })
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
