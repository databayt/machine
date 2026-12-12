//! Writing a fact: validate, find what it matches, decide, write the file, index it.
//!
//! The decision is rule-based: an identical fact anywhere is a `Noop`; a fact that matches a file of this computer
//! (same slug, or a title that shares at least 80% of its words) is an `Update`, or a `Supersede` when the writer
//! says it replaces it; anything else is an `Add`. Only files of the folder being written (`me`, or the shared `team`
//! folder) are ever rewritten: a match with an imported or org file is not a neighbour, because those files are
//! read-only. A `team` fact is a note in the synced notes folder, so its file name must also pass the notes path rule.

use std::{fs, path::{Path, PathBuf}};

use regex::Regex;

use crate::notes::store::check_path;

use super::{
    KINDS, MAX_BODY, MAX_SLUG, MAX_TITLE, MemoryError, valid_slug,
    sources::TEAM_FOLDER,
    files::{append_update, content_hash, free_path, full_body, render, set_front, write_atomic, ymd},
    normalize::{fold, terms},
    recall::match_expr,
    store::Store,
    types::{Candidate, Decision, MemoryRow},
};

/// The title overlap that makes two facts one.
pub(super) const SAME_TITLE: f64 = 0.8;

/// Why a text must not be stored, or `None`: keys, tokens and passwords stay out of a memory that is copied around.
#[must_use]
pub fn secret_reason(text: &str) -> Option<&'static str> {
    // The patterns are literals; a failure to build one only turns that check off.
    let rules: [(&str, &str); 6] = [
        (r"sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}", "this looks like an API key, so it is not stored"),
        (r"-----BEGIN [A-Z ]*PRIVATE KEY-----", "this holds a private key, so it is not stored"),
        (r"eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}", "this looks like a login token, so it is not stored"),
        (r"(?i)\b(postgres(ql)?|mysql|mongodb(\+srv)?|redis)://[^\s:@]+:[^\s@]+@", "this holds a database login, so it is not stored"),
        (r#"(?i)\b(pass(word|wd)?|secret|token|api[_ -]?key|key)\s*[:=]\s*["']?[A-Za-z0-9+/_=-]{32,}"#, "this holds a long key or token, so it is not stored"),
        (r"(?i)\b(pass(word|wd)?|secret|token|api[_ -]?key|pin)\s*[:=]\s*\S*\d\S*", "this holds a password, PIN or token, so it is not stored"),
    ];
    rules.iter().find(|(p, _)| Regex::new(p).is_ok_and(|r| r.is_match(text))).map(|(_, why)| *why)
}

/// The candidate with its fields trimmed, or the rule it breaks.
///
/// # Errors
/// When a field breaks a limit, or the text looks like a secret.
pub fn checked(c: &Candidate) -> Result<Candidate, MemoryError> {
    let trim = |s: &Option<String>| s.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(str::to_owned);
    let out = Candidate {
        title: c.title.trim().to_owned(),
        slug: c.slug.trim().to_owned(),
        kind: c.kind.trim().to_owned(),
        body: c.body.trim().to_owned(),
        why: trim(&c.why),
        how: trim(&c.how),
        dept: trim(&c.dept),
        importance: c.importance,
        supersede: c.supersede,
        scope: match c.scope.as_deref().map(str::trim) {
            None | Some("" | "me") => None,
            Some("team") => Some("team".to_owned()),
            Some(_) => return Err(MemoryError::Invalid("only a me or team fact can be written here")),
        },
    };
    if out.title.is_empty() || out.title.chars().count() > MAX_TITLE {
        return Err(MemoryError::Invalid("the title must be 1 to 120 characters"));
    }
    if !valid_slug(&out.slug) || out.slug.len() > MAX_SLUG {
        return Err(MemoryError::Invalid("the slug must be kebab-case, at most 64 characters"));
    }
    if !KINDS.contains(&out.kind.as_str()) {
        return Err(MemoryError::Invalid("the type must be user, feedback, project or reference"));
    }
    let long = |s: &Option<String>| s.as_deref().is_some_and(|s| s.chars().count() > MAX_BODY);
    if out.body.is_empty() || out.body.chars().count() > MAX_BODY || long(&out.why) || long(&out.how) {
        return Err(MemoryError::Invalid("the fact must be 1 to 8192 characters"));
    }
    if out.dept.as_deref().is_some_and(|d| !crate::pack::valid_name(d)) {
        return Err(MemoryError::Invalid("that department name is not valid"));
    }
    if out.importance.is_some_and(|n| !(1..=5).contains(&n)) {
        return Err(MemoryError::Invalid("the importance must be 1 to 5"));
    }
    let all = [out.title.as_str(), &out.body, out.why.as_deref().unwrap_or(""), out.how.as_deref().unwrap_or("")].join("\n");
    if let Some(why) = secret_reason(&all) {
        return Err(MemoryError::Invalid(why));
    }
    Ok(out)
}

/// Whether `row` is a file this program may rewrite: it is of `scope` and its file sits in `dir`.
fn writable(row: &MemoryRow, scope: &str, dir: &Path) -> bool {
    row.scope == scope && row.source.as_deref().is_some_and(|s| Path::new(s).parent() == Some(dir))
}

