//! The conversation path for the scorecard (`--stream`): a clip is fed to `session::spawn` with the real
//! `WhisperTranscriber` as fast as it will go, and the concatenated finals are the answer. The time is the wall time from
//! the first chunk to `Closed`.

use std::{
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU32, Ordering},
    },
    time::{Duration, Instant},
};

use crate::voice::{
    audio, engine, hotwords,
    session::{self, SessionConfig, Transcriber, WhisperTranscriber},
    types::SessionEvent,
};

/// How long a clip may take to close before it counts as failed.
const DEADLINE: Duration = Duration::from_secs(120);

/// A streaming decoder: the final model under test, the draft model (`base`, when on disk) and the hotword prompt.
pub(super) struct Stream {
    transcriber: Arc<dyn Transcriber>,
    interims: bool,
    hot_prompt: String,
    next: u32,
}

impl Stream {
    /// Loads the draft model too, as the app does; a draft that will not load just means no interims.
    pub(super) fn new(final_model: PathBuf, draft_model: Option<PathBuf>, words: &[String]) -> Self {
        let draft_model = draft_model.filter(|p| engine::warm(p).is_ok());
        let interims = draft_model.is_some();
        Self {
            transcriber: Arc::new(WhisperTranscriber { final_model, draft_model }),
            interims,
            hot_prompt: hotwords::build_prompt(words),
            next: 0,
        }
    }

    /// Feeds one clip and waits for the session to close. `Ok((text, seconds))`, or why nothing came out.
    pub(super) fn decode(&mut self, hint: &str, samples: &[f32], rate: u32) -> Result<(String, f64), String> {
        let pcm = audio::resample_to_16k(samples, rate).map_err(|e| e.to_string())?;
        self.next += 1;
        let id = self.next;
        let events = Arc::new(Mutex::new(Vec::<SessionEvent>::new()));
        let closed = Arc::new(AtomicBool::new(false));
        let (store, flag) = (Arc::clone(&events), Arc::clone(&closed));
        let sink: session::Sink = Arc::new(move |e| {
            let last = matches!(e, SessionEvent::Closed { .. });
            if let Ok(mut all) = store.lock() {
                all.push(e);
            }
            if last {
                flag.store(true, Ordering::Release);
            }
        });
        let mut cfg = SessionConfig::new(id, Arc::new(AtomicU32::new(id)), Some(hint.to_owned()), self.hot_prompt.clone());
        cfg.interims = self.interims;
        let started = Instant::now();
        let handle = session::spawn(cfg, Arc::clone(&self.transcriber), sink);
        for chunk in pcm.chunks(1_600) {
            handle.feed(chunk.to_vec());
        }
        handle.stop();
        while !closed.load(Ordering::Acquire) && started.elapsed() < DEADLINE {
            std::thread::sleep(Duration::from_millis(5));
        }
        let secs = started.elapsed().as_secs_f64();
        if !closed.load(Ordering::Acquire) {
            handle.cancel();
            return Err("انتهت المهلة · the session did not close in two minutes".to_owned());
        }
        let all = events.lock().map_err(|_| "lock poisoned".to_owned())?;
        let text = all
            .iter()
            .filter_map(|e| if let SessionEvent::Final { text, .. } = e { Some(text.as_str()) } else { None })
            .collect::<Vec<_>>()
            .join(" ");
        if text.trim().is_empty() {
            let why = all.iter().find_map(|e| if let SessionEvent::Error { msg, .. } = e { Some(msg.clone()) } else { None });
            return Err(why.unwrap_or_else(|| "لم نسمع صوتًا · no speech was heard".to_owned()));
        }
        Ok((text, secs))
    }
}
