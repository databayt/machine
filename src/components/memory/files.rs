//! The markdown files: the source of truth. Reads the frontmatter the Claude Code memory folders and kun's
//! `facts/` share (`name`, `description`, `metadata.type` or `type`), and writes this computer's own facts.

use std::{
    fmt::Write as _,
    fs, io,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use sha2::{Digest, Sha256};

use super::{normalize::normalize, types::NewRow};

/// Seconds since the epoch.
#[must_use]
pub fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| i64::try_from(d.as_secs()).unwrap_or(0))
}

/// `YYYY-MM-DD` (UTC) for a unix time.
#[must_use]
pub fn ymd(secs: i64) -> String {
    let z = secs.div_euclid(86_400) + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}")
}

/// The same fact says the same hash whatever its spacing, case or Arabic spelling.
#[must_use]
pub fn content_hash(title: &str, body: &str) -> String {
    let text = normalize(&format!("{title}\n{body}")).split_whitespace().collect::<Vec<_>>().join(" ");
    Sha256::digest(text.as_bytes()).iter().fold(String::new(), |mut s, b| {
        let _ = write!(s, "{b:02x}");
        s
    })
}

/// The `*.md` files directly in `dir`, sorted, `MEMORY.md` (the index) left out. A missing folder has none.
#[must_use]
pub fn scan(dir: &Path) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .map(|e| e.path())
        .filter(|p| {
            p.is_file()
                && p.extension().is_some_and(|x| x == "md")
                && !p.file_name().is_some_and(|n| n.to_string_lossy().eq_ignore_ascii_case("MEMORY.md"))
        })
        .collect();
    files.sort();
    files
}

/// A file name stem as a kebab-case slug.
#[must_use]
pub fn slugify(stem: &str) -> String {
    let s: String = stem.chars().map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' }).collect();
    let s = s.split('-').filter(|p| !p.is_empty()).collect::<Vec<_>>().join("-");
    if s.is_empty() { "fact".to_owned() } else { s.chars().take(64).collect::<String>().trim_end_matches('-').to_owned() }
}

/// The frontmatter (nested keys flattened to `metadata.type`) and the text after it.
#[must_use]
pub fn split(text: &str) -> (Vec<(String, String)>, &str) {
    let text = text.trim_start_matches('\u{feff}');
    let Some(rest) = text.strip_prefix("---\n").or_else(|| text.strip_prefix("---\r\n")) else { return (Vec::new(), text) };
    let mut front = Vec::new();
    let mut parent: Option<String> = None;
    let mut offset = 0;
    for line in rest.split_inclusive('\n') {
        offset += line.len();
        let t = line.trim_end();
        if t == "---" {
            return (front, &rest[offset..]);
        }
        let Some((k, v)) = t.trim_start().split_once(':') else { continue };
        let v = v.trim().trim_matches(|c| c == '"' || c == '\'').to_owned();
        let indented = t.starts_with(' ') || t.starts_with('\t');
        match (&parent, indented) {
            (Some(p), true) => front.push((format!("{p}.{}", k.trim()), v)),
            _ if v.is_empty() => parent = Some(k.trim().to_owned()),
            _ => {
                parent = None;
                front.push((k.trim().to_owned(), v));
            }
        }
    }
    (Vec::new(), text)
}

fn get<'a>(front: &'a [(String, String)], keys: &[&str]) -> Option<&'a str> {
    keys.iter().find_map(|k| front.iter().find(|(n, v)| n == k && !v.is_empty()).map(|(_, v)| v.as_str()))
}

/// The rest of the first line that starts with `marker` (`**Why:**`).
fn tagged(body: &str, marker: &str) -> Option<String> {
    body.lines().find_map(|l| l.trim().strip_prefix(marker).map(|r| r.trim().to_owned())).filter(|r| !r.is_empty())
}

/// A name that is a kebab or snake slug reads as words.
fn humanize(name: &str) -> String {
    if name.contains(char::is_whitespace) { name.to_owned() } else { name.replace(['-', '_'], " ") }
}

