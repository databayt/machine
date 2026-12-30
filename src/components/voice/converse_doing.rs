//! Kun's hands in a live conversation (machine#340). The brain only says that a turn is something to do on the computer;
//! what is done is what the person said, word for word, so nothing the brain has read can reach the mouse. A phrase that
//! names the computer ("... on my computer") does not ask the brain at all.
//!
//! How it went is said aloud when nobody else is talking. What Kun saw on the screen stays here: the page, the chat, the
//! history and so kun get one fixed line, and only the voice on this computer says the rest.

use std::{collections::VecDeque, sync::Arc, time::Instant};

use super::{Actor, Cmd, clock::CutBy, tap::Piece};
use crate::voice::{
    lexicon_common::fold,
    types::{ChatTurn, ConverseEvent, ReplySource},
};

/// How a request on the computer goes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum News {
    /// It began, and no brain has said so.
    Started,
    /// It waits for the person's click.
    Asks,
    /// The text may hold what was on the screen.
    Done(String),
    Failed(String),
    Stopped,
    Declined,
    NoAnswer,
}

pub type Tell = Box<dyn Fn(News) + Send + Sync>;

/// What does things on the computer. The real one is `doer.rs`; tests use a fake.
pub trait Doer: Send + Sync + 'static {
    /// It is switched on and can be stopped.
    fn ready(&self) -> bool;
    /// Starts `task`, ending the one before.
    ///
    /// # Errors
    /// Why it cannot start.
    fn start(&self, task: &str, tell: Tell) -> Result<(), String>;
    fn stop(&self);
}

/// The most letters of a result that are read aloud.
const SAID_MAX: usize = 400;
/// The person means their computer, said at either end of the request.
const NAMED: [&str; 12] = [
    "on my computer", "on the computer", "on this computer", "on my mac", "on my laptop", "use my computer", "use the computer", "في الكمبيوتر", "على الكمبيوتر", "على الجهاز", "في الجهاز",
    "استخدم الكمبيوتر",
];

/// Whether the words name the computer as the place to do it.
fn names_computer(text: &str) -> bool {
    let plain = |t: &str| t.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(fold).filter(|w| w != "please" && w != "kun").collect::<Vec<_>>().join(" ");
    let t = plain(text);
    NAMED.iter().map(|n| plain(n)).any(|n| t != n && (t.starts_with(&format!("{n} ")) || t.ends_with(&format!(" {n}"))))
}

impl News {
    /// The fixed line for the page and the history, and what the voice says.
    fn words(&self, ar: bool) -> (&'static str, String) {
        let line = match (self, ar) {
            (Self::Started, false) => "On it.",
            (Self::Started, true) => "حاضر.",
            (Self::Asks, false) => "I need your yes. Look at the top of your screen.",
            (Self::Asks, true) => "محتاج موافقتك. شوف أعلى الشاشة.",
            (Self::Done(_), false) => "Done, on your computer.",
            (Self::Done(_), true) => "تم على جهازك.",
            (Self::Failed(_), false) => "That didn't work on your computer.",
            (Self::Failed(_), true) => "ما نفع على جهازك.",
            (Self::Stopped, false) => "I stopped.",
            (Self::Stopped, true) => "وقفت.",
            (Self::Declined, false) => "Okay, I didn't do it.",
            (Self::Declined, true) => "تمام، ما عملتها.",
            (Self::NoAnswer, false) => "Nobody answered, so I stopped.",
            (Self::NoAnswer, true) => "ما في زول رد، فوقفت.",
        };
        // A reason in the other language would be read by the wrong voice.
        let fits = |t: &str| !t.trim().is_empty() && t.chars().any(|c| ('\u{0600}'..='\u{06FF}').contains(&c)) == ar;
        let short = |t: &str| t.trim().chars().take(SAID_MAX).collect::<String>();
        let said = match self {
            Self::Done(t) if !t.trim().is_empty() => short(t),
            Self::Failed(t) if fits(t) => format!("{line} {}", short(t)),
            _ => line.to_owned(),
        };
        (line, said)
    }
}

/// The request of this conversation that runs, and what is not said yet.
#[derive(Default)]
pub(super) struct Doing {
    doer: Option<Arc<dyn Doer>>,
    /// Counts the requests: news of an older one is ignored.
    id: u32,
    /// The turn it came from.
    turn: u32,
    running: bool,
    lang: String,
    news: VecDeque<News>,
}

