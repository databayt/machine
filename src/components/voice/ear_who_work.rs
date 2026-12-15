//! The worker thread of `ear_who.rs`: the model, and what is done with each piece.

use std::{
    sync::{Arc, atomic::Ordering, mpsc::Receiver},
    time::{Duration, Instant},
};

use serde::Serialize;

use super::{Embed, Job, Loader, Msg, Shared, unix_ms};
use crate::voice::ear::{pick, store};

/// A model that was not on disk is looked for again after this long.
const RETRY: Duration = Duration::from_secs(10);
const SCORES_FILE: &str = "voice-scores.jsonl";

pub(super) struct Worker {
    pub(super) shared: Arc<Shared>,
    pub(super) loader: Loader,
    pub(super) model: Option<Box<dyn Embed>>,
    pub(super) broken: bool,
    pub(super) retry_at: Option<Instant>,
}

/// One line of `voice-scores.jsonl`: numbers and flags only.
#[derive(Serialize)]
struct Row {
    at: u64,
    v: &'static str,
    secs: f32,
    score: f32,
    over_kun: bool,
    source: &'static str,
}

impl Worker {
    pub(super) fn run(mut self, rx: &Receiver<Msg>) {
        for msg in rx {
            match msg {
                Msg::Piece(job) => self.piece(job),
                #[cfg(test)]
                Msg::Fence(tx) => {
                    let _ = tx.send(());
                }
            }
        }
    }

    /// The model, loaded when first needed. A missing file is looked for again after `RETRY`; one that failed is not.
    fn embedder(&mut self) -> Option<&dyn Embed> {
        if self.model.is_none() && !self.broken && self.retry_at.is_none_or(|t| Instant::now() >= t) {
            match (self.loader)() {
                super::Found::Ready(m) => self.model = Some(m),
                super::Found::Missing => self.retry_at = Some(Instant::now() + RETRY),
                super::Found::Broken => self.broken = true,
            }
        }
        self.model.as_deref()
    }

    fn piece(&mut self, job: Job) {
        let s = Arc::clone(&self.shared);
        if !s.on.load(Ordering::Acquire) || s.epoch.load(Ordering::Acquire) != job.epoch {
            return;
        }
        #[allow(clippy::cast_precision_loss)] // a piece is a few hundred thousand samples
        let secs = (job.pcm.len() as f32 / 16_000.0 * 10.0).round() / 10.0;
        let voice = pick::loudest(&job.pcm, super::SAMPLES).and_then(|w| self.embedder().and_then(|m| m.embed(w)));
        let Job { pcm, source, conv, over_kun, epoch, notify } = job;
        drop(pcm);
        let Some(voice) = voice else { return };
        let told = {
            let _g = s.guard();
            if !s.on.load(Ordering::Acquire) || s.epoch.load(Ordering::Acquire) != epoch {
                return;
            }
            let mut st = store::load(&s.dir, &s.model);
            let heard = st.learner.hear(voice, source, conv, secs, !over_kun);
            if let Some(score) = heard.score {
                let row = Row { at: unix_ms() / 1000, v: env!("CARGO_PKG_VERSION"), secs, score: (score * 1000.0).round() / 1000.0, over_kun, source: source.code() };
                if let Ok(line) = serde_json::to_string(&row) {
                    let _ = store::append_line(&s.dir, SCORES_FILE, &line);
                }
            }
            let tell = notify.is_some() && !st.told && st.learner.owner.is_some();
            st.told |= tell;
            let saved = !(heard.changed || tell) || store::save(&s.dir, &st).is_ok();
            tell && saved
        };
        if told && let Some(n) = notify {
            n();
        }
    }
}
