use std::path::{Path, PathBuf};

use super::{
    SupportError,
    send_config::{FIX_VERBS, WORDS},
    send_types::{FixMode, Proposal},
    valid_id,
};

pub(super) fn word(w: &str) -> SupportError {
    debug_assert!(WORDS.contains(&w), "{w} is not an error word");
    SupportError::Bad(w.to_owned())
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

pub(super) fn checked_id(case_id: &str) -> Result<(), SupportError> {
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
// Attachments: `send.mjs <school> --attach <file>`
// ---------------------------------------------------------------------------------------------

/// The file kinds `send.mjs --attach` takes.
pub(super) const ATTACH_EXTS: [&str; 5] = ["mp4", "png", "jpg", "jpeg", "pdf"];

/// An attachment's real path: it exists, is a file of an allowed kind, and lies under `~/media/hogwarts/` or
/// `~/.cache/support/<school>/attach/` (symlinks and `..` are resolved first, so neither can lead out).
///
/// # Errors
/// `bad-input` for a school that is not a plain name, a path that is not absolute, missing, of another kind or outside both folders.
pub fn attach_path_in(school: &str, file: &str, home: &Path) -> Result<PathBuf, SupportError> {
    if !valid_id(school) || file.is_empty() || file.len() > 1024 || file.chars().any(char::is_control) || !Path::new(file).is_absolute() {
        return Err(word("bad-input"));
    }
    let real = Path::new(file).canonicalize().map_err(|_| word("bad-input"))?;
    let kind_ok = real.extension().and_then(|e| e.to_str()).is_some_and(|e| ATTACH_EXTS.contains(&e.to_ascii_lowercase().as_str()));
    let roots = [home.join("media/hogwarts"), home.join(".cache/support").join(school).join("attach")];
    let inside = roots.iter().filter_map(|r| r.canonicalize().ok()).any(|r| real.starts_with(r));
    if real.is_file() && kind_ok && inside { Ok(real) } else { Err(word("bad-input")) }
}

/// `send.mjs <school> --attach <file> [--check] [--case <id>]`, with the file checked by [`attach_path_in`]. `--auto` is never passed: only
/// the loop sends on its own.
///
/// # Errors
/// On a school, case id or file outside the allowlist.
pub fn attach_args(school: &str, file: &str, check: bool, case_id: Option<&str>, home: &Path) -> Result<Vec<String>, SupportError> {
    let real = attach_path_in(school, file, home)?;
    let mut args = vec![school.to_owned(), "--attach".to_owned(), real.display().to_string()];
    if check {
        args.push("--check".to_owned());
    }
    if let Some(id) = case_id {
        checked_id(id)?;
        args.extend(["--case".to_owned(), id.to_owned()]);
    }
    Ok(args)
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

pub(super) fn required_args(verb: &str) -> &'static [&'static str] {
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
