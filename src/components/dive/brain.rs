//! Who thinks. A planner answers one turn at a time as a stream of text; the session cuts it into commands.

use std::{future::Future, pin::Pin};

use tokio::sync::mpsc::UnboundedSender;

/// One turn's question: the text, and a picture as base64 with its type when the list was not enough.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(super) struct Question {
    pub(super) text: String,
    pub(super) picture: Option<(String, String)>,
}

pub(super) type Answer<'a> = Pin<Box<dyn Future<Output = Result<(), String>> + Send + 'a>>;

/// `Ok` when the turn ended well. Dropping the planner ends its process.
pub(super) trait Brain: Send {
    fn ask(&mut self, question: Question, out: UnboundedSender<String>) -> Answer<'_>;
}

/// Starts the planner the person chose, with its system prompt.
///
/// # Errors
/// A sentence for the person.
pub(super) async fn start(planner: super::types::Planner) -> Result<Box<dyn Brain>, String> {
    let system = super::prompt::system();
    Ok(match planner {
        super::types::Planner::Claude => Box::new(super::brain_claude::Claude::start(&system)?),
        super::types::Planner::Chatgpt => Box::new(super::brain_codex::Codex::start(&system).await?),
    })
}

#[cfg(test)]
#[path = "brain_test.rs"]
mod tests;
