//! `ondevice::unpack` — a runner archive into a new, empty folder, refusing anything that would land outside it.
//!
//! Written by hand over `tar`, `flate2` and `zip` (not their `unpack`): every entry's name is checked first, so an absolute
//! path, a `..`, a drive letter or a backslash never reaches the disk; a link must point at something inside the folder
//! (the macOS and Linux builds ship `libggml.dylib -> libggml.1.dylib` style links, so links are allowed, not blindly);
//! nothing is written through a link the archive made; devices, pipes and hard links to files that are not there are
//! refused; and the number of entries and the unpacked size are capped.

use std::{
    collections::HashSet,
    fs::{self, File, OpenOptions},
    io::{self, Read},
    path::{Component, Path, PathBuf},
};

use super::catalog::Pack;

/// More than the real archives hold (about 60 entries, 45 MB) by a wide margin, and far less than a bomb.
pub const MAX_ENTRIES: usize = 4096;
pub const MAX_BYTES: u64 = 1 << 30;

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum UnpackError {
    #[error("the archive has an entry that would land outside its folder: {0}")]
    Escape(String),
    #[error("the archive has an entry of a kind that is not allowed: {0}")]
    Kind(String),
    #[error("the archive is too big or has too many entries")]
    TooBig,
    #[error("the folder to unpack into is not empty")]
    NotEmpty,
    #[error("the archive is damaged: {0}")]
    Format(String),
    #[error("disk error: {0}")]
    Io(String),
}

impl From<io::Error> for UnpackError {
    fn from(e: io::Error) -> Self {
        Self::Io(e.to_string())
    }
}

/// An entry's name as a relative path of plain components. `None` for an empty name (the folder itself, `./`).
///
/// # Errors
/// Absolute paths, `..`, drive letters, backslashes, colons and NUL are refused.
pub fn safe_rel(name: &str) -> Result<Option<PathBuf>, UnpackError> {
    if name.contains(['\\', ':', '\0']) || name.starts_with('/') {
        return Err(UnpackError::Escape(name.to_owned()));
    }
    let mut out = PathBuf::new();
    for c in Path::new(name).components() {
        match c {
            Component::Normal(p) => out.push(p),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => return Err(UnpackError::Escape(name.to_owned())),
        }
    }
    Ok(if out.as_os_str().is_empty() { None } else { Some(out) })
}

/// Where a link at `at` (relative to the folder) lands, if it stays inside: the target resolved lexically from the link's own folder.
///
/// # Errors
/// An absolute target, one that climbs out of the folder, or an empty one.
pub fn link_target(at: &Path, target: &str) -> Result<PathBuf, UnpackError> {
    let bad = || UnpackError::Escape(format!("{} -> {target}", at.display()));
    if target.is_empty() || target.contains(['\\', ':', '\0']) || target.starts_with('/') {
        return Err(bad());
    }
    let mut parts: Vec<std::ffi::OsString> = at.parent().map(|p| p.components().map(|c| c.as_os_str().to_owned()).collect()).unwrap_or_default();
    for c in Path::new(target).components() {
        match c {
            Component::Normal(p) => parts.push(p.to_owned()),
            Component::CurDir => {}
            Component::ParentDir => {
                parts.pop().ok_or_else(bad)?;
            }
            Component::RootDir | Component::Prefix(_) => return Err(bad()),
        }
    }
    if parts.is_empty() { Err(bad()) } else { Ok(parts.iter().collect()) }
}

/// What has been made so far: the links (nothing may be written through one) and the running totals.
#[derive(Default)]
struct Seen {
    links: HashSet<PathBuf>,
    entries: usize,
    bytes: u64,
}

impl Seen {
    fn count(&mut self) -> Result<(), UnpackError> {
        self.entries += 1;
        if self.entries > MAX_ENTRIES { Err(UnpackError::TooBig) } else { Ok(()) }
    }
    /// An entry may not sit on, or under, a link the archive made.
    fn clear_of_links(&self, rel: &Path, name: &str) -> Result<(), UnpackError> {
        if rel.ancestors().any(|a| self.links.contains(a)) { Err(UnpackError::Escape(format!("{name} (through a link)"))) } else { Ok(()) }
    }
    fn room(&self) -> u64 {
        MAX_BYTES.saturating_sub(self.bytes)
    }
}

fn write_file(path: &Path, from: &mut impl Read, executable: bool, seen: &mut Seen) -> Result<(), UnpackError> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    // `create_new`: a name that is already there (a link, or an earlier entry) is never opened through.
    let mut out = OpenOptions::new().write(true).create_new(true).open(path)?;
    let room = seen.room();
    let n = io::copy(&mut from.take(room + 1), &mut out)?;
    if n > room {
        return Err(UnpackError::TooBig);
    }
    seen.bytes += n;
    drop(out);
    set_mode(path, executable)?;
    Ok(())
}

#[cfg(unix)]
fn set_mode(path: &Path, executable: bool) -> Result<(), UnpackError> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(if executable { 0o755 } else { 0o644 }))?;
    Ok(())
}

#[cfg(not(unix))]
fn set_mode(_: &Path, _: bool) -> Result<(), UnpackError> {
    Ok(())
}

#[cfg(unix)]
fn make_link(target: &str, at: &Path) -> Result<(), UnpackError> {
    if let Some(dir) = at.parent() {
        fs::create_dir_all(dir)?;
    }
    std::os::unix::fs::symlink(target, at)?;
    Ok(())
}

