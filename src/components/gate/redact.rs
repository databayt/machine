//! Redaction: secrets never leave this computer.
//!
//! Two entry points, because two places need two shapes:
//! - [`redact`] — free text (a prompt) → the text with every credential replaced by `[redacted]`, and
//!   how many were replaced. Used before a prompt is uploaded. Emails and phone numbers are NOT touched.
//! - [`redact_summary`] — the older, blunter pass for one-line summaries (`claude mcp list`): `KEY=…`
//!   pairs and long token-looking words. Lifted unchanged from `config/mcp.rs`, which calls it.
//!
//! No regex crate: every scanner is a small hand-written loop over bytes. Cut points are always ASCII
//! bytes or the ends of the text, so slicing never splits a UTF-8 character.

/// What replaces a secret.
pub const MASK: &str = "[redacted]";

// ---- the legacy summary pass (moved verbatim from config/mcp.rs) ---------------------------------

/// Whether a word could be a credential: long and mixed, or after a `Bearer`/`key=`.
fn secret_like(word: &str) -> bool {
    let w = word.trim_matches(|c: char| !c.is_ascii_alphanumeric());
    w.len() >= 24
        && w.chars().any(|c| c.is_ascii_digit())
        && w.chars().any(|c| c.is_ascii_alphabetic())
        && !w.contains('/')
}

