use std::{
    fmt::Write as _,
    sync::atomic::{AtomicU64, Ordering},
};

use sha2::{Digest, Sha256};

use super::model::{ConError, MAX_TEXT, PRODID};

/// A plausible address: one `@`, a local part, a dotted domain, nothing a header or a card would
/// choke on. The server is the real judge; this keeps junk and injected lines out of a card.
///
/// # Errors
/// `invalid`.
pub fn clean_email(raw: &str) -> Result<String, ConError> {
    let e = raw.trim();
    let bad = |c: char| c.is_whitespace() || c.is_control() || matches!(c, '<' | '>' | ',' | ';' | ':' | '"' | '(' | ')' | '[' | ']' | '\\');
    if e.is_empty() || e.chars().count() > 254 || e.chars().any(bad) {
        return Err(ConError::Invalid);
    }
    let (local, domain) = e.split_once('@').ok_or(ConError::Invalid)?;
    let label_ok = |l: &str| !l.is_empty() && !l.starts_with('-') && !l.ends_with('-') && l.chars().all(|c| c.is_alphanumeric() || c == '-');
    let domain_ok = domain.contains('.') && domain.split('.').all(label_ok);
    if local.is_empty() || local.chars().count() > 64 || domain.contains('@') || !domain_ok {
        return Err(ConError::Invalid);
    }
    Ok(e.to_owned())
}

/// A one-line name, or the address's local part when there is none.
pub(super) fn clean_name(raw: &str, email: &str) -> String {
    let one: String = raw.chars().filter(|c| !c.is_control() || c.is_whitespace()).collect();
    let one = one.split_whitespace().collect::<Vec<_>>().join(" ");
    let one: String = one.chars().take(MAX_TEXT).collect();
    if one.is_empty() { email.split('@').next().unwrap_or(email).to_owned() } else { one }
}

/// A fresh id in UUID form (version 4 bits), from the clock, a counter and the process.
pub(super) fn new_uuid(seed: &str) -> String {
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, Ordering::Relaxed);
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    let mut h = Sha256::new();
    h.update(format!("{seed}|{now}|{n}|{}", std::process::id()));
    let digest = h.finalize();
    let mut b = [0u8; 16];
    b.copy_from_slice(&digest[..16]);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    let hex = b.iter().fold(String::new(), |mut acc, x| {
        let _ = write!(acc, "{x:02x}");
        acc
    });
    format!("{}-{}-{}-{}-{}", &hex[..8], &hex[8..12], &hex[12..16], &hex[16..20], &hex[20..])
}

fn escape(text: &str) -> String {
    text.replace('\\', "\\\\").replace(';', "\\;").replace(',', "\\,")
}

/// One line, folded at 75 octets on a character boundary (RFC 6350 §3.2), CRLF-ended.
fn fold_line(line: &str, out: &mut String) {
    let mut width = 0;
    for c in line.chars() {
        let n = c.len_utf8();
        if width + n > 74 {
            out.push_str("\r\n ");
            width = 1;
        }
        out.push(c);
        width += n;
    }
    out.push_str("\r\n");
}

/// The card for a new contact: vCard 4.0, or 3.0 for a server that takes only that.
#[must_use]
pub fn card(uid: &str, name: &str, email: &str, v4: bool) -> String {
    // The last word is the family name, the rest the given names: enough for sorting; FN is the truth.
    let (given, family) = name.rsplit_once(' ').unwrap_or(("", name));
    let mut out = String::new();
    let mut line = |l: &str| fold_line(l, &mut out);
    line("BEGIN:VCARD");
    line(if v4 { "VERSION:4.0" } else { "VERSION:3.0" });
    line(&format!("PRODID:{PRODID}"));
    line(&format!("UID:{uid}"));
    line(&format!("FN:{}", escape(name)));
    line(&format!("N:{};{};;;", escape(family), escape(given)));
    line(&if v4 { format!("EMAIL:{email}") } else { format!("EMAIL;TYPE=INTERNET:{email}") });
    line("END:VCARD");
    out
}