/// One markdown file as an index row of `scope`; `None` when it has no text at all.
#[must_use]
pub fn parse(path: &Path, scope: &str) -> Option<NewRow> {
    let text = fs::read_to_string(path).ok()?;
    let (front, body) = split(&text);
    let body = body.trim();
    let stem = path.file_stem()?.to_string_lossy().into_owned();
    let heading = body.lines().find_map(|l| l.strip_prefix("# ")).map(|h| h.trim().to_owned());
    let title = get(&front, &["name"]).map(humanize).or(heading).unwrap_or_else(|| humanize(&stem));
    // The description is the fact's one-line hook: it leads the indexed body.
    let body = match get(&front, &["description"]) {
        Some(d) if !body.starts_with(d) => format!("{d}\n\n{body}"),
        _ => body.to_owned(),
    };
    if body.trim().is_empty() {
        return None;
    }
    let valid_from = fs::metadata(path).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or_else(now, |d| i64::try_from(d.as_secs()).unwrap_or(0));
    Some(NewRow {
        scope: scope.to_owned(),
        dept: get(&front, &["dept", "department"]).map(str::to_owned),
        kind: get(&front, &["metadata.type", "type"]).unwrap_or("reference").to_owned(),
        slug: slugify(&stem),
        why: tagged(&body, "**Why:**"),
        how: tagged(&body, "**How to apply:**"),
        source: Some(path.display().to_string()),
        importance: get(&front, &["importance"]).and_then(|v| v.parse::<u8>().ok()).filter(|n| (1..=5).contains(n)).unwrap_or(3),
        pinned: get(&front, &["pinned"]) == Some("true"),
        valid_from,
        valid_to: get(&front, &["valid_to"]).and_then(|v| v.parse().ok()),
        superseded_slug: get(&front, &["superseded_by"]).map(str::to_owned),
        hash: content_hash(&title, &body),
        title,
        body,
        ..NewRow::default()
    })
}

/// One file that is not in the memory folder format, as index rows of `scope`: a file with frontmatter is one fact (as
/// [`parse`]); a plain markdown file (an `AGENTS.md`, a chat model's export) becomes one fact per `##` section, titled by
/// its heading, plus one for the text before the first `##` (titled by the `# ` heading, or the file name). A file with no
/// `##` heading is one fact. `##` inside a code fence does not split. A section's source is `<path>#<n>`, so every row
/// keeps its own pin and use count; an empty section is dropped.
#[must_use]
pub fn parse_loose(path: &Path, scope: &str) -> Vec<NewRow> {
    let Ok(text) = fs::read_to_string(path) else { return Vec::new() };
    let (front, body) = split(&text);
    if !front.is_empty() {
        return parse(path, scope).into_iter().collect();
    }
    let stem = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let mut sections: Vec<(Option<String>, Vec<&str>)> = vec![(None, Vec::new())];
    let mut fence = false;
    for line in body.lines() {
        if line.trim_start().starts_with("```") {
            fence = !fence;
        }
        if let Some(h) = line.strip_prefix("## ").filter(|_| !fence) {
            sections.push((Some(h.trim().to_owned()), Vec::new()));
        } else if let Some(last) = sections.last_mut() {
            last.1.push(line);
        }
    }
    let valid_from = fs::metadata(path).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or_else(now, |d| i64::try_from(d.as_secs()).unwrap_or(0));
    let single = sections.len() == 1;
    let mut out: Vec<NewRow> = Vec::new();
    for (n, (heading, lines)) in sections.into_iter().enumerate() {
        let text = lines.join("\n");
        let text = text.trim();
        let top = text.lines().find_map(|l| l.strip_prefix("# ")).map(|h| h.trim().to_owned());
        let title = heading.or(top).unwrap_or_else(|| humanize(&stem));
        // A section (or preamble) that is only blank lines or a `# ` heading says nothing.
        if text.lines().all(|l| l.trim().is_empty() || l.starts_with("# ")) {
            continue;
        }
        let slug = format!("{}-{}", slugify(&stem), slugify(&title)).chars().take(64).collect::<String>().trim_end_matches('-').to_owned();
        let slug = if out.iter().any(|r| r.slug == slug) { format!("{}-{n}", slug.chars().take(60).collect::<String>().trim_end_matches('-')) } else { slug };
        out.push(NewRow {
            scope: scope.to_owned(),
            kind: "reference".to_owned(),
            slug,
            why: tagged(text, "**Why:**"),
            how: tagged(text, "**How to apply:**"),
            source: Some(if single { path.display().to_string() } else { format!("{}#{n}", path.display()) }),
            importance: 3,
            valid_from,
            hash: content_hash(&title, text),
            title,
            body: text.to_owned(),
            ..NewRow::default()
        });
    }
    out
}

