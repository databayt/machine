//! Who is speaking, learned in the background (machine#242). One worker thread owns the speaker model. Closed pieces of
//! speech reach it through a small bounded queue that never blocks the sender: when it is full the piece is dropped. For
//! each piece of 3 s or more the worker prints the 3 s with the most speech and then (a) teaches `learn.rs` when Kun was
//! silent through the whole piece, and (b) when an owner is known, writes one line of numbers to `voice-scores.jsonl`.
//! The print, the words and the audio are never written, never logged, and the audio is gone once the print is made.
//!
//! Only scores. Nothing here refuses, delays or changes a turn or a cut.
//!
//! The state is read from and written to the file under one lock, per piece, so the worker keeps nothing between pieces
//! that Forget could miss. Forget takes the same lock, deletes the file and bumps an epoch; a piece carries the epoch it
//! was heard in and is dropped if it changed, so a piece in flight cannot bring a forgotten voice back.

use std::{
    path::PathBuf,
    sync::{
        Arc, Mutex, PoisonError,
        atomic::{AtomicBool, AtomicU64, Ordering},
        mpsc::{SyncSender, TrySendError, sync_channel},
    },
    time::{SystemTime, UNIX_EPOCH},
};

use super::{
    learn::{Source, Voice},
    store,
};
use crate::voice::types::VoiceIdStatus;

/// The piece a print is made of: 3 s at 16 kHz (the speaker model's input, `ear_print.rs`).
pub const SAMPLES: usize = 48_000;
/// Pieces waiting for the worker; a model check costs 40 ms to 374 ms, so a burst is dropped, not queued.
const QUEUE: usize = 4;

/// The speaker model: the voice of exactly `SAMPLES`.
pub trait Embed: Send {
    fn embed(&self, pcm: &[f32]) -> Option<Voice>;
}

/// What a look for the model found.
pub enum Found {
    Ready(Box<dyn Embed>),
    /// Not on disk yet (it may be downloading): look again later.
    Missing,
    /// It would not load: do not look again.
    Broken,
}

pub type Loader = Box<dyn FnMut() -> Found + Send>;
/// Called once, when the person is first told their voice is known.
pub type Notify = Arc<dyn Fn() + Send + Sync>;

pub struct Config {
    pub dir: PathBuf,
    /// The model's sha256; another model means nothing learned.
    pub model: String,
    pub on: bool,
    pub loader: Loader,
}

struct Shared {
    dir: PathBuf,
    model: String,
    on: AtomicBool,
    epoch: AtomicU64,
    /// Held while the file is read-and-written, and by Forget.
    lock: Mutex<()>,
}

impl Shared {
    fn guard(&self) -> std::sync::MutexGuard<'_, ()> {
        self.lock.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

struct Job {
    pcm: Vec<f32>,
    source: Source,
    conv: u64,
    over_kun: bool,
    epoch: u64,
    notify: Option<Notify>,
}

enum Msg {
    Piece(Job),
    /// Answers when everything before it is done (tests).
    #[cfg(test)]
    Fence(std::sync::mpsc::Sender<()>),
}

struct Inner {
    shared: Arc<Shared>,
    tx: SyncSender<Msg>,
    last_conv: AtomicU64,
}

/// The one learner of the app; cheap to clone.
#[derive(Clone)]
pub struct Who(Arc<Inner>);

/// A session's end of the learner: where its pieces come from, and which conversation they are.
#[derive(Clone)]
pub struct Feed {
    who: Who,
    source: Source,
    conv: u64,
    notify: Option<Notify>,
}

impl std::fmt::Debug for Feed {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Feed").field("source", &self.source).finish_non_exhaustive()
    }
}

fn unix_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(0))
}

impl Who {
    /// Starts the worker thread. Without a thread (it could not be made) every feed is a no-op.
    #[must_use]
    pub fn spawn(cfg: Config) -> Self {
        let shared = Arc::new(Shared { dir: cfg.dir, model: cfg.model, on: AtomicBool::new(cfg.on), epoch: AtomicU64::new(0), lock: Mutex::new(()) });
        let (tx, rx) = sync_channel(QUEUE);
        let worker = Worker { shared: Arc::clone(&shared), loader: cfg.loader, model: None, broken: false, retry_at: None };
        if let Err(e) = std::thread::Builder::new().name("kun-voice-id".into()).spawn(move || worker.run(&rx)) {
            tracing::debug!("voice id: no worker thread: {e}");
        }
        Self(Arc::new(Inner { shared, tx, last_conv: AtomicU64::new(0) }))
    }

