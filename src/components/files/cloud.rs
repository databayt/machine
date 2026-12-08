use std::{
    fs,
    path::{Component, Path, PathBuf},
};

use super::{
    archive::{Archive, archive_list, archive_remote, archive_rest},
    complete::{finish, name_rank, separators},
    config::{ARCHIVE_ROOT, MAX_ENTRIES},
    sandbox::plain,
    synced::synced_in,
    types::PathMatch,
};

/// `source:rest` split at the first colon, when the word before it looks like a source id.
pub(super) fn split_source(text: &str) -> Option<(&str, &str)> {
    let (word, rest) = text.split_once(':')?;
    (word.len() >= 2 && word.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')).then_some((word, rest))
}

/// What a `source:` word stands for.
enum Target {
    Synced(PathBuf),
    Archive(Archive),
}

/// The place `word` names on this computer, else `None` (an ordinary query).
fn target(home: &Path, word: &str, archive: &dyn Fn() -> Option<Archive>) -> Option<Target> {
    if word == "archive" {
        return archive().map(Target::Archive);
    }
    synced_in(home).into_iter().find(|s| s.id == word).map(|s| Target::Synced(s.root))
}

/// `rest` as a path under a synced folder, lexically: leading separators are dropped, and a `..`, a NUL, a drive or a
/// root anywhere gives `None`. Disk is not touched.
pub(super) fn synced_rest(root: &Path, rest: &str) -> Option<PathBuf> {
    if rest.contains('\0') || rest.split(separators()).any(|seg| seg == "..") {
        return None;
    }
    let trimmed = rest.trim_matches(separators());
    if trimmed.is_empty() {
        return Some(root.to_path_buf());
    }
    Path::new(trimmed).components().all(|c| matches!(c, Component::Normal(_) | Component::CurDir)).then(|| root.join(trimmed))
}

/// The matches of `source:rest`: the one folder `rest` names up to its last separator, filtered by what follows.
/// `None` when the word is not a source on this computer.
pub(super) fn cloud_complete(home: &Path, query: &str, archive: &dyn Fn() -> Option<Archive>) -> Option<Vec<PathMatch>> {
    let (word, rest) = split_source(query)?;
    let target = target(home, word, archive)?;
    let cut = rest.rfind(separators()).map_or(0, |i| i + 1);
    let (folder, last) = rest.split_at(cut);
    let shown_folder = format!("{word}:{folder}");
    Some(match target {
        Target::Synced(root) => {
            let Some(dir) = synced_rest(&root, folder) else { return Some(Vec::new()) };
            let Ok(read) = fs::read_dir(&dir) else { return Some(Vec::new()) };
            let rows = read
                .filter_map(Result::ok)
                .take(MAX_ENTRIES)
                .filter_map(|e| {
                    let name = e.file_name().to_string_lossy().into_owned();
                    let rank = name_rank(&name, last)?;
                    let full = e.path();
                    let is_dir = fs::metadata(&full).is_ok_and(|m| m.is_dir());
                    let shown = format!("{shown_folder}{name}{}", if is_dir { "/" } else { "" });
                    Some((rank, PathMatch { path: plain(&full).display().to_string(), shown, dir: is_dir }))
                })
                .collect();
            finish(rows)
        }
        Target::Archive(a) => {
            if archive_rest(rest).is_none() {
                return Some(Vec::new());
            }
            let dir = folder.trim_end_matches('/');
            let Some(names) = archive_list(&a, dir) else { return Some(Vec::new()) };
            let rows = names
                .iter()
                .filter_map(|(name, is_dir)| {
                    let rank = name_rank(name, last)?;
                    let shown = format!("{shown_folder}{name}{}", if *is_dir { "/" } else { "" });
                    let path = format!("{}/{name}", archive_remote(dir));
                    Some((rank, PathMatch { path, shown, dir: *is_dir }))
                })
                .collect();
            finish(rows)
        }
    })
}

/// What a tag is: an ordinary path, or `source:rest` (naming an existing file or folder, or nothing).
pub(super) enum Tag {
    Ordinary,
    Source(Option<PathMatch>),
}

/// A `source:rest` tag as an existing file or folder; [`Tag::Ordinary`] when its word is not a source here. Names only:
/// a file is never fetched.
pub(super) fn cloud_tag(home: &Path, tag: &str, archive: &dyn Fn() -> Option<Archive>) -> Tag {
    let Some((word, rest)) = split_source(tag) else { return Tag::Ordinary };
    let Some(target) = target(home, word, archive) else { return Tag::Ordinary };
    Tag::Source(match target {
        Target::Synced(root) => synced_rest(&root, rest).and_then(|path| {
            let meta = fs::metadata(&path).ok()?;
            Some(PathMatch { path: plain(&path).display().to_string(), shown: tag.to_owned(), dir: meta.is_dir() })
        }),
        Target::Archive(a) => archive_rest(rest).and_then(|rest| {
            let clean = rest.trim_end_matches('/');
            if clean.is_empty() {
                return Some(PathMatch { path: ARCHIVE_ROOT.to_owned(), shown: tag.to_owned(), dir: true });
            }
            let (parent, name) = clean.rsplit_once('/').unwrap_or(("", clean));
            let list = archive_list(&a, parent)?;
            let (_, is_dir) = list.iter().find(|(n, _)| n == name)?;
            Some(PathMatch { path: archive_remote(clean), shown: tag.to_owned(), dir: *is_dir })
        }),
    })
}
