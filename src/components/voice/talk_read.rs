//! Reads the server-sent events of one try at kun's talk route and says what each one means: words go on, `done` ends the
//! turn, an `error` before any words is a failed try with its code, an `error` after words is said once. Pure of the
//! network: bytes in, brain events out, so the mapping is tested without a server.

use super::{
    super::{converse::io::BrainEvent, types::ReplySource},
    Lines, Wire,
    why::{Why, failure_text},
};

/// What a chunk of the stream did to the try.
#[derive(Debug, PartialEq, Eq)]
pub(super) enum Step {
    /// More may come.
    More,
    /// The turn is complete (the reply's `Done` was sent).
    Finished,
    /// Nothing was said and the server refused: the try failed for this reason.
    Failed(Why),
}

pub(super) struct Reader {
    lines: Lines,
    spoke: bool,
    lang: String,
}

impl Reader {
    pub(super) fn new(lang: &str) -> Self {
        Self { lines: Lines::default(), spoke: false, lang: lang.to_owned() }
    }

    /// Whether any word or handoff has been said.
    pub(super) fn spoke(&self) -> bool {
        self.spoke
    }

    pub(super) fn push(&mut self, bytes: &[u8], emit: &mut dyn FnMut(BrainEvent)) -> Step {
        for line in self.lines.push(bytes) {
            match super::parse_line(&line) {
                Some(Wire::Delta(text)) => {
                    self.spoke = true;
                    emit(BrainEvent::Delta(text));
                }
                Some(Wire::Handoff { dept, text }) => {
                    self.spoke = true;
                    emit(BrainEvent::Handoff { dept, text });
                }
                Some(Wire::Computer) => {
                    self.spoke = true;
                    emit(BrainEvent::Computer);
                }
                Some(Wire::Timing(t)) => emit(BrainEvent::Timing(t)),
                Some(Wire::Done) => {
                    emit(BrainEvent::Done(ReplySource::Haiku));
                    return Step::Finished;
                }
                Some(Wire::Error(reason)) if !self.spoke => return Step::Failed(Why::from_reason(&reason)),
                Some(Wire::Error(reason)) => {
                    emit(BrainEvent::Error { code: Why::Server.code(), msg: failure_text(&self.lang, Why::Server) });
                    tracing::debug!("talk: the stream failed after words ({reason})");
                    emit(BrainEvent::Done(ReplySource::Haiku));
                    return Step::Finished;
                }
                None => {}
            }
        }
        Step::More
    }

    /// The stream ended without a `done`: complete when words were said, else the try failed as `empty`.
    pub(super) fn end(&self, emit: &mut dyn FnMut(BrainEvent)) -> Result<(), Why> {
        if self.spoke {
            emit(BrainEvent::Done(ReplySource::Haiku));
            Ok(())
        } else {
            Err(Why::Empty)
        }
    }
}

#[cfg(test)]
#[path = "talk_read_test.rs"]
mod tests;
