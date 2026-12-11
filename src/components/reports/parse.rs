//! The "Report an issue" dialog's issue body, read. Pure: no I/O. The body is written by a stranger, so nothing here is
//! trusted beyond its shape, and the role, host and path that come out are cut down to characters that are safe to show.

use std::fmt::Write as _;

use serde_json::Value;

use super::types::Facts;

/// What the body says.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Parsed {
    pub description: String,
    pub page: Option<String>,
    pub role: Option<String>,
    pub team: bool,
    pub anonymous: bool,
    pub score: Option<i64>,
}

const SCORE_OPEN: &str = "<!-- score-block ";

/// The text before the first `---` line, the `**Page**` and `**Reporter**` lines, and the score block's JSON.
#[must_use]
pub fn parse(body: &str) -> Parsed {
    let mut p = Parsed { anonymous: true, ..Parsed::default() };
    let mut description: Vec<&str> = Vec::new();
    let mut in_head = true;
    for line in body.lines() {
        let t = line.trim();
        if in_head {
            if t == "---" {
                in_head = false;
            } else {
                description.push(line);
            }
            continue;
        }
        if let Some(v) = field(t, "Page") {
            p.page = Some(v.trim_matches('`').trim().to_owned()).filter(|u| !u.is_empty());
        } else if let Some(v) = field(t, "Reporter") {
            reporter(v, &mut p);
        }
    }
    if let Some(json) = score_block(body) {
        p.score = json["score"].as_i64();
        if json["team"].as_bool() == Some(true) {
            p.team = true;
        }
    }
    description.join("\n").trim().clone_into(&mut p.description);
    p
}

/// `**Name**: value` -> value.
fn field<'a>(line: &'a str, name: &str) -> Option<&'a str> {
    let rest = line.strip_prefix("**")?.strip_prefix(name)?.strip_prefix("**")?;
    Some(rest.trim_start().strip_prefix(':')?.trim())
}

/// `anonymous`, `ROLE (id:…)` or `team · ROLE (id:…)`.
fn reporter(v: &str, p: &mut Parsed) {
    let lower = v.to_lowercase();
    if lower.starts_with("anonymous") {
        p.anonymous = true;
        return;
    }
    p.anonymous = false;
    let mut rest = v;
    if let Some((first, after)) = v.split_once('·') {
        if first.trim().eq_ignore_ascii_case("team") {
            p.team = true;
            rest = after;
        }
    } else if lower.starts_with("team") && !lower.starts_with("team_") {
        p.team = true;
    }
    let role: String = rest.trim().chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_').take(32).collect();
    p.role = Some(role.to_uppercase()).filter(|r| !r.is_empty());
}

fn score_block(body: &str) -> Option<Value> {
    let start = body.find(SCORE_OPEN)? + SCORE_OPEN.len();
    let end = body[start..].find("-->")? + start;
    serde_json::from_str(body[start..end].trim()).ok()
}

/// `https://user@Host:8080/a/b?q#h` -> `host` (lowercase, no credentials, no port).
#[must_use]
pub fn host_of(url: &str) -> Option<String> {
    let rest = url.trim().split_once("://")?.1;
    let authority = rest.split(['/', '?', '#']).next()?;
    let host = authority.rsplit('@').next()?;
    let host = host.split(':').next()?.trim_end_matches('.').to_lowercase();
    (!host.is_empty() && host.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')).then_some(host)
}

/// `https://host/ar/students?x=1` -> `/ar/students`.
#[must_use]
pub fn path_of(url: &str) -> Option<String> {
    let rest = url.trim().split_once("://")?.1;
    let after = rest.find('/').map_or("", |i| &rest[i..]);
    let path = after.split(['?', '#']).next().unwrap_or("");
    let path: String = path.chars().filter(|c| !c.is_control()).take(120).collect();
    Some(if path.is_empty() { "/".to_owned() } else { path })
}

/// Whether `host` is `domain` or a subdomain of it.
#[must_use]
pub fn host_in(host: &str, domain: &str) -> bool {
    host == domain || host.strip_suffix(domain).is_some_and(|h| h.ends_with('.'))
}

/// The pages a report may be taken from: the company's own.
#[must_use]
pub fn ours(host: &str) -> bool {
    host_in(host, "balqalam.com") || host_in(host, "databayt.org")
}

/// The facts the verdict rules need.
#[must_use]
pub fn facts_of(p: &Parsed) -> Facts {
    Facts { team: p.team, anonymous: p.anonymous, role: p.role.clone(), host: p.page.as_deref().and_then(host_of) }
}

/// The text a model reads: the words, the page's path and the role. Never an id, a name or the full URL.
#[must_use]
pub fn model_text(p: &Parsed) -> String {
    let words: String = p.description.chars().take(1500).collect();
    let mut out = words;
    if let Some(path) = p.page.as_deref().and_then(path_of) {
        let _ = write!(out, "\n\nPage: {path}");
    }
    if let Some(role) = &p.role {
        let _ = write!(out, "\nRole: {role}");
    }
    out
}
