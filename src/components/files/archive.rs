use std::{
    io::Read as _,
    path::{Path, PathBuf},
    process::Command,
};

use super::{
    config::{ARCHIVE_REMOTE, ARCHIVE_ROOT, ARCHIVE_TTL, LISTING_TTL, MAX_ENTRIES, MAX_LISTING_BYTES, MAX_LISTINGS, RCLONE_LIMIT},
    types::FilesError,
};

/// `rclone` and how long one call may take.
#[derive(Debug, Clone)]
pub(super) struct Archive {
    pub(super) bin: PathBuf,
    pub(super) limit: std::time::Duration,
}

/// Runs `bin args` and returns its stdout. The call is killed at `limit`; stdin and stderr are closed, and at most
/// [`MAX_LISTING_BYTES`] are read.
fn run_capped(bin: &Path, args: &[&str], limit: std::time::Duration) -> Result<String, FilesError> {
    let mut cmd = crate::quiet::hidden(Command::new(bin));
    cmd.args(args).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::null());
    let mut child = cmd.spawn().map_err(|e| FilesError::Io(e.to_string()))?;
    let mut stdout = child.stdout.take().ok_or_else(|| FilesError::Io("no output".into()))?;
    // The reader is not joined: a killed call can leave a grandchild holding the pipe.
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut bytes = Vec::new();
        let _ = (&mut stdout).take(MAX_LISTING_BYTES).read_to_end(&mut bytes);
        let _ = tx.send(bytes);
    });
    let deadline = std::time::Instant::now() + limit;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if std::time::Instant::now() >= deadline => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(FilesError::Io("the archive did not answer in time".into()));
            }
            Ok(None) => std::thread::sleep(std::time::Duration::from_millis(15)),
            Err(e) => return Err(FilesError::Io(e.to_string())),
        }
    };
    let bytes = rx.recv_timeout(std::time::Duration::from_secs(2)).unwrap_or_default();
    if !status.success() {
        return Err(FilesError::Io("the archive could not be read".into()));
    }
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

/// Whether `rclone listremotes` output names the archive's remote.
pub(super) fn has_archive_remote(output: &str) -> bool {
    output.lines().any(|l| l.trim() == ARCHIVE_REMOTE)
}

/// `Some` when `bin` has the archive remote configured.
pub(super) fn detect_archive(bin: &Path, limit: std::time::Duration) -> Option<Archive> {
    let out = run_capped(bin, &["listremotes"], limit).ok()?;
    has_archive_remote(&out).then(|| Archive { bin: bin.to_path_buf(), limit })
}

type ArchiveCache = Option<(std::time::Instant, Option<Archive>)>;
static ARCHIVE: std::sync::Mutex<ArchiveCache> = std::sync::Mutex::new(None);

/// The company archive when `rclone` is installed and has the `hidrive:` remote; remembered for 10 minutes.
pub(super) fn archive_now() -> Option<Archive> {
    let mut kept = ARCHIVE.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    if let Some((at, found)) = kept.as_ref()
        && at.elapsed() < ARCHIVE_TTL
    {
        return found.clone();
    }
    let found = crate::driver::find_binary("rclone", &crate::driver::search_dirs()).and_then(|bin| detect_archive(&bin, RCLONE_LIMIT));
    *kept = Some((std::time::Instant::now(), found.clone()));
    found
}

/// The path text after `archive:` when it is safe to hand to rclone: no `..`, no control character or backslash, and no
/// leading `-` or `/`.
pub(super) fn archive_rest(rest: &str) -> Option<&str> {
    let bad = rest.starts_with(['-', '/']) || rest.chars().any(|c| c.is_control() || c == '\\') || rest.split('/').any(|seg| seg == "..");
    (!bad).then_some(rest)
}

/// The rclone path of a folder of the archive (`dir` without a trailing slash, empty for the root).
pub(super) fn archive_remote(dir: &str) -> String {
    if dir.is_empty() { ARCHIVE_ROOT.to_owned() } else { format!("{ARCHIVE_ROOT}/{dir}") }
}

type Listing = std::sync::Arc<Vec<(String, bool)>>;
type ListingCache = std::collections::HashMap<(PathBuf, String), (std::time::Instant, Listing)>;
static LISTINGS: std::sync::Mutex<Option<ListingCache>> = std::sync::Mutex::new(None);

/// The names in a folder of the archive as `(name, is folder)`, from `rclone lsf --max-depth 1`; kept for 60 seconds
/// per folder. `None` when rclone fails or times out. Reads names only.
pub(super) fn archive_list(archive: &Archive, dir: &str) -> Option<Listing> {
    let remote = archive_remote(dir);
    let key = (archive.bin.clone(), remote.clone());
    {
        let mut kept = LISTINGS.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        let map = kept.get_or_insert_with(ListingCache::new);
        if let Some((at, list)) = map.get(&key)
            && at.elapsed() < LISTING_TTL
        {
            return Some(list.clone());
        }
    }
    let out = run_capped(&archive.bin, &["lsf", "--max-depth", "1", "--", &remote], archive.limit).ok()?;
    let list: Listing = std::sync::Arc::new(
        out.lines()
            .map(|l| l.trim_end_matches('\r'))
            .filter(|l| !l.is_empty())
            .map(|l| match l.strip_suffix('/') {
                Some(name) => (name.to_owned(), true),
                None => (l.to_owned(), false),
            })
            .take(MAX_ENTRIES)
            .collect(),
    );
    let mut kept = LISTINGS.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let map = kept.get_or_insert_with(ListingCache::new);
    map.retain(|_, (at, _)| at.elapsed() < LISTING_TTL);
    if map.len() >= MAX_LISTINGS {
        map.clear();
    }
    map.insert(key, (std::time::Instant::now(), list.clone()));
    Some(list)
}
