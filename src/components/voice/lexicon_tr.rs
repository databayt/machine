//! The one place a speech road is corrected: a decorator round the decoder. Dictation sessions, live conversations and
//! meeting transcripts all build their `Transcriber` once, so wrapping it there corrects every draft and every final, and
//! the pieces that session later takes as the tail of earlier speech. It also keeps the whole prompt, the names and the tail
//! of what was said, inside whisper's room: the tail loses its oldest words, the names never (databayt/machine#226).

use std::sync::Arc;

use super::{
    engine::Tongue,
    hotwords::{TOTAL_EST, est_tokens},
    lexicon::Lexicon,
    namefix,
    session::{Job, Transcriber},
    types::VoiceError,
};

/// `prompt` (the hotwords `hot`, a space, the tail) cut to `budget` estimated tokens: the hotwords whole, the tail from its
/// end back to a whole word. A prompt that already fits is returned as it is.
#[must_use]
pub fn fit_prompt(hot: &str, prompt: &str, budget: usize) -> String {
    if est_tokens(prompt) <= budget {
        return prompt.to_owned();
    }
    let (head, tail) = match prompt.strip_prefix(hot) {
        Some(rest) => (hot, rest.trim()),
        None => ("", prompt.trim()),
    };
    let room = budget.saturating_sub(est_tokens(head) + 1) * 3;
    let chars: Vec<char> = tail.chars().collect();
    let (mut units, mut start) = (0, chars.len());
    while start > 0 {
        units += if chars[start - 1].is_ascii() { 1 } else { 2 };
        if units > room {
            break;
        }
        start -= 1;
    }
    // Never begin in the middle of a word.
    while start > 0 && start < chars.len() && !chars[start - 1].is_whitespace() {
        start += 1;
    }
    let tail: String = chars[start..].iter().collect();
    [head, tail.trim()].iter().filter(|p| !p.is_empty()).copied().collect::<Vec<_>>().join(" ")
}

/// A transcriber that fits the prompt and corrects what comes out of `inner`.
pub struct Fixing {
    inner: Arc<dyn Transcriber>,
    lex: Arc<Lexicon>,
    hot: String,
}

impl Fixing {
    #[must_use]
    pub fn wrap(inner: Arc<dyn Transcriber>, lex: Arc<Lexicon>, hot: String) -> Arc<dyn Transcriber> {
        Arc::new(Self { inner, lex, hot })
    }
}

impl Transcriber for Fixing {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        let prompt = fit_prompt(&self.hot, &job.prompt, TOTAL_EST);
        let (text, lang) = if prompt == job.prompt {
            self.inner.transcribe(job)?
        } else {
            self.inner.transcribe(&Job { prompt, ..job.clone() })?
        };
        if namefix::enabled() { Ok((namefix::fix_with(&text, &self.lex), lang)) } else { Ok((text, lang)) }
    }

    fn detect(&self, pcm: &[f32]) -> Option<Tongue> {
        self.inner.detect(pcm)
    }
}

#[cfg(test)]
#[path = "lexicon_tr_test.rs"]
mod tests;
