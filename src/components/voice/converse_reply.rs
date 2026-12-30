//! The reply half of the conversation actor: a turn starts, the brain writes, the voice says it, or it is cut off.

use std::{
    collections::VecDeque,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
        mpsc::{Sender, channel},
    },
    time::Instant,
};

use super::{
    super::{
        say_names,
        types::{ChatTurn, ConverseEvent, ReplySource},
    },
    Actor, Cmd, HISTORY_MAX,
    clock,
    io::{BrainEvent, Speech},
    split,
    tap::Piece,
};

/// The reply being written and voiced.
pub(super) struct Reply {
    pub(super) turn: u32,
    /// Empty for what Kun says by itself (`converse_doing.rs`).
    pub(super) ask: String,
    pub(super) lang: String,
    pub(super) cancel: Arc<AtomicBool>,
    pub(super) split: split::Splitter,
    pub(super) speak_tx: Option<Sender<String>>,
    pub(super) text: String,
    pub(super) source: Option<ReplySource>,
    pub(super) brain_done: bool,
    pub(super) speak_done: bool,
    pub(super) errored: bool,
    pub(super) audio_seq: u32,
    /// Sentences handed to the voice whose audio is not back yet, in order.
    pub(super) sentences: VecDeque<String>,
    /// Audio that waits for the person to stop talking (`converse_floor.rs`).
    pub(super) held: Vec<(String, Speech)>,
    /// When the turn began (`converse_join.rs`).
    pub(super) began: Instant,
}

impl Actor {
    pub(super) fn start_turn(&mut self, text: &str, piece: Option<Piece>) {
        // Product names the speech model missed ("data bait") are put right before the page and the brain see them.
        let text = super::super::namefix::fix(text);
        // A sentence split by a long pause: the first half's silent reply is dropped and the halves are asked together.
        let (text, replaces) = self.join_split(text);
        let listened = piece.as_ref().map(|p| (p.lag, p.decode, p.before, p.finished));
        let (decoded, piece) = piece.map_or((None, None), |p| (p.lang, Some(p.n)));
        let lang = self.lang_of(&text, decoded.as_deref());
        // Words the brain already works on (the early final): only when this is exactly what it was asked.
        let early = self.take_early(&text, &lang);
        if self.reply.is_some() {
            self.cut_off(clock::CutBy::Words);
        }
        self.turn += 1;
        self.spoken = super::heard::Spoken::default();
        let (session, turn) = (self.id, self.turn);
        let row = self.track.turn(piece, Self::ready_at(early.as_ref()), &lang);
        if let Some((lag, decode, before, finished)) = listened {
            self.track.listened(lag, decode, before, finished);
        }
        self.logged(row);
        self.emit(ConverseEvent::UserFinal { session, turn, text: text.clone(), lang: lang.clone(), replaces });
        self.emit(ConverseEvent::Thinking { session, turn });
        self.arm_ack(turn, &lang, early.is_some());
        let cancel = early.as_ref().map_or_else(|| Arc::new(AtomicBool::new(false)), Self::cancel_of);
        if early.is_none() {
            let req = self.request(text.clone(), lang.clone(), &cancel);
            let (brain, tx) = (Arc::clone(&self.brain), self.tx.clone());
            std::thread::spawn(move || {
                brain.run(&req, &mut |ev| {
                    let _ = tx.send(Cmd::Brain(turn, ev));
                });
                let _ = tx.send(Cmd::BrainEnd(turn));
            });
        }
        self.reply = Some(self.voiced(turn, text, &lang, cancel));
        if let Some(spec) = early {
            self.adopt(spec, turn);
        }
    }

    /// An empty reply of `turn` with its voice waiting for sentences.
    pub(super) fn voiced(&self, turn: u32, ask: String, lang: &str, cancel: Arc<AtomicBool>) -> Reply {
        let (speak_tx, speak_rx) = channel::<String>();
        let (speaker, tx, stop, lang) = (Arc::clone(&self.speaker), self.tx.clone(), Arc::clone(&cancel), lang.to_owned());
        let voice = lang.clone();
        std::thread::spawn(move || {
            for sentence in speak_rx {
                if stop.load(Ordering::Acquire) {
                    break;
                }
                // Only the voice hears the Arabic spelling of a product name; the page and the history keep the Latin one.
                let res = speaker.speak(&say_names::for_voice(&sentence, &voice), &voice);
                if stop.load(Ordering::Acquire) {
                    break;
                }
                let _ = tx.send(Cmd::Audio(turn, res));
            }
            let _ = tx.send(Cmd::SpeakEnd(turn));
        });
        Reply {
            turn,
            ask,
            lang,
            cancel,
            split: split::Splitter::default(),
            speak_tx: Some(speak_tx),
            text: String::new(),
            source: None,
            brain_done: false,
            speak_done: false,
            errored: false,
            audio_seq: 0,
            sentences: VecDeque::new(),
            held: Vec::new(),
            began: Instant::now(),
        }
    }

