//! Linux: `.desktop` entries (the installed apps) and the pieces of `/proc` that name a running app. Pure
//! parsing, so the tests need no desktop. An app's id is its desktop-file id (`org.gnome.gedit`), else the path
//! of its executable; its name is the entry's `Name`, localised when the file says so.
#![cfg_attr(not(target_os = "linux"), allow(dead_code, reason = "only the Linux backend lists apps; the tests run everywhere"))]

use std::path::PathBuf;

/// One application entry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Entry {
    /// The file name without `.desktop`: the id a launcher takes.
    pub(super) id: String,
    pub(super) name: String,
    /// The program the `Exec` line starts, as its file name (no arguments, no path).
    pub(super) program: String,
    pub(super) no_display: bool,
}

/// Parses the `[Desktop Entry]` group of a file. `None` for a hidden entry, a link or a non-application.
#[must_use]
pub(super) fn parse(id: &str, text: &str, locale: &str) -> Option<Entry> {
    let (mut name, mut localized, mut exec) = (None, None, None);
    let (mut kind_ok, mut no_display, mut hidden) = (true, false, false);
    let mut in_group = false;
    let lang = locale.split(['.', '@']).next().unwrap_or("");
    let short = lang.split('_').next().unwrap_or("");
    for line in text.lines().map(str::trim) {
        if line.starts_with('[') {
            in_group = line == "[Desktop Entry]";
            continue;
        }
        if !in_group || line.starts_with('#') {
            continue;
        }
        let Some((k, v)) = line.split_once('=') else { continue };
        let (k, v) = (k.trim(), v.trim());
        match k {
            "Name" => name = Some(v.to_owned()),
            "Exec" => exec = Some(v.to_owned()),
            "Type" => kind_ok = v == "Application",
            "NoDisplay" => no_display = v == "true",
            "Hidden" => hidden = v == "true",
            _ => {
                if let Some(tag) = k.strip_prefix("Name[").and_then(|t| t.strip_suffix(']')) && !tag.is_empty() && (tag == lang || (localized.is_none() && tag == short)) {
                    localized = Some(v.to_owned());
                }
            }
        }
    }
    if !kind_ok || hidden {
        return None;
    }
    let program = exec.as_deref().map(program_of).filter(|p| !p.is_empty())?;
    Some(Entry { id: id.trim_end_matches(".desktop").to_owned(), name: localized.or(name).filter(|n| !n.is_empty())?, program, no_display })
}

/// The words of an `Exec` line, a double-quoted word kept whole (`"/opt/My App/run" -x` is two words).
fn words(exec: &str) -> Vec<String> {
    let (mut out, mut cur, mut quoted) = (Vec::new(), String::new(), false);
    for c in exec.chars() {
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

/// The program an `Exec` line starts: the first word that is not `env`, a `VAR=value`, or a field code, as a
/// file name.
#[must_use]
pub(super) fn program_of(exec: &str) -> String {
    let all = words(exec);
    let first = all.iter().find(|w| *w != "env" && !w.starts_with('%') && (w.starts_with('/') || !w.contains('='))).map_or("", String::as_str);
    first.rsplit('/').next().unwrap_or(first).to_owned()
}

/// The folders desktop files live in, from `XDG_DATA_HOME` and `XDG_DATA_DIRS` (with their defaults).
#[must_use]
pub(super) fn data_dirs(home: Option<&str>, xdg_home: Option<&str>, xdg_dirs: Option<&str>) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    match (xdg_home.filter(|s| !s.is_empty()), home) {
        (Some(h), _) => dirs.push(PathBuf::from(h)),
        (None, Some(h)) => dirs.push(PathBuf::from(h).join(".local/share")),
        (None, None) => {}
    }
    let rest = xdg_dirs.filter(|s| !s.is_empty()).unwrap_or("/usr/local/share:/usr/share");
    dirs.extend(rest.split(':').filter(|s| !s.is_empty()).map(PathBuf::from));
    dirs.into_iter().map(|d| d.join("applications")).collect()
}

/// The id of an app from the path of its executable: its file name, without a path.
#[must_use]
pub(super) fn id_from_exe(exe: &str) -> String {
    exe.trim_end_matches(" (deleted)").rsplit('/').next().unwrap_or(exe).to_owned()
}

/// A readable name from an executable's file name when no desktop entry names it: `gnome-calculator` is
/// `Gnome calculator`.
#[must_use]
pub(super) fn name_from_program(program: &str) -> String {
    let words = program.replace(['-', '_'], " ");
    let mut c = words.chars();
    c.next().map_or_else(String::new, |f| f.to_uppercase().collect::<String>() + c.as_str())
}

/// Whether two names are the same app name: case ignored.
#[must_use]
pub(super) fn same_name(a: &str, b: &str) -> bool {
    a.trim().to_lowercase() == b.trim().to_lowercase()
}
