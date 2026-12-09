use super::{ics::same, model::Answer};

/// The logical lines of an `.ics` (folded lines joined).
fn unfold(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for raw in text.split('\n') {
        let line = raw.strip_suffix('\r').unwrap_or(raw);
        if let Some(rest) = line.strip_prefix([' ', '\t'])
            && let Some(last) = out.last_mut()
        {
            last.push_str(rest);
        } else {
            out.push(line.to_owned());
        }
    }
    while out.last().is_some_and(String::is_empty) {
        out.pop();
    }
    out
}

/// Folds a line at 75 octets on char boundaries.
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

/// Splits at the first `sep` outside double quotes.
fn split_outside(s: &str, sep: char) -> Option<(&str, &str)> {
    let mut quoted = false;
    for (i, c) in s.char_indices() {
        if c == '"' {
            quoted = !quoted;
        } else if c == sep && !quoted {
            return Some((&s[..i], &s[i + c.len_utf8()..]));
        }
    }
    None
}

fn partstat(a: Answer) -> &'static str {
    match a {
        Answer::None => "NEEDS-ACTION",
        Answer::Accepted => "ACCEPTED",
        Answer::Tentative => "TENTATIVE",
        Answer::Declined => "DECLINED",
    }
}

/// Sets `address`'s `PARTSTAT` on every `ATTENDEE` line that names it, and drops `METHOD` (a stored
/// calendar object must not carry one, RFC 4791 §4.1). `None` when the text names no such guest.
#[must_use]
pub fn set_answer(text: &str, address: &str, answer: Answer) -> Option<String> {
    let mut hit = false;
    let mut out = String::new();
    for line in unfold(text) {
        let upper = line.to_ascii_uppercase();
        if upper.starts_with("METHOD:") {
            continue;
        }
        if (upper.starts_with("ATTENDEE;") || upper.starts_with("ATTENDEE:"))
            && let Some((head, value)) = split_outside(&line, ':')
            && value.to_ascii_lowercase().strip_prefix("mailto:").is_some_and(|a| same(a, address))
        {
            let mut params: Vec<String> = Vec::new();
            let mut rest = head;
            let mut first = true;
            while !rest.is_empty() {
                let (one, more) = split_outside(rest, ';').unwrap_or((rest, ""));
                if first {
                    params.push(one.to_owned());
                    first = false;
                } else if !one.to_ascii_uppercase().starts_with("PARTSTAT=") {
                    params.push(one.to_owned());
                }
                rest = more;
            }
            params.push(format!("PARTSTAT={}", partstat(answer)));
            hit = true;
            fold_line(&format!("{}:{value}", params.join(";")), &mut out);
            continue;
        }
        fold_line(&line, &mut out);
    }
    hit.then_some(out)
}
