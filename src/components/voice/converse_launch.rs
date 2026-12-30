//! Starts a conversation: the listening session, the early-decode tap and the actor thread.

use std::{
    sync::{Arc, mpsc::channel},
    time::{Duration, Instant},
};

use super::{
    super::session::{self, Transcriber, vad},
    Actor, Cmd, ConverseConfig, ConverseHandle, ConverseSink, ack, clock, notice,
    io::{Brain, Speaker},
    tap::{self, LangTap},
};

/// `n` detector frames as a duration.
pub(super) fn frames(n: usize) -> Duration {
    Duration::from_micros(u64::try_from(n * vad::FRAME).unwrap_or(0) * 1_000_000 / 16_000)
}

/// Starts a conversation: its listening session and its actor thread.
pub fn spawn(cfg: ConverseConfig, tr: Arc<dyn Transcriber>, brain: Arc<dyn Brain>, speaker: Arc<dyn Speaker>, sink: ConverseSink) -> ConverseHandle {
    let (tx, rx) = channel();
    let early_tx = tx.clone();
    let on_early: tap::OnEarly = Box::new(move |e| {
        let _ = early_tx.send(Cmd::Early(e, Instant::now()));
    });
    let tap = Arc::new(LangTap::new(tr, (cfg.session.vad.early > 0).then_some(on_early)).with_hold(cfg.session.hold.clone()).with_judge(cfg.judge));
    let v = cfg.session.vad;
    let track = clock::Tracker::new(frames(v.hangover), v.max_piece, cfg.model);
    let sess_tx = tx.clone();
    let session_sink: session::Sink = Arc::new(move |e| {
        let _ = sess_tx.send(Cmd::Sess(e));
    });
    let session = session::spawn(cfg.session.clone(), tap.clone(), session_sink);
    // Both languages' acknowledgements: a turn may be in either, whatever the page's.
    let ack = if cfg.ack { ack::Ack::start(&speaker, None) } else { ack::Ack::off() };
    let actor = Actor {
        id: cfg.session.id,
        active: cfg.session.active,
        hint: cfg.session.hint,
        dept: cfg.dept,
        repo: cfg.repo,
        sub: cfg.sub,
        block: cfg.block,
        now: cfg.now,
        look: cfg.look.clone(),
        history: cfg.history,
        brain,
        speaker,
        sink,
        tap,
        tx: tx.clone(),
        session: session.clone(),
        // The same detector as the listener's, minus the early offer: it only needs to hear speech.
        barge: vad::Vad::new(vad::VadConfig { early: 0, ..cfg.session.vad }),
        ear: cfg.ear.take(),
        playing: false,
        sound: None,
        muted: false,
        barged: false,
        floor: super::floor::Floor::new(cfg.notes, &cfg.look),
        spoken: super::heard::Spoken::default(),
        stopping: false,
        done: false,
        said_error: false,
        turn: 0,
        reply: None,
        spec: None,
        spec_seq: 0,
        spec_live: None,
        track,
        log: cfg.log,
        ack,
        mic: notice::Notice::default(),
        doing: super::doing::Doing::new(cfg.doer),
    };
    std::thread::spawn(move || actor.run(&rx));
    ConverseHandle { tx, session, look: cfg.look }
}