impl Doing {
    pub(super) fn new(doer: Option<Arc<dyn Doer>>) -> Self {
        Self { doer, ..Self::default() }
    }

    pub(super) fn ready(&self) -> bool {
        self.doer.as_ref().is_some_and(|d| d.ready())
    }

    /// Ends what runs. Its news still comes.
    pub(super) fn halt(&mut self) {
        if self.running && let Some(d) = &self.doer {
            d.stop();
        }
    }

    /// The turn it came from goes on in other words, so it ends without a word.
    pub(super) fn withdraw(&mut self, turn: u32) {
        if self.running && self.turn == turn {
            self.halt();
            self.running = false;
            self.id += 1;
            self.news.clear();
        }
    }
}

impl Actor {
    /// Whether these words go to the computer, or stop it, without asking the brain.
    pub(super) fn is_doing(&self, text: &str) -> bool {
        (self.doing.running && crate::dive::is_stop(text)) || (names_computer(text) && self.doing.ready())
    }

    /// Deals with words that are for the computer; `false` when they are a turn for the brain.
    pub(super) fn took_doing(&mut self, text: &str, piece: Option<&Piece>) -> bool {
        let text = &super::super::namefix::fix(text);
        if !self.is_doing(text) {
            return false;
        }
        self.drop_spec();
        if self.reply.is_some() || self.playing {
            self.cut_off(CutBy::Words);
        }
        self.turn += 1;
        let lang = self.lang_of(text, piece.and_then(|p| p.lang.as_deref()));
        self.emit(ConverseEvent::UserFinal { session: self.id, turn: self.turn, text: text.to_owned(), lang: lang.clone(), replaces: None });
        self.history.push(ChatTurn { role: "user".into(), text: text.to_owned() });
        if self.doing.running && crate::dive::is_stop(text) {
            self.doing.halt(); // its end says so
        } else {
            self.act(self.turn, text, &lang, true);
        }
        true
    }

    /// Starts `task`, the person's words of `turn`. Once a turn.
    pub(super) fn act(&mut self, turn: u32, task: &str, lang: &str, say_so: bool) {
        let Some(doer) = self.doing.doer.clone().filter(|d| d.ready()) else { return };
        if self.doing.turn == turn {
            return;
        }
        let d = &mut self.doing;
        d.id += 1;
        (d.turn, d.running, d.lang) = (turn, true, lang.to_owned());
        d.news.clear();
        let (id, tx) = (d.id, self.tx.clone());
        match doer.start(task, Box::new(move |n| drop(tx.send(Cmd::Did(id, n))))) {
            Ok(()) if say_so => self.doing.news.push_back(News::Started),
            Ok(()) => {}
            Err(why) => self.on_did(id, News::Failed(why)),
        }
    }

    pub(super) fn on_did(&mut self, id: u32, news: News) {
        let d = &mut self.doing;
        if id != d.id || !d.running {
            return;
        }
        if news != News::Asks {
            d.running = false;
            d.news.clear(); // what it was doing no longer matters
        }
        d.news.push_back(news);
    }

    /// Says what is waiting, when nobody is talking.
    pub(super) fn tell_doing(&mut self) {
        if self.doing.news.is_empty() || self.stopping || self.reply.is_some() || self.playing || self.talking() {
            return;
        }
        let Some(news) = self.doing.news.pop_front() else { return };
        let lang = self.doing.lang.clone();
        let (line, said) = news.words(lang == "ar");
        self.turn += 1;
        let (session, turn) = (self.id, self.turn);
        self.spoken = super::heard::Spoken::aside(said.clone());
        let mut reply = self.voiced(turn, String::new(), &lang, Arc::default());
        if let Some(tx) = reply.speak_tx.take() {
            let _ = tx.send(said);
        }
        // The sentence is blank here, so a cut never hands the words to the page.
        reply.sentences.push_back(String::new());
        (reply.text, reply.source, reply.brain_done) = (line.to_owned(), Some(ReplySource::Local), true);
        reply.began = Instant::now();
        self.reply = Some(reply);
        self.emit(ConverseEvent::ReplyDelta { session, turn, text: line.to_owned() });
    }
}

#[cfg(test)]
#[path = "converse_doing_test.rs"]
mod tests;
