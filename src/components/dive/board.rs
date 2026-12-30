//! What the pill says now, and who answers its question. One place holds it, so a question is never covered by the
//! next line of progress. Pure apart from `draw`, which a system's pill gives.
#![cfg_attr(not(all(target_os = "macos", feature = "voice")), allow(dead_code, reason = "only the talk key, on a Mac with voice, asks and listens so far"))]

use std::{
    collections::HashSet,
    sync::{Mutex, MutexGuard, OnceLock, PoisonError},
    time::{Duration, Instant},
};

use tokio::sync::oneshot;

use super::{
    spoken::{Spoken, Tell},
    types::{Phase, Update},
    words::{self, View},
};
use crate::computer::{Person, Question};

/// What goes on, apart from a question.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub(super) enum State {
    #[default]
    Idle,
    /// The talk key is down and the microphone is open.
    Listening,
    /// Speech to text.
    Hearing,
    Working(String),
    Ended(Phase, String),
}

struct Asking {
    id: u64,
    question: Question,
    answer: oneshot::Sender<bool>,
}

#[derive(Default)]
struct Inner {
    state: State,
    asking: Option<Asking>,
    arabic: bool,
    /// The apps the person let Kun use since it started.
    allowed: HashSet<String>,
    /// Counts the changes, so an old "hide it now" does not hide something newer.
    version: u64,
    /// When the person last typed, clicked or scrolled.
    touched: Option<Instant>,
    /// Who else hears that a question waits: the voice, for a request it started.
    told: Option<Tell>,
}

type Draw = Box<dyn Fn(Option<View>) + Send + Sync>;

#[derive(Default)]
pub(super) struct Board {
    inner: Mutex<Inner>,
    draw: OnceLock<Draw>,
}

impl Board {
    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Gives the board its pill.
    pub(super) fn draw_with(&self, draw: Draw) {
        let _ = self.draw.set(draw);
    }

    fn change(&self, f: impl FnOnce(&mut Inner)) -> u64 {
        let (view, version) = {
            let mut i = self.lock();
            f(&mut i);
            i.version += 1;
            (words::view(&i.state, i.asking.as_ref().map(|a| &a.question), i.arabic), i.version)
        };
        if let Some(d) = self.draw.get() {
            d(view);
        }
        version
    }

    /// Shows a state. Returns its number for [`Board::clear`].
    pub(super) fn show(&self, state: State) -> u64 {
        self.change(|i| i.state = state)
    }

    pub(super) fn update(&self, u: &Update) -> u64 {
        self.show(match u.phase {
            Phase::Thinking | Phase::Acting => State::Working(u.text.clone()),
            end => State::Ended(end, u.text.clone()),
        })
    }

    /// Takes the pill away if nothing happened since `version`.
    pub(super) fn clear(&self, version: u64) {
        if self.lock().version == version {
            self.show(State::Idle);
        }
    }

    pub(super) fn speak_arabic(&self, yes: bool) {
        self.lock().arabic = yes;
    }

    /// The button that says yes. `false` when nothing was asked.
    pub(super) fn yes(&self) -> bool {
        self.answer(true)
    }

    /// The button that says no. `false` when nothing was asked: then it means Stop.
    pub(super) fn no(&self) -> bool {
        self.answer(false)
    }

    fn answer(&self, yes: bool) -> bool {
        let Some(a) = self.lock().asking.take() else { return false };
        if let (true, Question::Apps { names, more: false }) = (yes, &a.question) {
            self.lock().allowed.extend(names.iter().cloned());
        }
        let _ = a.answer.send(yes);
        self.change(|_| ());
        true
    }

    /// The apps the person allowed, by name.
    pub(super) fn remembered(&self) -> Vec<String> {
        let mut apps: Vec<String> = self.lock().allowed.iter().cloned().collect();
        apps.sort_unstable();
        apps
    }

    /// Kun asks again before using `app`, or every app.
    pub(super) fn forget_apps(&self, app: Option<&str>) {
        let mut i = self.lock();
        match app {
            Some(a) => {
                i.allowed.remove(a);
            }
            None => i.allowed.clear(),
        }
    }

    /// Who hears of the questions of the request that starts now.
    pub(super) fn told(&self, tell: Option<Tell>) {
        self.lock().told = tell;
    }

    /// The person used the keyboard or the mouse.
    pub(super) fn touch(&self) {
        self.lock().touched = Some(Instant::now());
    }

    pub(super) fn since_touch(&self) -> Option<Duration> {
        self.lock().touched.map(|t| t.elapsed())
    }
}

impl Person for Board {
    fn ask(&self, id: u64, question: Question, answer: oneshot::Sender<bool>) {
        if let Question::Apps { names, more: false } = &question
            && names.iter().all(|n| self.lock().allowed.contains(n))
        {
            let _ = answer.send(true);
            return;
        }
        #[cfg(debug_assertions)]
        super::trial::write(&super::types::Notice { request: 0, phase: super::types::Phase::Acting, text: format!("the pill asks: {question:?}") });
        // A question that is still open loses its place, which is a no.
        self.change(|i| i.asking = Some(Asking { id, question, answer }));
        let told = self.lock().told.clone();
        if let Some(tell) = told {
            tell(Spoken::Asks);
        }
    }

    fn forget(&self, id: u64) {
        if self.lock().asking.as_ref().is_some_and(|a| a.id == id) {
            self.change(|i| i.asking = None);
        }
    }
}

#[cfg(test)]
#[path = "board_test.rs"]
mod tests;
