use super::store::{is_edge, is_mark};

/// The keys the app reads from a note's leading `---` block.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct FrontMatter {
    pub title: Option<String>,
    pub mail: Option<String>,
    pub event: Option<String>,
}

fn unquote(raw: &str) -> Option<String> {
    let v = raw.trim();
    let inner = if v.len() >= 2 && v.starts_with('"') && v.ends_with('"') {
        let mut out = String::new();
        let mut esc = false;
        for c in v[1..v.len() - 1].chars() {
            if esc {
                out.push(c);
                esc = false;
            } else if c == '\\' {
                esc = true;
            } else {
                out.push(c);
            }
        }
        out
    } else if v.len() >= 2 && v.starts_with('\'') && v.ends_with('\'') {
        v[1..v.len() - 1].to_owned()
    } else {
        v.to_owned()
    };
    let inner = inner.trim().to_owned();
    (!inner.is_empty()).then_some(inner)
}

/// Splits a leading `---\n…\n---\n` block off `text`: the keys read, and the rest of the text.
/// Without a closed block the text is returned whole.
#[must_use]
pub fn split_front_matter(text: &str) -> (FrontMatter, &str) {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut fm = FrontMatter::default();
    let mut offset = 0;
    for (i, line) in text.split_inclusive('\n').enumerate() {
        offset += line.len();
        let t = line.trim_end();
        if i == 0 {
            if t != "---" {
                return (FrontMatter::default(), text);
            }
            continue;
        }
        if t == "---" {
            return (fm, &text[offset..]);
        }
        if let Some((key, value)) = t.split_once(':') {
            match key.trim() {
                "title" => fm.title = unquote(value),
                "mail" => fm.mail = unquote(value),
                "event" => fm.event = unquote(value),
                _ => {}
            }
        }
    }
    (FrontMatter::default(), text)
}

/// A double-quoted front matter value.
#[must_use]
pub fn quote(v: &str) -> String {
    format!("\"{}\"", v.replace('\\', "\\\\").replace('"', "\\\""))
}

/// Front-matter title, else the first `# ` heading, else the file name without `.md`.
#[must_use]
pub fn title_of(fm: &FrontMatter, rest: &str, path: &str) -> String {
    fm.title
        .clone()
        .or_else(|| {
            rest.lines()
                .find_map(|l| l.strip_prefix("# ").map(|t| t.trim().to_owned()))
                .filter(|t| !t.is_empty())
        })
        .unwrap_or_else(|| {
            let name = path.rsplit('/').next().unwrap_or(path);
            name.strip_suffix(".md").unwrap_or(name).to_owned()
        })
}

/// The one-line preview of a note: the first non-empty line of the text after the front matter, the title
/// heading (a leading `# ` line) skipped, whitespace collapsed, at most 120 characters. Empty when there is none.
#[must_use]
pub fn preview_of(rest: &str) -> String {
    let mut lines = rest.lines().map(str::trim).filter(|l| !l.is_empty());
    let first = lines.next();
    let line = match first {
        Some(l) if l.starts_with("# ") => lines.next(),
        other => other,
    };
    let text = line.map(|l| l.split_whitespace().collect::<Vec<_>>().join(" ")).unwrap_or_default();
    text.chars().take(120).collect()
}

/// A file name from a title: letters (Arabic too) and digits kept, spaces kept single, anything
/// else a single `-`, combining marks dropped, trimmed, at most 80 characters; empty becomes `note`.
#[must_use]
pub fn slug(title: &str) -> String {
    let mut out = String::new();
    // A run of separators (spaces, `-`, anything not allowed) becomes one: `-` if it held any
    // dash or disallowed character, else a space.
    let mut sep: Option<char> = None;
    for c in title.chars() {
        if is_mark(c) {
            continue;
        }
        if is_edge(c) || c == '_' {
            if let Some(s) = sep.take().filter(|_| !out.is_empty()) {
                out.push(s);
            }
            out.push(c);
        } else if c.is_whitespace() {
            sep.get_or_insert(' ');
        } else {
            sep = Some('-');
        }
    }
    let cut: String = out.chars().take(80).collect();
    let cut = cut.trim_matches([' ', '-']);
    if cut.is_empty() { "note".to_owned() } else { cut.to_owned() }
}
