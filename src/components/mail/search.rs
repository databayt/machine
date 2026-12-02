//! The search box: `from: to: subject: has:attachment after:YYYY-MM-DD before:YYYY-MM-DD` and free
//! text become one IMAP SEARCH. Pure: a string in, a string out. The idea is mailcraft's
//! (`model/src/search.rs`: words, "phrases", `key:value` filters, every term must match); the code
//! is ours and much smaller, because IMAP SEARCH has no more than this to offer.

/// Longest query read, longest single term kept, and most terms kept (the rest is ignored).
const MAX_QUERY: usize = 500;
const MAX_TERM: usize = 200;
const MAX_TERMS: usize = 20;

const MONTHS: [&str; 12] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/// A calendar day.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Day {
    pub year: u16,
    pub month: u8,
    pub day: u8,
}

impl Day {
    /// `YYYY-MM-DD`, a real day between 1970 and 2100.
    #[must_use]
    pub fn parse(s: &str) -> Option<Self> {
        let mut it = s.trim().split('-');
        let (y, m, d) = (it.next()?, it.next()?, it.next()?);
        if it.next().is_some() || y.len() != 4 || m.len() != 2 || d.len() != 2 {
            return None;
        }
        let (year, month, day) = (y.parse::<u16>().ok()?, m.parse::<u8>().ok()?, d.parse::<u8>().ok()?);
        let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
        let max = match month {
            1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
            4 | 6 | 9 | 11 => 30,
            2 => 28 + u8::from(leap),
            _ => return None,
        };
        ((1970..=2100).contains(&year) && (1..=max).contains(&day)).then_some(Self { year, month, day })
    }

    /// IMAP's date: `1-Jan-2026`.
    #[must_use]
    pub fn imap(self) -> String {
        format!("{}-{}-{}", self.day, MONTHS[usize::from(self.month) - 1], self.year)
    }
}

/// What the box asked for.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Query {
    pub from: Vec<String>,
    pub to: Vec<String>,
    pub subject: Vec<String>,
    pub has_attachment: bool,
    pub after: Option<Day>,
    pub before: Option<Day>,
    /// Words and "phrases" anywhere in the message.
    pub text: Vec<String>,
}

/// Splits on spaces, keeping `"quoted phrases"` (also after `key:`) whole. A quote is dropped; an
/// unclosed one runs to the end.
fn tokens(q: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut quoted = false;
    for c in q.chars() {
        match c {
            '"' => quoted = !quoted,
            c if c.is_whitespace() && !quoted => {
                if !cur.is_empty() {
                    out.push(std::mem::take(&mut cur));
                }
            }
            c => cur.push(c),
        }
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

fn keep(term: &str) -> Option<String> {
    let t: String = term.chars().filter(|c| !c.is_control()).take(MAX_TERM).collect();
    let t = t.trim();
    (!t.is_empty()).then(|| t.to_owned())
}

/// Reads the box.
#[must_use]
pub fn parse(input: &str) -> Query {
    let input: String = input.chars().take(MAX_QUERY).collect();
    let mut q = Query::default();
    // `from: sara` (a space after the colon) reads as `from:sara`.
    let mut toks = tokens(&input).into_iter().take(MAX_TERMS * 2).peekable();
    while let Some(tok) = toks.next() {
        if q.from.len() + q.to.len() + q.subject.len() + q.text.len() >= MAX_TERMS {
            break;
        }
        let (key, value) = match tok.split_once(':') {
            Some((k, v)) => (k.to_ascii_lowercase(), v.to_owned()),
            None => (String::new(), tok.clone()),
        };
        let filter = matches!(key.as_str(), "from" | "to" | "subject" | "has" | "after" | "before");
        if !filter {
            if let Some(t) = keep(&tok) {
                q.text.push(t);
            }
            continue;
        }
        let value = if value.is_empty() { toks.next().unwrap_or_default() } else { value };
        match key.as_str() {
            "from" => q.from.extend(keep(&value)),
            "to" => q.to.extend(keep(&value)),
            "subject" => q.subject.extend(keep(&value)),
            "has" if value.eq_ignore_ascii_case("attachment") || value.eq_ignore_ascii_case("attachments") => {
                q.has_attachment = true;
            }
            "after" | "before" => match Day::parse(&value) {
                Some(d) if key == "after" => q.after = Some(d),
                Some(d) => q.before = Some(d),
                // Not a date: it is just words.
                None => q.text.extend(keep(&tok)),
            },
            _ => q.text.extend(keep(&tok)),
        }
    }
    q
}

/// An IMAP quoted string: `"` and `\` escaped, line breaks and NUL gone.
fn quote(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for c in s.chars().filter(|c| !matches!(c, '\r' | '\n' | '\0')) {
        if c == '"' || c == '\\' {
            out.push('\\');
        }
        out.push(c);
    }
    out.push('"');
    out
}

impl Query {
    /// The search asks for nothing at all.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        *self == Self::default()
    }

    /// The criteria after `UID SEARCH`: every term must match. `None` when the box is empty.
    /// Non-ASCII text goes with `CHARSET UTF-8` (Dovecot, which Private Email runs, accepts it).
    #[must_use]
    pub fn imap(&self) -> Option<String> {
        if self.is_empty() {
            return None;
        }
        let mut parts: Vec<String> = Vec::new();
        for (key, values) in [("FROM", &self.from), ("TO", &self.to), ("SUBJECT", &self.subject), ("TEXT", &self.text)] {
            parts.extend(values.iter().map(|v| format!("{key} {}", quote(v))));
        }
        if self.has_attachment {
            // IMAP has no attachment flag; a mixed multipart is the closest honest test.
            parts.push("HEADER Content-Type \"multipart/mixed\"".to_owned());
        }
        if let Some(d) = self.after {
            parts.push(format!("SINCE {}", d.imap()));
        }
        if let Some(d) = self.before {
            parts.push(format!("BEFORE {}", d.imap()));
        }
        let body = parts.join(" ");
        let utf8 = !body.is_ascii();
        Some(if utf8 { format!("CHARSET UTF-8 {body}") } else { body })
    }
}

/// The criteria for a box's text, `None` when it asks for nothing.
#[must_use]
pub fn criteria(input: &str) -> Option<String> {
    parse(input).imap()
}
