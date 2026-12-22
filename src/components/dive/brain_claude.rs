//! The first planner: the person's own signed-in Claude, through the Claude Code CLI. One process for one request, started
//! ahead so the first answer is quick (`driver/warm.rs`).

use tokio::sync::mpsc::UnboundedSender;

use super::brain::{Answer, Brain, Question};
use crate::driver::warm::Warm;

const MODEL: &str = "sonnet";

pub(super) struct Claude(Warm);

impl Claude {
    /// Starts the process. It waits for the first turn, which is then quick.
    ///
    /// # Errors
    /// A sentence for the person: no Claude on this computer, or it would not start.
    pub(super) fn start(system: &str) -> Result<Self, String> {
        Warm::start(MODEL, system).map(Self)
    }
}

impl Brain for Claude {
    fn ask(&mut self, question: Question, out: UnboundedSender<String>) -> Answer<'_> {
        Box::pin(async move {
            self.0
                .ask(&question.text, question.picture.as_ref(), &mut |t| {
                    let _ = out.send(t);
                })
                .await
        })
    }
}

#[cfg(test)]
#[path = "brain_claude_test.rs"]
mod tests;
