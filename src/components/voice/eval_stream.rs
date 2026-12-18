//! The conversation path for the scorecard (`--stream`): a clip is fed to a session built by the conversation's own
//! `converse::session_config` (detection on, drafts off, early decode and hold on), with the real `WhisperTranscriber`, as
//! fast as it will go, and the concatenated finals are the answer. So the eval measures what ships. The time is the wall
//! time from the first chunk to `Closed`.

use std::{
    collections::BTreeMap,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU32, Ordering},
    },
    time::{Duration, Instant},
};

use std::path::PathBuf;

use super::paced::{self, Probe};
use crate::voice::{
    audio, converse, engine, hotwords,
    session::{self, Job, Transcriber, WhisperTranscriber},
    types::{SessionEvent, VoiceError},
};

/// How long a clip may take to close before it counts as failed.
const DEADLINE: Duration = Duration::from_mins(2);

/// Counts the final decodes by the language they ran in (codes and numbers only), and passes everything on.
struct Count {
    inner: Arc<dyn Transcriber>,
    langs: Mutex<BTreeMap<String, usize>>,
}

impl Transcriber for Count {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        let res = self.inner.transcribe(job);
        if let Ok((_, lang)) = &res
            && !job.draft
            && job.early.is_none()
            && let Ok(mut n) = self.langs.lock()
        {
            *n.entry(lang.clone()).or_insert(0) += 1;
        }
        res
    }

    fn detect(&self, pcm: &[f32]) -> Option<engine::Tongue> {
        self.inner.detect(pcm)
    }
}

/// What one session heard: the text of each final, the wall time, and the final decodes by language.
pub(super) struct Heard {
    pub(super) finals: Vec<String>,
    pub(super) secs: f64,
    pub(super) langs: BTreeMap<String, usize>,
}

/// A streaming decoder: the final model under test and the hotword prompt. No draft model: a conversation shows no drafts.
pub(super) struct Stream {
    whisper: Arc<dyn Transcriber>,
    hot_prompt: String,
    next: u32,
}

impl Stream {
    pub(super) fn new(final_model: PathBuf, words: &[String], paced: bool) -> Self {
        if paced {
            paced::enable();
        }
        // The same decoder the app builds: behind the names' correction and the prompt's fit (`lexicon_tr.rs`).
        let hot_prompt = hotwords::build_prompt(words);
        let whisper = crate::voice::lexicon_tr::Fixing::wrap(Arc::new(WhisperTranscriber { final_model, draft_model: None }), crate::voice::lexicon_load::current(), hot_prompt.clone());
        Self { whisper, hot_prompt, next: 0 }
    }

    /// Feeds 16 kHz `pcm` to one session on the page language `hint` and waits for it to close.
    pub(super) fn run(&mut self, hint: &str, pcm: &[f32]) -> Result<Heard, String> {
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
        let cfg = converse::session_config(id, Arc::new(AtomicU32::new(id)), Some(hint.to_owned()), self.hot_prompt.clone());
        let paced = paced::on();
        let listener = converse::listener(if paced { Probe::wrap(Arc::clone(&self.whisper), false) } else { Arc::clone(&self.whisper) }, &cfg);
        let listener = if paced { Probe::wrap(listener, true) } else { listener };
        let counted = Arc::new(Count { inner: listener, langs: Mutex::new(BTreeMap::new()) });
        // The conversation's own gate: marks made once, fed to the one detector this session has.
        let mut ear = converse::gate(&cfg.vad);
        let started = Instant::now();
        let handle = session::spawn(cfg, counted.clone(), sink);
        paced::begin();
        for (i, chunk) in pcm.chunks(paced::CHUNK).enumerate() {
            let marks = ear.push(chunk);
            if paced {
                // The chunk exists once it has been spoken: its end on the clock, whatever the feeder's own pace.
                let ends = started + Duration::from_millis(100 * (i as u64 + 1));
                if paced::is_loud(chunk, &marks) {
                    paced::loud(ends);
                }
                paced::sleep_until(ends);
            }
            handle.feed_marked(chunk.to_vec(), marks);
        }
        handle.stop();
        let deadline = DEADLINE + if paced { Duration::from_secs((pcm.len() / 16_000) as u64) } else { Duration::ZERO };
        while !closed.load(Ordering::Acquire) && started.elapsed() < deadline {
            std::thread::sleep(Duration::from_millis(5));
        }
        let secs = started.elapsed().as_secs_f64();
        if !closed.load(Ordering::Acquire) {
            handle.cancel();
            return Err("انتهت المهلة · the session did not close in two minutes".to_owned());
        }
        let all = events.lock().map_err(|_| "lock poisoned".to_owned())?;
        let finals: Vec<String> = all.iter().filter_map(|e| if let SessionEvent::Final { text, .. } = e { Some(text.clone()) } else { None }).collect();
        if finals.iter().all(|t| t.trim().is_empty()) {
            let why = all.iter().find_map(|e| if let SessionEvent::Error { msg, .. } = e { Some(msg.clone()) } else { None });
            return Err(why.unwrap_or_else(|| "لم نسمع صوتًا · no speech was heard".to_owned()));
        }
        let langs = counted.langs.lock().map(|n| n.clone()).unwrap_or_default();
        Ok(Heard { finals, secs, langs })
    }

    /// Feeds one clip and waits for the session to close. `Ok((text, seconds))`, or why nothing came out.
    pub(super) fn decode(&mut self, hint: &str, samples: &[f32], rate: u32) -> Result<(String, f64), String> {
        let pcm = audio::resample_to_16k(samples, rate).map_err(|e| e.to_string())?;
        let heard = self.run(hint, &pcm)?;
        Ok((heard.finals.join(" "), heard.secs))
    }
}
