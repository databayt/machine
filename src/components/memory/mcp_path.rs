//! The virtual paths of the memory tool and where they land on disk. Strict on purpose: a path is `/memories`, one of
//! its four roots, or a `.md` file under one, and every component is plain ASCII (`a-z A-Z 0-9 . _ -`, never `.` or
//! `..`). Nothing is decoded, nothing is normalised, and a file that is a link is not followed.
//!
//! - `/memories/me/<name>.md` — this computer's own facts (read and write)
//! - `/memories/team/<name>.md` — the company's private facts, shared through the notes sync (read and write; a
//!   delete retires)
//! - `/memories/org/<name>.md` — the company's facts from kun's checkout (read only)
//! - `/memories/claude/<project>/<name>.md` — Claude Code's own project memories (read only)

use std::path::{Path, PathBuf};

use super::sources::Sources;

/// The four roots under `/memories`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Root {
    Me,
    Team,
    Org,
    Claude,
}

impl Root {
    #[must_use]
    pub fn name(self) -> &'static str {
        match self {
            Self::Me => "me",
            Self::Team => "team",
            Self::Org => "org",
            Self::Claude => "claude",
        }
    }
}

/// What a virtual path points at.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Target {
    /// `/memories`.
    Top,
    /// A root, or a Claude project folder.
    Dir { root: Root, project: Option<String> },
    /// A markdown file.
    File { root: Root, project: Option<String>, name: String },
}

fn plain(part: &str) -> bool {
    !part.is_empty() && part != "." && part != ".." && part.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

fn bad<T>(why: &str) -> Result<T, String> {
    Err(format!("not a valid memory path ({why}): use /memories/me/<name>.md, /memories/team/<name>.md, /memories/org/<name>.md or /memories/claude/<project>/<name>.md"))
}

/// Reads a virtual path.
///
/// # Errors
/// A sentence for the model when the path is outside the three roots or breaks a rule.
pub fn parse(path: &str) -> Result<Target, String> {
    let trimmed = path.strip_suffix('/').unwrap_or(path);
    let Some(rest) = trimmed.strip_prefix("/memories") else { return bad("it must start with /memories") };
    if rest.is_empty() {
        return Ok(Target::Top);
    }
    let Some(rest) = rest.strip_prefix('/') else { return bad("it must start with /memories/") };
    let parts: Vec<&str> = rest.split('/').collect();
    if !parts.iter().all(|p| plain(p)) {
        return bad("only letters, digits, . _ - and no .. or empty parts");
    }
    let root = match parts[0] {
        "me" => Root::Me,
        "team" => Root::Team,
        "org" => Root::Org,
        "claude" => Root::Claude,
        _ => return bad("the first folder must be me, team, org or claude"),
    };
    let file = |project: Option<String>, name: &str| {
        if name.strip_suffix(".md").is_some_and(|s| !s.is_empty()) {
            Ok(Target::File { root, project, name: name.to_owned() })
        } else {
            bad("a file name must end in .md")
        }
    };
    match (root, &parts[1..]) {
        (_, []) => Ok(Target::Dir { root, project: None }),
        (Root::Me | Root::Team | Root::Org, [name]) => file(None, name),
        (Root::Claude, [project]) => Ok(Target::Dir { root, project: Some((*project).to_owned()) }),
        (Root::Claude, [project, name]) => file(Some((*project).to_owned()), name),
        _ => bad("too deep"),
    }
}

/// The folder a root (and Claude project) is, when it exists on this computer.
#[must_use]
pub fn folder(src: &Sources, root: Root, project: Option<&str>) -> Option<PathBuf> {
    match root {
        Root::Me => Some(src.me.clone()),
        Root::Team => src.team.clone(),
        Root::Org => src.org.clone(),
        Root::Claude => {
            let project = project?;
            src.imports.iter().find(|d| d.parent().and_then(Path::file_name).is_some_and(|n| n == project)).cloned()
        }
    }
}

/// The Claude project names, sorted.
#[must_use]
pub fn projects(src: &Sources) -> Vec<String> {
    let mut v: Vec<String> = src.imports.iter().filter_map(|d| Some(d.parent()?.file_name()?.to_string_lossy().into_owned())).filter(|n| plain(n)).collect();
    v.sort();
    v
}

/// Whether `path` is a plain file that really sits in `dir`: no link out, no link at all.
#[must_use]
pub fn inside(dir: &Path, path: &Path) -> bool {
    let Ok(meta) = std::fs::symlink_metadata(path) else { return false };
    if meta.file_type().is_symlink() || !meta.is_file() {
        return false;
    }
    match (path.canonicalize(), dir.canonicalize()) {
        (Ok(p), Ok(d)) => p.parent() == Some(d.as_path()),
        _ => false,
    }
}

/// The virtual path of an indexed file, when it sits in one of the roots.
#[must_use]
pub fn virtual_of(src: &Sources, source: &str) -> Option<String> {
    let path = Path::new(source);
    let (dir, name) = (path.parent()?, path.file_name()?.to_string_lossy());
    if dir == src.me {
        return Some(format!("/memories/me/{name}"));
    }
    if src.team.as_deref() == Some(dir) {
        return Some(format!("/memories/team/{name}"));
    }
    if src.org.as_deref() == Some(dir) {
        return Some(format!("/memories/org/{name}"));
    }
    let project = src.imports.iter().find(|d| d.as_path() == dir)?.parent()?.file_name()?.to_string_lossy().into_owned();
    Some(format!("/memories/claude/{project}/{name}"))
}
