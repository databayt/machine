use std::sync::atomic::Ordering;

use tauri::{Runtime, ipc::Invoke};

use super::{
    config::{POOL_LIMIT, POOL_MAX},
    lanes::LaneChoice,
    moves,
    ledger::{self, Entry, Line},
    pool::PoolEntry,
    prepare::{Deps, run},
    prepare_live::Live,
    prepare_types::{PrepareInput, Step},
    queries::{categories_in, packs_now},
    reader,
    recent::{RECENT, RecentRun, recent},
    state::{DIRTY, KICK, login, machine, off_thread, with_index},
    types::{GateError, GatePack},
    vocab::{self, Vocab},
};
use crate::{
    pack::{self, station},
    settings::LaneModels,
};

/// `vocab` — the learned vocabulary (empty defaults when the file is missing).
#[tauri::command]
async fn vocab() -> Result<Vocab, GateError> {
    off_thread(|| Ok(vocab::cached(&vocab::path_beside(&machine()?)))).await
}

/// `packs` — the packs of the departments this machine may use, for scoring.
#[tauri::command]
async fn packs() -> Result<Vec<GatePack>, GateError> {
    off_thread(packs_now).await
}

/// `categories` — the shared category file the gate matches a prompt against.
#[tauri::command]
async fn categories() -> Result<serde_json::Value, GateError> {
    off_thread(|| {
        let kun = pack::kun_dir().map_err(|e| GateError::Pack(e.to_string()))?;
        categories_in(&kun)
    })
    .await
}

/// `record` — appends one prompt to the ledger. The time and the hash are stamped here.
#[tauri::command]
async fn record(line: Line) -> Result<Line, GateError> {
    let done = off_thread(move || {
        let done = ledger::complete(line, &login(), station::iso_utc_ms(station::now_ms()))?;
        ledger::append(&ledger::path_in(&machine()?), &Entry::Line(done.clone()))?;
        Ok(done)
    })
    .await?;
    DIRTY.store(true, Ordering::SeqCst);
    KICK.notify_one();
    Ok(done)
}

/// `finish` — how a prompt's run ended. The reader folds it into the prompt by id.
#[tauri::command]
async fn finish(
    id: String,
    outcome: String,
    ms: u64,
    session_id: Option<String>,
    trace: Option<serde_json::Value>,
) -> Result<(), GateError> {
    if !ledger::valid_outcome(&outcome) {
        return Err(GateError::Invalid("the outcome is pending, ok, fail or fallback"));
    }
    off_thread(move || ledger::append(&ledger::path_in(&machine()?), &Entry::Finish { id, outcome, ms, session_id, trace: ledger::bounded_trace(trace) })).await?;
    DIRTY.store(true, Ordering::SeqCst);
    KICK.notify_one();
    Ok(())
}

/// `record_reject` — the person undid an autocorrect (`from` was changed to `to`, they put it back).
/// Local only: it is never uploaded, only read by the learn step.
#[tauri::command]
async fn record_reject(from: String, to: String, source: String) -> Result<(), GateError> {
    off_thread(move || {
        let entry = ledger::reject_entry(station::now_ms(), &from, &to, &source)?;
        ledger::append(&ledger::path_in(&machine()?), &entry)
    })
    .await
}

/// `record_edit` — a dictated word was changed before the send. Local only.
#[tauri::command]
async fn record_edit(heard: String, sent: String, dept: String) -> Result<(), GateError> {
    off_thread(move || {
        let entry = ledger::edit_entry(station::now_ms(), &heard, &sent, &dept)?;
        ledger::append(&ledger::path_in(&machine()?), &entry)
    })
    .await
}

/// `record_move` — the person changed the department Kun chose for a message (`from` to `to`). Local only: the reader takes it
/// as taught.
#[tauri::command]
async fn record_move(text: String, from: String, to: String) -> Result<(), GateError> {
    off_thread(move || moves::keep(&moves::path_in(&machine()?), moves::moved(&text, &from, &to)?)).await
}

/// `pool` — entries that could complete `prefix`, the department's own first. The page ranks them.
#[tauri::command]
async fn pool(prefix: String, dept: String, limit: Option<usize>) -> Result<Vec<PoolEntry>, GateError> {
    let limit = limit.unwrap_or(POOL_LIMIT).clamp(1, POOL_MAX);
    off_thread(move || with_index(|i| i.candidates(&prefix, &dept, limit))).await
}

/// `prepare` — the silent pipeline of one send, in one call: read, front layer, refine, prompt and ledger line. It never fails
/// a send: what it cannot read it sends plain. When it needs the page (a reader of the front layer, the refine's model) it says
/// what to ask, and the page calls again with the same input and the answers.
#[tauri::command]
async fn prepare(input: PrepareInput) -> Result<Step, GateError> {
    off_thread(move || Ok(run(&input, &Live))).await
}

/// `read_request` — the one reader of a new request (`reader.rs`): the formula its words ask for, and in which department.
#[tauri::command]
async fn read_request(department: String, text: String, source: String, repo: Option<String>, focus: Option<station::StationFocus>) -> station::Match {
    reader::read_request(&department, &text, &source, repo.as_deref(), &focus.unwrap_or_default()).await
}

/// `recent_traces` — the last runs that left a trace, newest first, for the chat network in Docs. Read only.
#[tauri::command]
async fn recent_traces() -> Result<Vec<RecentRun>, GateError> {
    off_thread(|| Ok(recent(ledger::read_entries(&ledger::path_in(&machine()?)), RECENT))).await
}

/// `intent_lanes` — every intent lane with the model and effort kun's table gives it, before any choice of the person's.
#[tauri::command]
async fn intent_lanes() -> Result<Vec<LaneChoice>, GateError> {
    off_thread(|| Ok(Live.lanes().choices(None, &LaneModels::new(), false))).await
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![vocab, packs, categories, record, finish, record_reject, record_edit, record_move, pool, prepare, read_request, recent_traces, intent_lanes]
}
