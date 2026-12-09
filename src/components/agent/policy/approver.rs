//! Who says yes when a call needs approval. The decision is a person's, made in a dialog inside Kun (a later
//! wave); the gate only asks. Same shape as `computer/approver.rs`.

use serde_json::Value;

use super::super::wire::BoxFut;

/// What the person is asked.
#[derive(Debug, Clone, PartialEq)]
pub struct Ask {
    pub tool: String,
    pub input: Value,
    /// Why it asks: a rule, or the mode.
    pub reason: String,
}

/// `Ok(())` is a yes; `Err(sentence)` is a no, with the sentence the model reads.
pub type Answer = Result<(), String>;

pub trait Approver: Send + Sync {
    fn decide(&self, ask: Ask) -> BoxFut<'_, Answer>;
}

/// The approver of a headless run: nobody is there, so the answer is no, and it says what would make it a yes.
#[derive(Debug, Default)]
pub struct Headless;

impl Approver for Headless {
    fn decide(&self, ask: Ask) -> BoxFut<'_, Answer> {
        Box::pin(async move {
            Err(format!("needs approval ({}), and this run has no one to ask. Add an allow rule for it, or start the run in auto or accept_edits mode.", ask.reason))
        })
    }
}
