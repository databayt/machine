use std::{
    fs,
    path::{Path, PathBuf},
};

use super::{
    config::FIXED_IDS,
    types::{Source, SourceKind},
};

/// A synced cloud folder on this computer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Synced {
    pub id: String,
    pub name: String,
    /// Canonical.
    pub root: PathBuf,
}

/// A service name as a short lowercase id: its ASCII letters and digits.
fn slug(service: &str) -> String {
    service.chars().filter(char::is_ascii_alphanumeric).map(|c| c.to_ascii_lowercase()).collect()
}

/// The service a folder of `~/Library/CloudStorage` belongs to: `GoogleDrive-name@mail.com` is Google Drive. The
/// account part is dropped here and never shown.
fn cloud_service(folder: &str) -> Option<(String, String)> {
    let service: String = folder.chars().take_while(|c| !matches!(c, '-' | '@')).collect();
    let (id, name) = match service.as_str() {
        "GoogleDrive" => ("drive".to_owned(), "Google Drive".to_owned()),
        "OneDrive" => ("onedrive".to_owned(), "OneDrive".to_owned()),
        "Dropbox" => ("dropbox".to_owned(), "Dropbox".to_owned()),
        "Box" => ("box".to_owned(), "Box".to_owned()),
        other => (slug(other), other.to_owned()),
    };
    (id.len() >= 2).then_some((id, name))
}

/// The synced cloud folders under `home`: the services in `~/Library/CloudStorage`, iCloud Drive, and the folders the
/// desktop clients make in the home folder (`Dropbox`, `OneDrive`, `Google Drive`, `iCloudDrive`). A second one of an id
/// is `id-2`. Folders only; nothing is read inside them.
pub(crate) fn synced_in(home: &Path) -> Vec<Synced> {
    let mut found: Vec<(String, String, PathBuf)> = Vec::new();
    let is_dir = |p: &Path| fs::metadata(p).is_ok_and(|m| m.is_dir());
    if let Ok(read) = fs::read_dir(home.join("Library").join("CloudStorage")) {
        let mut names: Vec<String> = read.filter_map(Result::ok).map(|e| e.file_name().to_string_lossy().into_owned()).filter(|n| !n.starts_with('.')).collect();
        names.sort();
        for n in names {
            let path = home.join("Library").join("CloudStorage").join(&n);
            if let Some((id, name)) = cloud_service(&n).filter(|_| is_dir(&path)) {
                found.push((id, name, path));
            }
        }
    }
    let icloud = home.join("Library").join("Mobile Documents").join("com~apple~CloudDocs");
    if is_dir(&icloud) {
        found.push(("icloud".to_owned(), "iCloud Drive".to_owned(), icloud));
    }
    for (id, name, dir) in [("drive", "Google Drive", "Google Drive"), ("onedrive", "OneDrive", "OneDrive"), ("dropbox", "Dropbox", "Dropbox"), ("icloud", "iCloud Drive", "iCloudDrive")] {
        let path = home.join(dir);
        if is_dir(&path) {
            found.push((id.to_owned(), name.to_owned(), path));
        }
    }
    let mut out: Vec<Synced> = Vec::new();
    for (id, name, path) in found {
        let root = fs::canonicalize(&path).unwrap_or(path);
        if out.iter().any(|s| s.root == root) {
            continue;
        }
        let n = (1u32..1000).find(|n| {
            let candidate = if *n == 1 { id.clone() } else { format!("{id}-{n}") };
            !FIXED_IDS.contains(&candidate.as_str()) && !out.iter().any(|s| s.id == candidate)
        });
        let Some(n) = n else { continue };
        let (id, name) = if n == 1 { (id, name) } else { (format!("{id}-{n}"), format!("{name} ({n})")) };
        out.push(Synced { id, name, root });
    }
    out
}

/// The canonical roots of the synced cloud folders under `home`.
pub(crate) fn synced_roots(home: &Path) -> Vec<PathBuf> {
    synced_in(home).into_iter().map(|s| s.root).collect()
}

/// The sources that exist on this computer under `home`, the archive left out (see [`sources_now`]).
pub(super) fn sources_in(home: &Path) -> Vec<Source> {
    let mut out = vec![
        Source { id: "home".into(), name: "Home".into(), kind: SourceKind::Disk },
        Source { id: "disk".into(), name: "Disk".into(), kind: SourceKind::Disk },
    ];
    out.extend(synced_in(home).into_iter().map(|s| Source { id: s.id, name: s.name, kind: SourceKind::Cloud }));
    out
}
