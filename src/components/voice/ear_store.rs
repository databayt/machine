//! What was learned of the owner's voice, on disk: `voice-id.json` in the machine folder (`KUN_HOME` is respected by the
//! caller, which passes the folder). Numbers only: a version, the speaker model's sha256 (another model means start
//! again), and the learner's state. Mode 0600 on unix, set when the file is made, and written through a temp file and a
//! rename. A file that is missing, damaged or from another model is simply nothing learned: loading never fails.
//! The switch (`voice-learn.json`) is a separate file so that Forget, which deletes this one, leaves the choice alone.

use std::{
    fs::{self, OpenOptions},
    io::{self, Write as _},
    path::Path,
};

use serde::{Deserialize, Serialize};

use super::learn::Learner;

pub const FILE: &str = "voice-id.json";
pub const LEARN_FILE: &str = "voice-learn.json";
pub const VERSION: u32 = 1;
/// A file bigger than this is not ours (a full one is about 200 KB).
const MAX_BYTES: u64 = 4_000_000;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Store {
    pub v: u32,
    pub model: String,
    /// The person has been told once that the voice is known.
    pub told: bool,
    pub learner: Learner,
}

impl Store {
    /// Nothing learned, for `model`.
    #[must_use]
    pub fn empty(model: &str) -> Self {
        Self { v: VERSION, model: model.to_owned(), told: false, learner: Learner::default() }
    }
}

/// What is stored for `model`; nothing learned when there is no file, it is damaged, or it is of another version or model.
#[must_use]
pub fn load(dir: &Path, model: &str) -> Store {
    let read = || -> Option<Store> {
        let path = dir.join(FILE);
        if fs::metadata(&path).ok()?.len() > MAX_BYTES {
            return None;
        }
        let store: Store = serde_json::from_slice(&fs::read(path).ok()?).ok()?;
        (store.v == VERSION && store.model == model && store.learner.sane()).then_some(store)
    };
    read().unwrap_or_else(|| Store::empty(model))
}

/// Writes `store` through a temp file, private to the owner of the computer.
///
/// # Errors
/// When the folder or file cannot be written.
pub fn save(dir: &Path, store: &Store) -> io::Result<()> {
    write_private(dir, FILE, &serde_json::to_vec(store)?)
}

/// Deletes what was learned, and a leftover temp file. A file that is not there is fine.
///
/// # Errors
/// When the file is there and cannot be deleted.
pub fn forget(dir: &Path) -> io::Result<()> {
    let _ = fs::remove_file(dir.join(format!("{FILE}.tmp")));
    match fs::remove_file(dir.join(FILE)) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

/// Whether voice learning is on: the default, until the person turns it off.
#[must_use]
pub fn load_on(dir: &Path) -> bool {
    #[derive(Deserialize)]
    struct Flag {
        on: bool,
    }
    fs::read(dir.join(LEARN_FILE)).ok().and_then(|b| serde_json::from_slice::<Flag>(&b).ok()).is_none_or(|f| f.on)
}

/// Saves the switch.
///
/// # Errors
/// When the folder or file cannot be written.
pub fn save_on(dir: &Path, on: bool) -> io::Result<()> {
    write_private(dir, LEARN_FILE, format!("{{\"on\":{on}}}").as_bytes())
}

/// `name` in `dir`, whole or not at all: a fresh temp file (mode 0600 on unix, which only applies when a file is made, so
/// a stale one is removed first), then a rename.
fn write_private(dir: &Path, name: &str, bytes: &[u8]) -> io::Result<()> {
    fs::create_dir_all(dir)?;
    let tmp = dir.join(format!("{name}.tmp"));
    let _ = fs::remove_file(&tmp);
    let mut file = private(OpenOptions::new().write(true).create_new(true)).open(&tmp)?;
    let written = file.write_all(bytes).and_then(|()| file.sync_all());
    drop(file);
    written.and_then(|()| fs::rename(&tmp, dir.join(name))).inspect_err(|_| {
        let _ = fs::remove_file(&tmp);
    })
}

/// Appends one line to `name` in `dir`; the file is made with mode 0600 on unix.
///
/// # Errors
/// When the folder or file cannot be written.
pub fn append_line(dir: &Path, name: &str, line: &str) -> io::Result<()> {
    fs::create_dir_all(dir)?;
    private(OpenOptions::new().append(true).create(true)).open(dir.join(name))?.write_all(format!("{line}\n").as_bytes())
}

#[cfg(unix)]
fn private(options: &mut OpenOptions) -> &mut OpenOptions {
    std::os::unix::fs::OpenOptionsExt::mode(options, 0o600)
}

#[cfg(not(unix))]
fn private(options: &mut OpenOptions) -> &mut OpenOptions {
    options
}

#[cfg(test)]
#[path = "ear_store_test.rs"]
mod tests;
