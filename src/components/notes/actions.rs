use tauri::{Runtime, ipc::Invoke};

use super::{
    model::{NoteFile, NotesError, SyncReport},
    notes_dir,
    runner::{KICK, run_real},
    store::{self, Local, MAX_BODY},
};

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

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![dir, list, read, write, create, remove, linked, sync]
}
