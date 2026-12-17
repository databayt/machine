//! The page's end of a running session, and what it sends the worker. A chunk of audio carries the moment it was fed,
//! so the worker can tell how far behind the live audio it is (`Job::behind`).

use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
        mpsc::Sender,
    },
    time::Instant,
};

use super::vad;

pub(super) enum Msg {
    /// Samples, and the speech marks of their whole frames (`ear.rs`) when a gate made them, and when they were fed.
    Pcm(Vec<f32>, Option<Vec<vad::Mark>>, Instant),
    Stop,
}

/// The page's end of a running session.
#[derive(Clone)]
pub struct SessionHandle {
    tx: Sender<Msg>,
    cancelled: Arc<AtomicBool>,
}

impl SessionHandle {
    pub(super) fn new(tx: Sender<Msg>, cancelled: Arc<AtomicBool>) -> Self {
        Self { tx, cancelled }
    }

    pub fn feed(&self, pcm: Vec<f32>) {
        let _ = self.tx.send(Msg::Pcm(pcm, None, Instant::now()));
    }

    /// `feed`, with one speech mark per whole frame (`Vad::push_marked`): a conversation's, from its one gate.
    pub fn feed_marked(&self, pcm: Vec<f32>, marks: Vec<vad::Mark>) {
        let _ = self.tx.send(Msg::Pcm(pcm, Some(marks), Instant::now()));
    }

    /// Flush the last piece, then `Closed`.
    pub fn stop(&self) {
        let _ = self.tx.send(Msg::Stop);
    }

    /// Drop everything: queued audio, a decode in flight, every later event.
    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::Release);
        let _ = self.tx.send(Msg::Stop);
    }
}
