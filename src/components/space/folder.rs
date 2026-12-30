//! The space's folder, in the shape `pack` reads: `CLAUDE.md`, `departments/_shared/{company,brain,ending}.md` and, for each
//! area, `departments/<id>/{prompt.md,pack.json}`. Rewritten on every save from the person's words.

use std::{fmt::Write as _, fs, io, path::Path};

use serde_json::json;

use super::{
    types::{Area, Space, SpaceKind},
    validation::PREFIX,
};

/// The longest label of a starter, in characters; the whole text is still what is sent.
const MAX_LABEL: usize = 60;

const RULES: &str = "# This Kun\n\nThis Kun works only for the person or company described in these files. It is not part of any other organisation's team. Follow what is written here and what the person asks.\n";
const BRAIN: &str = "## What you know\n\nWhat you know about this person or company is what these files say, what is in their folder, and what they tell you. If something is not there, say so or ask; never invent it.";
const ENDING: &str = "## Closing a piece of work\n\nWhen something is still open or undecided, end with one or two plain sentences: what is left, and the next step you would take. Use no special block for it.";

/// Claude Code reads `@path` in these files as "include that file". A setup can come from a colleague's export, so an `@` in the
/// person's words must never pull a file in: an invisible joiner after it leaves the text as it looks and names no file.
fn plain(text: &str) -> String {
    text.replace('@', "@\u{2060}")
}

fn label(starter: &str) -> String {
    if starter.chars().count() <= MAX_LABEL {
        return starter.to_owned();
    }
    let cut: String = starter.chars().take(MAX_LABEL - 1).collect();
    format!("{}…", cut.trim_end())
}

fn brief(s: &Space) -> String {
    let (head, about) = match s.kind {
        SpaceKind::Person => ("Who you work for", "About them"),
        SpaceKind::Company => ("The company you work for", "About the company"),
    };
    let mut out = format!("# {head}\n\n{}\n", plain(&s.name));
    for (title, text) in [(about, &s.about), ("How to work for them", &s.rules)] {
        if !text.is_empty() {
            let _ = write!(out, "\n## {title}\n\n{}\n", plain(text));
        }
    }
    let areas: Vec<String> = s.areas.iter().map(|a| plain(&a.name)).collect();
    let _ = write!(out, "\n## Their areas\n\n{}\n", areas.join(", "));
    out
}

fn prompt(s: &Space, a: &Area) -> String {
    let mut out = format!("# {}\n\nYou help {} with this area of their work.\n", plain(&a.name), plain(&s.name));
    if !a.about.is_empty() {
        let _ = write!(out, "\n{}\n", plain(&a.about));
    }
    if s.folder.is_empty() {
        out.push_str("\nWhen you make a file, say where you saved it.\n");
    } else {
        let _ = write!(out, "\nTheir files are in `{}`. Read there first, and save what you make for them there.\n", plain(&s.folder));
    }
    out
}

fn pack(s: &Space, a: &Area) -> String {
    let quick: Vec<_> = a.starters.iter().map(|t| json!({ "label_en": label(t), "label_ar": label(t), "prompt": t })).collect();
    let dirs: Vec<&str> = Some(s.folder.as_str()).filter(|f| !f.is_empty()).into_iter().collect();
    json!({ "name": a.id, "title": { "en": a.name, "ar": a.name }, "quickActions": quick, "dirs": dirs, "data": "own" }).to_string()
}

/// Writes a file whole or not at all.
pub(super) fn put(path: &Path, content: &str) -> io::Result<()> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, content)?;
    fs::rename(&tmp, path)
}

/// Writes the folder for `space` and removes the areas it no longer has. The working folders of old areas, which hold what
/// Kun made there, are never touched.
///
/// # Errors
/// On a file that cannot be written or removed.
pub fn write(dir: &Path, space: &Space) -> io::Result<()> {
    let departments = dir.join("departments");
    let shared = departments.join("_shared");
    fs::create_dir_all(&shared)?;
    put(&dir.join("CLAUDE.md"), RULES)?;
    put(&shared.join("company.md"), &brief(space))?;
    put(&shared.join("brain.md"), BRAIN)?;
    put(&shared.join("ending.md"), ENDING)?;
    for a in &space.areas {
        let area = departments.join(&a.id);
        fs::create_dir_all(&area)?;
        put(&area.join("pack.json"), &pack(space, a))?;
        put(&area.join("prompt.md"), &prompt(space, a))?;
    }
    for entry in fs::read_dir(&departments)?.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with(PREFIX) && !space.areas.iter().any(|a| a.id == name) {
            fs::remove_dir_all(entry.path())?;
        }
    }
    Ok(())
}