    /// The app's learner: its folder is the machine folder and its model the speaker model. `None` when there is no home
    /// folder, and in a build without the `voice` feature.
    #[must_use]
    pub fn global() -> Option<Self> {
        #[cfg(feature = "voice")]
        {
            static WHO: std::sync::OnceLock<Option<Who>> = std::sync::OnceLock::new();
            WHO.get_or_init(|| {
                let dir = crate::settings::machine_dir().ok()?;
                let on = store::load_on(&dir);
                Some(Self::spawn(Config { dir, model: super::print::SHA256.to_owned(), on, loader: super::who_model::loader() }))
            })
            .clone()
        }
        #[cfg(not(feature = "voice"))]
        None
    }

    /// The end of a session's pieces. Its conversation number is the moment it starts, so it never repeats across runs.
    #[must_use]
    pub fn feed(&self, source: Source, notify: Option<Notify>) -> Feed {
        let now = unix_ms();
        let mut prev = self.0.last_conv.load(Ordering::Acquire);
        let conv = loop {
            let next = now.max(prev + 1);
            match self.0.last_conv.compare_exchange(prev, next, Ordering::AcqRel, Ordering::Acquire) {
                Ok(_) => break next,
                Err(p) => prev = p,
            }
        };
        Feed { who: self.clone(), source, conv, notify }
    }

    #[must_use]
    pub fn on(&self) -> bool {
        self.0.shared.on.load(Ordering::Acquire)
    }

    /// Turns learning and scoring on or off. Off keeps what was learned.
    ///
    /// # Errors
    /// When the choice cannot be saved (it is not changed then).
    pub fn set_on(&self, on: bool) -> std::io::Result<()> {
        let s = &self.0.shared;
        let _g = s.guard();
        store::save_on(&s.dir, on)?;
        s.on.store(on, Ordering::Release);
        Ok(())
    }

    /// Forgets the voice. Pieces already heard but not yet applied are dropped.
    ///
    /// # Errors
    /// When the file is there and cannot be deleted.
    pub fn forget(&self) -> std::io::Result<()> {
        let s = &self.0.shared;
        let _g = s.guard();
        s.epoch.fetch_add(1, Ordering::AcqRel);
        store::forget(&s.dir)
    }

    #[must_use]
    pub fn status(&self) -> VoiceIdStatus {
        let s = &self.0.shared;
        let _g = s.guard();
        let st = store::load(&s.dir, &s.model);
        let (pieces, dictate) = st.learner.progress();
        let n = |v: usize| u32::try_from(v).unwrap_or(u32::MAX);
        VoiceIdStatus { on: self.on(), learned: st.learner.owner.is_some(), pieces: n(pieces), needed: n(super::learn::MIN_PIECES), dictate: n(dictate) }
    }

    /// Waits until the worker has dealt with everything queued so far.
    #[cfg(test)]
    pub(crate) fn settle(&self) {
        let (tx, rx) = std::sync::mpsc::channel();
        if self.0.tx.send(Msg::Fence(tx)).is_ok() {
            let _ = rx.recv();
        }
    }
}

impl Feed {
    /// A closed piece of speech (16 kHz); `over_kun` is whether Kun's voice was audible during it. Shorter than 3 s, or
    /// with learning off, it goes nowhere. Never waits: a full queue drops the piece.
    pub fn piece(&self, pcm: &[f32], over_kun: bool) {
        let shared = &self.who.0.shared;
        if pcm.len() < SAMPLES || !shared.on.load(Ordering::Acquire) {
            return;
        }
        let job = Job { pcm: pcm.to_vec(), source: self.source, conv: self.conv, over_kun, epoch: shared.epoch.load(Ordering::Acquire), notify: self.notify.clone() };
        if let Err(TrySendError::Full(_) | TrySendError::Disconnected(_)) = self.who.0.tx.try_send(Msg::Piece(job)) {
            tracing::debug!("voice id: a piece was dropped");
        }
    }
}

#[path = "ear_who_work.rs"]
mod work;
use work::Worker;

#[cfg(test)]
#[path = "ear_who_test.rs"]
mod tests;