    pub(super) fn on_brain(&mut self, turn: u32, ev: BrainEvent) {
        self.on_brain_at(turn, ev, Instant::now());
    }

    /// `at` is when the brain said it: for an early stream that is before the turn began, and `first_token` keeps it.
    /// A sentence is stamped when it is handed to the voice, which is now.
    pub(super) fn on_brain_at(&mut self, turn: u32, ev: BrainEvent, at: Instant) {
        let (session, now) = (self.id, Instant::now());
        let Some(r) = self.reply.as_mut().filter(|r| r.turn == turn) else { return };
        match ev {
            BrainEvent::Delta(text) => {
                self.track.mark(clock::Stage::FirstToken, at);
                r.text.push_str(&text);
                for s in r.split.push(&text) {
                    if let Some(tx) = &r.speak_tx {
                        r.sentences.push_back(s.clone());
                        let _ = tx.send(s);
                        self.track.mark(clock::Stage::FirstSentence, now);
                    }
                }
                self.emit(ConverseEvent::ReplyDelta { session, turn, text });
            }
            BrainEvent::Handoff { dept, text } => self.emit(ConverseEvent::HandedOff { session, turn, dept, text }),
            BrainEvent::Computer => {
                let (ask, lang) = (r.ask.clone(), r.lang.clone());
                self.act(turn, &ask, &lang, false);
            }
            BrainEvent::Timing(t) => self.track.timing(t),
            BrainEvent::Done(source) => r.source = Some(source),
            BrainEvent::Error { code, msg } => {
                if !std::mem::replace(&mut r.errored, true) {
                    self.track.fail(code);
                    self.emit(ConverseEvent::Error { session, msg });
                }
            }
        }
    }

    pub(super) fn on_brain_end(&mut self, turn: u32) {
        let Some(r) = self.reply.as_mut().filter(|r| r.turn == turn) else { return };
        if let (Some(rest), Some(tx)) = (r.split.finish(), &r.speak_tx) {
            r.sentences.push_back(rest.clone());
            let _ = tx.send(rest);
            self.track.mark(clock::Stage::FirstSentence, Instant::now());
        }
        r.speak_tx = None;
        r.brain_done = true;
        self.maybe_finish(turn);
    }

    pub(super) fn on_audio(&mut self, turn: u32, res: Result<Speech, String>) {
        let session = self.id;
        let Some(r) = self.reply.as_mut().filter(|r| r.turn == turn) else { return };
        // Every sentence gets exactly one answer from the voice, in order.
        let sentence = r.sentences.pop_front().unwrap_or_default();
        match res {
            Ok(speech) if !speech.pcm.is_empty() => {
                self.track.audio(Instant::now());
                r.held.push((sentence, speech));
                self.release();
            }
            Ok(_) => {}
            Err(msg) => {
                if !std::mem::replace(&mut self.said_error, true) {
                    self.emit(ConverseEvent::Error { session, msg });
                }
            }
        }
    }

    pub(super) fn maybe_finish(&mut self, turn: u32) {
        if !self.reply.as_ref().is_some_and(|r| r.turn == turn && r.brain_done && r.speak_done && r.held.is_empty()) {
            return;
        }
        let source = self.reply.as_ref().and_then(|r| r.source).unwrap_or(ReplySource::None);
        self.drop_reply();
        let row = self.track.reply_done(source);
        self.logged(row);
        self.emit(ConverseEvent::ReplyDone { session: self.id, turn, source });
    }

    /// The reply of the current turn is cut off: tell the page, stop the brain and the voice.
    pub(super) fn cut_off(&mut self, by: clock::CutBy) {
        let unsent = self.reply.as_ref().is_some_and(|r| !r.brain_done || !r.sentences.is_empty() || !r.held.is_empty());
        self.drop_reply();
        self.hush();
        let heard = self.spoken.cut(Instant::now(), unsent, &mut self.history);
        self.emit(ConverseEvent::BargeIn { session: self.id, turn: self.turn, heard });
        let row = self.track.interrupted(Instant::now(), by);
        self.logged(row);
    }

    /// Ends the reply in flight without a word to the page; what was said joins the history.
    pub(super) fn drop_reply(&mut self) {
        let Some(r) = self.reply.take() else { return };
        r.cancel.store(true, Ordering::Release);
        if !r.ask.is_empty() {
            self.history.push(ChatTurn { role: "user".into(), text: r.ask });
        }
        if !r.text.trim().is_empty() {
            self.history.push(ChatTurn { role: "assistant".into(), text: r.text });
        }
        let extra = self.history.len().saturating_sub(HISTORY_MAX);
        self.history.drain(..extra);
    }
}
