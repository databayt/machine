use std::{
    fs,
    path::{Component, Path, PathBuf},
    process::Command,
};

use super::{
    archive::{Archive, archive_now},
    cloud::{Tag, cloud_complete, cloud_tag},
    config::{MAX_ENTRIES, MAX_MATCHES, MAX_TAGS, PROJECT_TTL, SKIPPED},
    sandbox::plain,
    types::PathMatch,
};

pub(super) fn separators() -> &'static [char] {
    if cfg!(windows) { &['/', '\\'] } else { &['/'] }
}

/// `path` with `.` and `..` folded away lexically (no disk access, so a link is not followed).
pub(super) fn lexical(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in path.components() {
        match c {
            Component::CurDir => {}
            Component::ParentDir => {
                if !out.pop() {
                    out.push("..");
                }
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

/// What `text` (a folder part or a whole tag) names on disk: `~` is the home folder, an absolute path stands,
/// anything else starts at `base`, else home. `None` for an empty text or one with a NUL.
fn expand(home: &Path, base: Option<&Path>, text: &str) -> Option<PathBuf> {
    if text.contains('\0') {
        return None;
    }
    let rest = |t: &str| t.trim_start_matches(separators()).to_owned();
    let path = if text == "~" {
        home.to_path_buf()
    } else if let Some(r) = text.strip_prefix("~/").or_else(|| cfg!(windows).then(|| text.strip_prefix("~\\")).flatten()) {
        home.join(rest(r))
    } else if Path::new(text).is_absolute() {
        PathBuf::from(text)
    } else {
        base.unwrap_or(home).join(text)
    };
    Some(lexical(&path))
}

/// The paths a query after `@` offers. The folder part is listed and the last part filters it: case-insensitive,
/// names that start with it before names that contain it, folders first, then by name; at most 50. Hidden names
/// only when the last part starts with `.`; `.git`, `node_modules`, `target` and `.next` only when it starts with
/// their name. Names only: no file is opened. A missing or unreadable folder gives nothing. Reads at most
/// [`MAX_ENTRIES`] entries.
pub(super) fn complete_in(home: &Path, base: Option<&Path>, query: &str) -> Vec<PathMatch> {
    let query = if query == "~" { "~/" } else { query };
    let cut = query.rfind(separators()).map_or(0, |i| i + query[i..].chars().next().map_or(1, char::len_utf8));
    let (folder, last) = query.split_at(cut);
    let Some(dir) = (if folder.is_empty() { Some(base.unwrap_or(home).to_path_buf()) } else { expand(home, base, folder) }) else {
        return Vec::new();
    };
    let Ok(read) = fs::read_dir(&dir) else {
        return Vec::new();
    };
    // The separator the person typed last (the folder part ends with it).
    let sep = folder.chars().next_back().filter(|c| separators().contains(c)).unwrap_or('/');
    let rows: Vec<(u8, PathMatch)> = read
        .filter_map(Result::ok)
        .take(MAX_ENTRIES)
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            let rank = name_rank(&name, last)?;
            let full = e.path();
            let is_dir = fs::metadata(&full).is_ok_and(|m| m.is_dir());
            let shown = format!("{folder}{name}{}", if is_dir { sep.to_string() } else { String::new() });
            Some((rank, PathMatch { path: plain(&full).display().to_string(), shown, dir: is_dir }))
        })
        .collect();
    finish(rows)
}

/// How well a folder entry `name` answers the last typed part `last`: 0 starts with it, 1 holds it (case-insensitive),
/// `None` no match or never offered (hidden names unless `last` starts with `.`; `.git`, `node_modules`, `target`,
/// `.next` unless `last` starts with their name).
pub(super) fn name_rank(name: &str, last: &str) -> Option<u8> {
    if (name.starts_with('.') && !last.starts_with('.')) || (SKIPPED.contains(&name) && !last.starts_with(name)) {
        return None;
    }
    let (lower, want) = (name.to_lowercase(), last.to_lowercase());
    if lower.starts_with(&want) {
        Some(0)
    } else if lower.contains(&want) {
        Some(1)
    } else {
        None
    }
}

/// Better rank first, folders first, then by name; at most 50.
pub(super) fn finish(mut rows: Vec<(u8, PathMatch)>) -> Vec<PathMatch> {
    rows.sort_by(|a, b| {
        a.0.cmp(&b.0)
            .then_with(|| b.1.dir.cmp(&a.1.dir))
            .then_with(|| a.1.shown.to_lowercase().cmp(&b.1.shown.to_lowercase()))
            .then_with(|| a.1.shown.cmp(&b.1.shown))
    });
    rows.into_iter().take(MAX_MATCHES).map(|(_, m)| m).collect()
}

type ProjectList = std::sync::Arc<Vec<(String, bool)>>;
static PROJECT: std::sync::Mutex<Option<(PathBuf, std::time::Instant, ProjectList)>> = std::sync::Mutex::new(None);

/// Every file of the repo at `base` (tracked, and new ones git does not ignore) and the folders they sit in, as
/// `(relative path, is folder)`. Empty when git cannot say.
fn project_list(base: &Path) -> ProjectList {
    let mut kept = PROJECT.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    if let Some((dir, at, list)) = kept.as_ref()
        && dir == base
        && at.elapsed() < PROJECT_TTL
    {
        return list.clone();
    }
    let mut git = crate::quiet::hidden(Command::new("git"));
    git.arg("-C").arg(base).args(["ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
    let out = git.output().ok().filter(|o| o.status.success()).map(|o| o.stdout).unwrap_or_default();
    let mut all = std::collections::BTreeSet::new();
    for file in String::from_utf8_lossy(&out).split('\0').filter(|f| !f.is_empty()) {
        all.insert((file.to_owned(), false));
        for (i, _) in file.match_indices('/') {
            all.insert((file[..i].to_owned(), true));
        }
    }
    let list: ProjectList = std::sync::Arc::new(all.into_iter().collect());
    *kept = Some((base.to_path_buf(), std::time::Instant::now(), list.clone()));
    list
}

/// How well `path` answers `want` (both lowercase), best first: the name is it, starts with it, holds it, the path holds
/// it, or the path has its letters in order. `None`: no match.
fn project_rank(path: &str, want: &str) -> Option<u8> {
    let name = path.rsplit('/').next().unwrap_or(path);
    let stem = name.split_once('.').map_or(name, |(s, _)| s);
    if name == want || stem == want {
        return Some(0);
    }
    if name.starts_with(want) {
        return Some(1);
    }
    if name.contains(want) {
        return Some(2);
    }
    if path.contains(want) {
        return Some(3);
    }
    let mut letters = path.chars();
    want.chars().all(|w| letters.any(|c| c == w)).then_some(4)
}

/// The files and folders anywhere in the repo at `base` that a typed word finds, like the Claude Code CLI's "@": the best
/// match first, then the shorter path; at most 50. A file deleted but still tracked is left out.
fn search_project(base: &Path, query: &str) -> Vec<PathMatch> {
    let want = query.to_lowercase();
    let list = project_list(base);
    let mut hits: Vec<(u8, &(String, bool))> = list.iter().filter_map(|e| project_rank(&e.0.to_lowercase(), &want).map(|r| (r, e))).collect();
    hits.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.0.len().cmp(&b.1.0.len())).then_with(|| a.1.cmp(b.1)));
    hits.into_iter()
        .filter_map(|(_, (rel, dir))| {
            let full = base.join(rel);
            full.exists().then(|| PathMatch { path: plain(&full).display().to_string(), shown: if *dir { format!("{rel}/") } else { rel.clone() }, dir: *dir })
        })
        .take(MAX_MATCHES)
        .collect()
}

/// What "@query" offers: a path (`~/`, `/`, `./`, or one that lists something) walks the folders; a word searches the
/// whole selected repo, and a path that lists nothing does too.
pub(super) fn offer(home: &Path, base: Option<&Path>, query: &str) -> Vec<PathMatch> {
    offer_with(home, base, query, &archive_now)
}

/// [`offer`] with the company archive handed in (looked up only when the query names it).
pub(super) fn offer_with(home: &Path, base: Option<&Path>, query: &str, archive: &dyn Fn() -> Option<Archive>) -> Vec<PathMatch> {
    if let Some(found) = cloud_complete(home, query, archive) {
        return found;
    }
    let Some(repo) = base.filter(|_| !query.is_empty() && !query.starts_with(['~', '.', '/', '\\']) && !Path::new(query).is_absolute()) else {
        return complete_in(home, base, query);
    };
    let walk = || complete_in(home, base, query);
    let search = || search_project(repo, query);
    let first = if query.contains(separators()) { walk() } else { search() };
    if !first.is_empty() {
        return first;
    }
    if query.contains(separators()) { search() } else { walk() }
}

/// Each tag as an existing file or folder, in order, else `None` (a `<source>:` tag is read through [`cloud_tag`]). At most 20 are read; the rest are `None`.
pub(super) fn tags_in(home: &Path, base: Option<&Path>, tags: &[String]) -> Vec<Option<PathMatch>> {
    tags_with(home, base, tags, &archive_now)
}

/// [`tags_in`] with the company archive handed in.
pub(super) fn tags_with(home: &Path, base: Option<&Path>, tags: &[String], archive: &dyn Fn() -> Option<Archive>) -> Vec<Option<PathMatch>> {
    tags.iter()
        .enumerate()
        .map(|(i, tag)| {
            if i >= MAX_TAGS || tag.trim().is_empty() {
                return None;
            }
            if let Tag::Source(found) = cloud_tag(home, tag, archive) {
                return found;
            }
            let path = expand(home, base, tag)?;
            let meta = fs::metadata(&path).ok()?;
            Some(PathMatch { path: plain(&path).display().to_string(), shown: tag.clone(), dir: meta.is_dir() })
        })
        .collect()
}