/// A new fact's file: frontmatter, the body, then the why and how lines.
#[must_use]
pub fn render(title: &str, kind: &str, dept: Option<&str>, importance: u8, body: &str, why: Option<&str>, how: Option<&str>) -> String {
    let hook = body.lines().find(|l| !l.trim().is_empty()).unwrap_or_default().trim();
    let hook: String = hook.chars().take(160).collect();
    let mut s = format!("---\nname: {}\ndescription: {}\nmetadata:\n  type: {kind}\nimportance: {importance}\n", one_line(title), one_line(&hook));
    if let Some(d) = dept {
        let _ = writeln!(s, "dept: {d}");
    }
    s.push_str("---\n\n");
    s.push_str(&full_body(body, why, how));
    s.push('\n');
    s
}

/// The body with the why and how lines under it: what the file holds below its frontmatter.
#[must_use]
pub fn full_body(body: &str, why: Option<&str>, how: Option<&str>) -> String {
    let mut s = body.trim().to_owned();
    for (marker, text) in [("**Why:**", why), ("**How to apply:**", how)] {
        if let Some(t) = text.map(str::trim).filter(|t| !t.is_empty()) {
            let _ = write!(s, "\n\n{marker} {t}");
        }
    }
    s
}

fn one_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Sets (or adds) one top-level frontmatter key; text without frontmatter gets a small one.
#[must_use]
pub fn set_front(text: &str, key: &str, value: &str) -> String {
    let line = format!("{key}: {value}");
    let Some(rest) = text.strip_prefix("---\n") else { return format!("---\n{line}\n---\n\n{text}") };
    let Some(end) = rest.find("\n---") else { return format!("---\n{line}\n---\n\n{text}") };
    let (head, tail) = rest.split_at(end);
    let prefix = format!("{key}:");
    let mut lines: Vec<&str> = head.lines().collect();
    match lines.iter().position(|l| l.starts_with(&prefix)) {
        Some(i) => lines[i] = &line,
        None => lines.push(&line),
    }
    format!("---\n{}{tail}", lines.join("\n"))
}

/// The file with an `## Update <date>` section added at the end.
#[must_use]
pub fn append_update(text: &str, date: &str, body: &str, why: Option<&str>, how: Option<&str>) -> String {
    let mut s = format!("{}\n\n## Update {date}\n\n{}\n", text.trim_end(), body.trim());
    for (marker, t) in [("**Why:**", why), ("**How to apply:**", how)] {
        if let Some(t) = t.map(str::trim).filter(|t| !t.is_empty()) {
            let _ = write!(s, "\n{marker} {t}\n");
        }
    }
    s
}

/// Writes through a temp file and a rename, so a reader never sees half a file.
///
/// # Errors
/// When the folder or the file cannot be written.
pub fn write_atomic(path: &Path, content: &str) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("md.tmp");
    fs::write(&tmp, content)?;
    fs::rename(&tmp, path).inspect_err(|_| {
        let _ = fs::remove_file(&tmp);
    })
}

/// `<dir>/<stem>.md`, or `<stem>-2.md`, `-3`… when taken.
#[must_use]
pub fn free_path(dir: &Path, stem: &str) -> PathBuf {
    let first = dir.join(format!("{stem}.md"));
    if !first.exists() {
        return first;
    }
    (2..10_000).map(|n| dir.join(format!("{stem}-{n}.md"))).find(|p| !p.exists()).unwrap_or(first)
}

#[cfg(test)]
#[path = "files_test.rs"]
mod tests;