/// Takes secrets out of a summary line: `KEY=value` pairs and long token-looking words.
#[must_use]
pub fn redact_summary(text: &str) -> String {
    text.split(' ')
        .map(|w| {
            if let Some((k, _)) = w.split_once('=') {
                let lower = k.to_ascii_lowercase();
                if ["key", "token", "secret", "password", "auth"]
                    .iter()
                    .any(|s| lower.contains(s))
                {
                    return format!("{k}=…");
                }
            }
            if secret_like(w) {
                "…".to_owned()
            } else {
                w.to_owned()
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

// ---- the prompt pass -----------------------------------------------------------------------------

/// Replaces every credential in `text` with `[redacted]`. Returns the text and how many were replaced.
#[must_use]
pub fn redact(text: &str) -> (String, usize) {
    let mut total = 0;
    let mut out = text.to_owned();
    for pass in [pem_blocks, url_passwords, named_values, token_words] {
        let (next, n) = pass(&out);
        out = next;
        total += n;
    }
    (out, total)
}

/// `-----BEGIN … PRIVATE KEY-----` through its END line (or the end of the text when it is cut short).
fn pem_blocks(text: &str) -> (String, usize) {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    let mut n = 0;
    while let Some(start) = rest.find("-----BEGIN ") {
        let after = &rest[start + 11..];
        let Some(label_end) = after.find("-----") else { break };
        if !after[..label_end].ends_with("PRIVATE KEY") {
            out.push_str(&rest[..start + 11]);
            rest = after;
            continue;
        }
        out.push_str(&rest[..start]);
        out.push_str(MASK);
        n += 1;
        let body = &after[label_end + 5..];
        rest = match body.find("-----END ") {
            Some(e) => {
                let tail = &body[e + 9..];
                tail.find("-----").map_or("", |t| &tail[t + 5..])
            }
            None => "",
        };
    }
    out.push_str(rest);
    (out, n)
}

/// `postgres://user:PASSWORD@host` (also postgresql, mysql, mongodb, mongodb+srv): the password goes.
/// A text with an `@` and no `://` password — an email — is never touched.
fn url_passwords(text: &str) -> (String, usize) {
    const SCHEMES: [&str; 5] = ["postgres", "postgresql", "mysql", "mongodb+srv", "mongodb"];
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    let mut n = 0;
    while let Some(at) = rest.find("://") {
        let before = &rest[..at];
        let scheme_start = before
            .rfind(|c: char| !(c.is_ascii_alphanumeric() || c == '+'))
            .map_or(0, |i| i + 1);
        let scheme = before[scheme_start..].to_ascii_lowercase();
        let body = &rest[at + 3..];
        // The user-info ends at the first `@`; it holds no whitespace, `/`, `?` or `#`.
        let info_end = body.find(|c: char| c.is_whitespace() || matches!(c, '/' | '?' | '#' | '@'));
        let hit = SCHEMES.contains(&scheme.as_str())
            && info_end.is_some_and(|i| body.as_bytes().get(i) == Some(&b'@'))
            && info_end.is_some();
        if let (true, Some(i)) = (hit, info_end) {
            let info = &body[..i];
            if let Some(colon) = info.find(':')
                && info.len() > colon + 1
                && info[colon + 1..] != *MASK
            {
                out.push_str(&rest[..at + 3]);
                out.push_str(&info[..=colon]);
                out.push_str(MASK);
                n += 1;
                rest = &body[i..];
                continue;
            }
        }
        out.push_str(&rest[..at + 3]);
        rest = body;
    }
    out.push_str(rest);
    (out, n)
}

fn secret_name(name: &str) -> bool {
    let n = name.to_ascii_uppercase().replace('-', "_");
    ["SECRET", "TOKEN", "PASSWORD", "API_KEY", "APIKEY", "PRIVATE_KEY"]
        .iter()
        .any(|s| n.contains(s))
}

const fn name_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_' || b == b'-'
}

/// `NAME=value` (value may be quoted) and `"name": "value"` where the name holds `SECRET`, `TOKEN`,
/// `PASSWORD`, `API_KEY` or `PRIVATE_KEY`. A `:` counts only inside JSON (quoted name, quoted value), so
/// prose such as "the token: a short word" is left alone.
fn named_values(text: &str) -> (String, usize) {
    let b = text.as_bytes();
    let mut out = String::with_capacity(text.len());
    let mut n = 0;
    let (mut i, mut copied) = (0, 0);
    while i < b.len() {
        if !name_byte(b[i]) || (i > 0 && name_byte(b[i - 1])) {
            i += 1;
            continue;
        }
        let name_start = i;
        while i < b.len() && name_byte(b[i]) {
            i += 1;
        }
        let name = &text[name_start..i];
        if !secret_name(name) {
            continue;
        }
        let quoted_name = name_start > 0 && b[name_start - 1] == b'"' && b.get(i) == Some(&b'"');
        let mut j = i + usize::from(quoted_name);
        while j < b.len() && (b[j] == b' ' || b[j] == b'\t') {
            j += 1;
        }
        let sep = b.get(j).copied();
        let json = quoted_name && sep == Some(b':');
        if !(sep == Some(b'=') || json) {
            continue;
        }
        j += 1;
        while j < b.len() && (b[j] == b' ' || b[j] == b'\t') {
            j += 1;
        }
        let quote = b.get(j).copied().filter(|q| matches!(q, b'"' | b'\''));
        let (vs, ve) = if let Some(q) = quote {
            let vs = j + 1;
            let ve = b[vs..].iter().position(|c| *c == q).map_or(b.len(), |p| vs + p);
            (vs, ve)
        } else if json {
            continue; // an unquoted JSON value (a number, `null`) is not a secret string
        } else {
            let ve = b[j..]
                .iter()
                .position(|c| c.is_ascii_whitespace() || matches!(c, b'"' | b'\'' | b',' | b';' | b'}' | b')'))
                .map_or(b.len(), |p| j + p);
            (j, ve)
        };
        if ve == vs || &text[vs..ve] == MASK {
            i = ve.max(i);
            continue;
        }
        out.push_str(&text[copied..vs]);
        out.push_str(MASK);
        copied = ve;
        i = ve;
        n += 1;
    }
    out.push_str(&text[copied..]);
    (out, n)
}

const fn token_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_' || b == b'-' || b == b'.'
}

fn all_in(s: &str, ok: impl Fn(u8) -> bool) -> bool {
    s.bytes().all(ok)
}

fn is_b64url(s: &str) -> bool {
    !s.is_empty() && all_in(s, |b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

/// Whether one word is a known credential shape.
fn token_like(w: &str) -> bool {
    let tail_ok = |rest: &str, min: usize| rest.len() >= min && all_in(rest, |b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    if let Some(rest) = w.strip_prefix("sk-ant-").or_else(|| w.strip_prefix("sk-")) {
        return tail_ok(rest, 16);
    }
    for p in ["ghp_", "gho_", "ghs_", "ghu_", "ghr_"] {
        if let Some(rest) = w.strip_prefix(p) {
            return tail_ok(rest, 30);
        }
    }
    if let Some(rest) = w.strip_prefix("github_pat_") {
        return tail_ok(rest, 20);
    }
    if let Some(rest) = w.strip_prefix("xox") {
        let mut it = rest.bytes();
        if it.next().is_some_and(|c| matches!(c, b'a' | b'b' | b'p' | b'r' | b's')) && rest.as_bytes().get(1) == Some(&b'-') {
            return tail_ok(&rest[2..], 10);
        }
    }
    if let Some(rest) = w.strip_prefix("AKIA") {
        return rest.len() == 16 && all_in(rest, |b| b.is_ascii_digit() || b.is_ascii_uppercase());
    }
    if let Some(rest) = w.strip_prefix("AIza") {
        return tail_ok(rest, 30);
    }
    for p in ["sk_live_", "rk_live_"] {
        if let Some(rest) = w.strip_prefix(p) {
            return tail_ok(rest, 16);
        }
    }
    // A JWT: three base64url parts, the first two start `eyJ` (`{"`).
    let parts: Vec<&str> = w.split('.').collect();
    parts.len() == 3 && parts[0].starts_with("eyJ") && parts[1].starts_with("eyJ") && parts.iter().all(|p| is_b64url(p)) && w.len() >= 30
}

/// Known credential shapes anywhere in the text.
fn token_words(text: &str) -> (String, usize) {
    let b = text.as_bytes();
    let mut out = String::with_capacity(text.len());
    let (mut i, mut copied, mut n) = (0, 0, 0);
    while i < b.len() {
        if !token_byte(b[i]) {
            i += 1;
            continue;
        }
        let start = i;
        while i < b.len() && token_byte(b[i]) {
            i += 1;
        }
        // A sentence's closing dot is not part of the key.
        let mut end = i;
        while end > start && b[end - 1] == b'.' {
            end -= 1;
        }
        if end > start && token_like(&text[start..end]) {
            out.push_str(&text[copied..start]);
            out.push_str(MASK);
            copied = end;
            n += 1;
        }
    }
    out.push_str(&text[copied..]);
    (out, n)
}
