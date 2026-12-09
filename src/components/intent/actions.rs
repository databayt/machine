use tauri::{Runtime, ipc::Invoke};

use super::{
    cache::{current, off_thread},
    config::{COLD_TRIES, COLD_WAIT},
    options::Opt,
    questions,
    types::{IntentError, OptionsRequest, Reading, Request},
};

/// `read` — the gate and the task for the text, the next missing detail, what is filled, and whether it is ready.
#[tauri::command]
async fn read(request: Request) -> Result<Reading, IntentError> {
    off_thread(move || current().read(&request)).await
}

/// `options` — up to three real options for one slot, each with the text to append.
#[tauri::command]
async fn options(request: OptionsRequest) -> Result<Vec<Opt>, IntentError> {
    off_thread(move || {
        let index = current();
        index.options_with(&request, |a, k| index.live_sources(a, k))
    })
    .await
}

/// `questions` — what a request composed from taps still needs, as questions with real choices (no model).
#[tauri::command]
async fn questions(request: questions::QuestionsRequest) -> Result<questions::Questions, IntentError> {
    off_thread(move || {
        let index = current();
        let ask = || index.questions_with(&request, |k| index.live_questions_sources(&request, k));
        let mut out = ask()?;
        // A tap is not a keystroke: it may wait a moment for a cold list (the pages need the clones first, then the walk).
        for _ in 0..COLD_TRIES {
            if !out.cold() {
                break;
            }
            std::thread::sleep(COLD_WAIT);
            out = ask()?;
        }
        Ok(out)
    })
    .await
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![read, options, questions]
}