/// Shared words over all words, of two titles.
#[allow(clippy::cast_precision_loss, reason = "a title has a handful of words")]
pub(super) fn overlap(a: &str, b: &str) -> f64 {
    let (a, b) = (terms(a), terms(b));
    let shared = a.iter().filter(|w| b.contains(w)).count();
    let all = a.len() + b.len() - shared;
    if all == 0 { 0.0 } else { shared as f64 / all as f64 }
}

/// The open file of `scope` in `dir` a candidate is about, if any.
fn neighbour(store: &Store, scope: &str, dir: &Path, c: &Candidate) -> Result<Option<MemoryRow>, MemoryError> {
    if let Some(row) = store.by_slug(scope, &c.slug)?.filter(|r| writable(r, scope, dir)) {
        return Ok(Some(row));
    }
    let Some(expr) = match_expr(&c.title) else { return Ok(None) };
    for (id, _) in store.search(&expr, 10)? {
        if let Some(row) = store.row(id)?.filter(|r| r.valid_to.is_none() && writable(r, scope, dir) && overlap(&r.title, &c.title) >= SAME_TITLE) {
            return Ok(Some(row));
        }
    }
    Ok(None)
}

/// The file a new fact goes to: `<dir>/<slug>.md`. A team file must be a valid note path under `memory/`; the slug is
/// already kebab-case ASCII, so this holds unless a rule changes, and then the name falls back to the content hash.
fn target(scope: &str, dir: &Path, c: &Candidate, hash: &str) -> Result<PathBuf, MemoryError> {
    let path = free_path(dir, &c.slug);
    if scope != "team" {
        return Ok(path);
    }
    let rel = |p: &Path| format!("{TEAM_FOLDER}/{}", p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default());
    if check_path(&rel(&path)).is_ok() {
        return Ok(path);
    }
    let safe = free_path(dir, &format!("fact-{}", hash.chars().take(12).collect::<String>()));
    check_path(&rel(&safe)).map_err(|_| MemoryError::Invalid("that fact cannot be given a file name the shared notes allow"))?;
    Ok(safe)
}

/// A new fact's file, indexed. Returns the new row's id.
fn add(store: &Store, scope: &str, dir: &Path, c: &Candidate, hash: &str) -> Result<i64, MemoryError> {
    let path = target(scope, dir, c, hash)?;
    let text = render(&c.title, &c.kind, c.dept.as_deref(), c.importance.unwrap_or(3), &c.body, c.why.as_deref(), c.how.as_deref());
    write_atomic(&path, &text)?;
    store.index_file(&path, scope)
}

/// Remembers `c` on this computer (scope `me`) and says what it did. Org facts do not come through here: they are
/// proposed to kun and arrive by `reindex` once accepted. A team fact goes through [`write_in`].
///
/// # Errors
/// When the fact breaks a rule or a file or the index cannot be written.
pub fn write(store: &Store, me_dir: &Path, c: &Candidate, now: i64) -> Result<Decision, MemoryError> {
    write_in(store, me_dir, "me", c, now)
}

/// Remembers `c` in `dir` as a fact of `scope` (`me`, or `team` for the shared notes folder's `memory/`), the
/// candidate's own scope notwithstanding: the caller decides where it lands. A team fact leaves the computer with the
/// notes sync, so it passes the same secret refusal as every write and its file name the notes path rule.
///
/// # Errors
/// When the fact breaks a rule or a file or the index cannot be written.
pub fn write_in(store: &Store, dir: &Path, scope: &str, c: &Candidate, now: i64) -> Result<Decision, MemoryError> {
    let c = checked(c)?;
    let hash = content_hash(&c.title, &full_body(&c.body, c.why.as_deref(), c.how.as_deref()));
    // A fact of this computer is a duplicate of a fact anywhere; a team fact only of another team fact, or the
    // team would never get the fact a person already keeps for themselves.
    if let Some(same) = store.by_hash(&hash)?.filter(|r| scope != "team" || r.scope == "team") {
        return Ok(Decision::Noop { id: same.id });
    }
    let Some(old) = neighbour(store, scope, dir, &c)? else {
        return Ok(Decision::Add { id: add(store, scope, dir, &c, &hash)? });
    };
    let old_path = Path::new(old.source.as_deref().unwrap_or_default()).to_path_buf();
    let old_text = fs::read_to_string(&old_path)?;
    if !c.supersede {
        let said = fold(&c.body);
        if !said.is_empty() && fold(&old_text).contains(&said) {
            return Ok(Decision::Noop { id: old.id });
        }
        write_atomic(&old_path, &append_update(&old_text, &ymd(now), &c.body, c.why.as_deref(), c.how.as_deref()))?;
        store.reload(old.id)?;
        return Ok(Decision::Update { id: old.id });
    }
    // The old file is closed in place, or moved aside when the new fact takes its name.
    let closed = set_front(&set_front(&old_text, "valid_to", &now.to_string()), "superseded_by", &c.slug);
    let takes_name = old_path == dir.join(format!("{}.md", c.slug));
    let archive = if takes_name { free_path(dir, &format!("{}.{}", c.slug, ymd(now))) } else { old_path.clone() };
    write_atomic(&archive, &closed)?;
    if archive != old_path {
        fs::remove_file(&old_path)?;
    }
    let id = add(store, scope, dir, &c, &hash)?;
    store.close(old.id, now, Some(id), Some(&archive.display().to_string()))?;
    Ok(Decision::Supersede { id, old: old.id })
}

#[cfg(test)]
#[path = "write_test.rs"]
mod tests;
