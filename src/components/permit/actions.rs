use std::{collections::BTreeMap, sync::Arc};

use tauri::{Runtime, State, ipc::Invoke};

use super::{
    gate::Gate,
    types::{Answer, Ask, Reply},
};

/// `permit_open` — the questions still waiting for a person (a card that mounts after the event asks for them).
#[tauri::command]
#[allow(clippy::needless_pass_by_value, reason = "Tauri hands a command its State by value")]
pub(super) fn permit_open(gate: State<'_, Arc<Gate>>) -> Vec<Ask> {
    gate.open()
}

/// `permit_answer` — the person's answer. False when the question is no longer open (the run ended, or ten minutes passed).
#[tauri::command]
#[allow(clippy::needless_pass_by_value, reason = "Tauri hands a command its arguments by value")]
pub(super) fn permit_answer(gate: State<'_, Arc<Gate>>, id: String, answer: Answer) -> bool {
    gate.answer(&id, Reply::Step(answer))
}

/// `permit_reply` — the answers to Claude's own questions: question text → the chosen label or the person's words.
#[tauri::command]
#[allow(clippy::needless_pass_by_value, reason = "Tauri hands a command its arguments by value")]
pub(super) fn permit_reply(gate: State<'_, Arc<Gate>>, id: String, answers: BTreeMap<String, String>) -> bool {
    gate.answer(&id, Reply::Answers(answers))
}

/// `permit_change` — not this plan yet: what the person wants changed. Claude revises it in the same turn.
#[tauri::command]
#[allow(clippy::needless_pass_by_value, reason = "Tauri hands a command its arguments by value")]
pub(super) fn permit_change(gate: State<'_, Arc<Gate>>, id: String, note: String) -> bool {
    gate.answer(&id, Reply::Change(note))
}

/// This feature's commands, private to the file for the reason `door` gives.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![permit_open, permit_answer, permit_reply, permit_change]
}
