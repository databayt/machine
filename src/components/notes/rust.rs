//! notes — Markdown notes in `Documents/Kun/notes`, synced with kun.
//!
//! The folder is the truth on this computer: a note is a `.md` file, and any editor may change it.
//! Every minute (and a moment after a write or a delete here) the machine pulls what changed on
//! kun and pushes what changed here (`sync.rs`). Two edits to one note never overwrite each other:
//! the local text is kept in a conflict copy beside it. The page hears `notes:changed` (a
//! `SyncReport`) whenever the pull changed the folder.

use std::{
    path::PathBuf,
    sync::{LazyLock, OnceLock},
    time::Duration,
};

use tauri::{
    Emitter, Runtime,
    plugin::{Builder, TauriPlugin},
};

#[path = "model.rs"]
pub mod model;
#[path = "store.rs"]
pub mod store;
#[path = "sync.rs"]
pub mod sync;

use crate::network::api::{ApiError, HttpApi};
use model::{NoteFile, NotesError, SyncReport};
use store::{Local, MAX_BODY};

/// How often the folder syncs while the app runs.
const INTERVAL: Duration = Duration::from_mins(1);
/// After a write or a delete, wait this long for more typing before syncing.
const DEBOUNCE: Duration = Duration::from_secs(3);

/// The notes folder (created on first use).
///
/// # Errors
/// When the folder cannot be created.
pub fn notes_dir() -> Result<PathBuf, NotesError> {
    store::notes_dir()
}

type Emit = Box<dyn Fn(&str, serde_json::Value) + Send + Sync>;

static EMIT: OnceLock<Emit> = OnceLock::new();
/// A write or delete asks for a sync; the loop answers after [`DEBOUNCE`].
static KICK: LazyLock<tokio::sync::Notify> = LazyLock::new(tokio::sync::Notify::new);
/// One sync at a time: the timer, a kick and `sync` never overlap.
static RUNNING: LazyLock<tokio::sync::Mutex<()>> = LazyLock::new(|| tokio::sync::Mutex::new(()));

fn emit(event: &str, payload: serde_json::Value) {
    if let Some(f) = EMIT.get() {
        f(event, payload);
    }
}

fn login() -> String {
    crate::settings::load().map(|s| s.login).unwrap_or_default()
}

async fn run_real() -> Result<SyncReport, NotesError> {
    let _one_at_a_time = RUNNING.lock().await;
    let dir = notes_dir()?;
    let api = HttpApi::from_process()?;
    let report = sync::run(&api, &dir, &login(), &store::now_iso()).await?;
    if report.changed_here() {
        emit("notes:changed", serde_json::to_value(&report).unwrap_or_default());
    }
    Ok(report)
}

async fn background() {
    // Let the window come up first.
    tokio::time::sleep(Duration::from_secs(8)).await;
    loop {
        match run_real().await {
            Ok(_) => {}
            Err(NotesError::Api(ApiError::NoToken)) => {
                tracing::debug!("no machine token yet; notes not synced");
            }
            Err(e) => tracing::warn!("notes sync failed: {e}"),
        }
        tokio::select! {
            () = tokio::time::sleep(INTERVAL) => {}
            () = KICK.notified() => tokio::time::sleep(DEBOUNCE).await,
        }
    }
}

/// `dir` — the absolute path of the notes folder.
#[tauri::command]
async fn dir() -> Result<String, NotesError> {
    Ok(notes_dir()?.display().to_string())
}

/// `list` — every note, newest first.
#[tauri::command]
async fn list() -> Result<Vec<NoteFile>, NotesError> {
    Ok(store::list_in(&notes_dir()?))
}

/// `read` — a note's raw text.
#[tauri::command]
async fn read(path: String) -> Result<String, NotesError> {
    store::check_path(&path)?;
    let file = store::file_of(&notes_dir()?, &path);
    match std::fs::read(&file) {
        Ok(b) if b.len() <= MAX_BODY => {
            String::from_utf8(b).map_err(|_| NotesError::Invalid("the note is not UTF-8 text"))
        }
        Ok(_) => Err(NotesError::Invalid("the note is over 256 KiB")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Err(NotesError::NotFound(path)),
        Err(e) => Err(NotesError::Io(format!("{path}: {e}"))),
    }
}

/// `write` — saves a note (atomic), then syncs soon.
#[tauri::command]
async fn write(path: String, body: String) -> Result<NoteFile, NotesError> {
    store::check_path(&path)?;
    if body.len() > MAX_BODY {
        return Err(NotesError::Invalid("a note is at most 256 KiB"));
    }
    let file = store::file_of(&notes_dir()?, &path);
    store::write_atomic(&file, body.as_bytes())?;
    KICK.notify_one();
    Ok(store::note_file(&Local { path, file }))
}

/// `create` — a new note named from its title, optionally tied to a mail or an event.
#[tauri::command]
async fn create(
    title: String,
    mail: Option<String>,
    event: Option<String>,
) -> Result<NoteFile, NotesError> {
    let note = store::create_in(&notes_dir()?, &title, mail, event, &store::now_iso())?;
    KICK.notify_one();
    Ok(note)
}

/// `remove` — deletes the file here; the next sync tells kun.
#[tauri::command]
async fn remove(path: String) -> Result<(), NotesError> {
    store::check_path(&path)?;
    let dir = notes_dir()?;
    let file = store::file_of(&dir, &path);
    match std::fs::remove_file(&file) {
        Ok(()) => store::prune(&dir, &file),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(NotesError::Io(format!("{path}: {e}"))),
    }
    KICK.notify_one();
    Ok(())
}

/// `linked` — the notes tied to a mail (Message-ID) or an event (UID).
#[tauri::command]
async fn linked(mail: Option<String>, event: Option<String>) -> Result<Vec<NoteFile>, NotesError> {
    Ok(store::linked_in(&notes_dir()?, mail.as_deref(), event.as_deref()))
}

/// `sync` — pulls and pushes now.
#[tauri::command]
async fn sync() -> Result<SyncReport, NotesError> {
    run_real().await
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("notes")
        .invoke_handler(tauri::generate_handler![dir, list, read, write, create, remove, linked, sync])
        .setup(|app, _api| {
            let handle = app.clone();
            let _ = EMIT.set(Box::new(move |event, payload| {
                if let Err(e) = handle.emit(event, payload) {
                    tracing::debug!("could not emit {event}: {e}");
                }
            }));
            tauri::async_runtime::spawn(background());
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
