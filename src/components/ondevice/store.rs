use std::{fs, path::Path};

use serde::{Deserialize, Serialize};

use super::{catalog::{self, Asset, Dirs}, fit::Fit, serve};
use crate::brain::supervise::SUPERVISOR;

// ---- what is installed ---------------------------------------------------------------------------------------------

/// What this feature has put on disk, kept in `llama/manifest.json`. Remove reads it: a file the person already had
/// (an adopted model) is never listed as ours.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Manifest {
    /// The runner's release.
    pub tag: String,
    /// The runner's executable, relative to `llama/`.
    pub binary: String,
    /// The model file was downloaded by this feature (and may be deleted by it).
    pub model_downloaded: bool,
}

pub(super) fn read_manifest(dirs: &Dirs) -> Option<Manifest> {
    serde_json::from_slice(&fs::read(dirs.manifest()).ok()?).ok()
}

pub(super) fn write_file_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, path)
}

pub(super) fn write_manifest(dirs: &Dirs, m: &Manifest) -> std::io::Result<()> {
    fs::create_dir_all(&dirs.root)?;
    write_file_atomic(&dirs.manifest(), &serde_json::to_vec_pretty(m).unwrap_or_default())
}

pub(super) fn read_fit(dirs: &Dirs) -> Option<Fit> {
    serde_json::from_slice(&fs::read(dirs.fit()).ok()?).ok()
}

pub(super) fn file_len(p: &Path) -> Option<u64> {
    fs::metadata(p).ok().filter(fs::Metadata::is_file).map(|m| m.len())
}

/// The runner is unpacked and its executable is there.
pub(super) fn runner_binary(dirs: &Dirs) -> Option<std::path::PathBuf> {
    let m = read_manifest(dirs)?;
    let bin = dirs.root.join(&m.binary);
    (!m.binary.is_empty() && bin.starts_with(&dirs.root) && bin.is_file()).then_some(bin)
}
// ---- removing ------------------------------------------------------------------------------------------------------

/// Deletes what this feature downloaded and nothing else: the runner folder, its archive, its partial files, the notes it
/// kept, and the model only when it was this feature that downloaded it. A model the person already had is not touched,
/// and neither is any other file in the models folder.
///
/// # Errors
/// A file that cannot be deleted.
pub fn remove_files(dirs: &Dirs, asset: Option<&Asset>) -> std::io::Result<()> {
    let manifest = read_manifest(dirs);
    SUPERVISOR.stop(serve::CHILD);
    let gone = |p: &Path| match fs::remove_file(p) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    };
    if let Some(a) = asset {
        gone(&dirs.archive(a))?;
        gone(&dirs.archive_part(a))?;
    }
    for dir in [dirs.runner(), dirs.root.join(format!("{}.unpack", catalog::RUNNER_TAG))] {
        if dir.starts_with(&dirs.root) && dir != dirs.root {
            match fs::remove_dir_all(&dir) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e),
                _ => {}
            }
        }
    }
    gone(&dirs.model_part())?;
    if manifest.as_ref().is_some_and(|m| m.model_downloaded) {
        gone(&dirs.model())?;
    }
    for f in [dirs.fit(), dirs.manifest(), dirs.log(), dirs.manifest().with_extension("tmp"), dirs.fit().with_extension("tmp")] {
        gone(&f)?;
    }
    // The folder goes when it is empty; it is left alone when something else is in it.
    let _ = fs::remove_dir(&dirs.root);
    Ok(())
}