#[cfg(not(unix))]
fn make_link(_: &str, at: &Path) -> Result<(), UnpackError> {
    Err(UnpackError::Kind(format!("a link ({})", at.display())))
}

/// Unpacks `archive` into `dest`, which must exist and be empty.
///
/// # Errors
/// Any entry that is refused (see the module), a damaged archive, or a disk error. What was written stays: the caller
/// unpacks into a folder of its own and deletes it on failure.
pub fn unpack(archive: &Path, pack: Pack, dest: &Path) -> Result<(), UnpackError> {
    if fs::read_dir(dest)?.next().is_some() {
        return Err(UnpackError::NotEmpty);
    }
    match pack {
        Pack::TarGz => unpack_tar(File::open(archive)?, dest),
        Pack::Zip => unpack_zip(File::open(archive)?, dest),
    }
}

fn unpack_tar(file: File, dest: &Path) -> Result<(), UnpackError> {
    use tar::EntryType;
    let mut seen = Seen::default();
    let mut tar = tar::Archive::new(flate2::read::GzDecoder::new(file));
    for entry in tar.entries().map_err(|e| UnpackError::Format(e.to_string()))? {
        let mut entry = entry.map_err(|e| UnpackError::Format(e.to_string()))?;
        seen.count()?;
        let name = entry.path().map_err(|e| UnpackError::Format(e.to_string()))?.to_str().map(str::to_owned).ok_or_else(|| UnpackError::Escape("a name that is not text".into()))?;
        let kind = entry.header().entry_type();
        if matches!(kind, EntryType::XGlobalHeader | EntryType::XHeader) {
            continue;
        }
        let Some(rel) = safe_rel(&name)? else { continue };
        seen.clear_of_links(&rel, &name)?;
        let at = dest.join(&rel);
        match kind {
            EntryType::Directory => fs::create_dir_all(&at)?,
            EntryType::Regular | EntryType::Continuous => {
                let exec = entry.header().mode().is_ok_and(|m| m & 0o111 != 0);
                write_file(&at, &mut entry, exec, &mut seen)?;
            }
            EntryType::Symlink => {
                let target = entry.link_name().map_err(|e| UnpackError::Format(e.to_string()))?.and_then(|t| t.to_str().map(str::to_owned)).ok_or_else(|| UnpackError::Escape(format!("{name} -> (no target)")))?;
                let lands = link_target(&rel, &target)?;
                // A target may not pass through another link: the lexical answer would not be where it really goes.
                if lands.ancestors().skip(1).any(|a| seen.links.contains(a)) {
                    return Err(UnpackError::Escape(format!("{name} -> {target} (through a link)")));
                }
                make_link(&target, &at)?;
                seen.links.insert(rel);
            }
            EntryType::Link => {
                // A hard link is a copy of a file already unpacked, named inside the folder.
                let target = entry.link_name().map_err(|e| UnpackError::Format(e.to_string()))?.and_then(|t| t.to_str().map(str::to_owned)).ok_or_else(|| UnpackError::Escape(format!("{name} -> (no target)")))?;
                let from = safe_rel(&target)?.ok_or_else(|| UnpackError::Escape(target.clone()))?;
                seen.clear_of_links(&from, &target)?;
                let src = dest.join(&from);
                if !src.is_file() {
                    return Err(UnpackError::Escape(format!("{name} -> {target} (not a file of the archive)")));
                }
                let exec = entry.header().mode().is_ok_and(|m| m & 0o111 != 0);
                write_file(&at, &mut File::open(&src)?, exec, &mut seen)?;
            }
            other => return Err(UnpackError::Kind(format!("{name} ({other:?})"))),
        }
    }
    Ok(())
}

fn unpack_zip(file: File, dest: &Path) -> Result<(), UnpackError> {
    let mut zip = zip::ZipArchive::new(file).map_err(|e| UnpackError::Format(e.to_string()))?;
    let mut seen = Seen::default();
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| UnpackError::Format(e.to_string()))?;
        seen.count()?;
        let name = entry.name().map_err(|e| UnpackError::Format(e.to_string()))?.into_owned();
        // The unix bits, when the writer recorded them: a link, a device or a pipe is not a file of a runner.
        if let Some(mode) = entry.unix_mode()
            && !matches!(mode & 0o170_000, 0 | 0o100_000 | 0o040_000)
        {
            return Err(UnpackError::Kind(format!("{name} (mode {mode:o})")));
        }
        if entry.is_symlink() {
            return Err(UnpackError::Kind(format!("{name} (a link)")));
        }
        let Some(rel) = safe_rel(&name)? else { continue };
        let at = dest.join(&rel);
        if entry.is_dir() {
            fs::create_dir_all(&at)?;
        } else {
            let exec = entry.unix_mode().is_some_and(|m| m & 0o111 != 0);
            write_file(&at, &mut entry, exec, &mut seen)?;
        }
    }
    Ok(())
}

/// The runner's executable inside an unpacked folder: found by name, not by a layout this code has not seen
/// (the macOS build nests everything one folder down; the Windows layout is not checked here).
#[must_use]
pub fn find_binary(dir: &Path, name: &str) -> Option<PathBuf> {
    walkdir::WalkDir::new(dir).max_depth(4).into_iter().filter_map(Result::ok).find(|e| e.file_type().is_file() && e.file_name() == name).map(walkdir::DirEntry::into_path)
}

#[cfg(test)]
#[path = "unpack_test.rs"]
mod tests;
