//! The computer in a conversation, through the whole actor (`converse_doing.rs`).
use super::{super::tests::*, *};
use crate::voice::converse::io::BrainEvent;
use std::{sync::Mutex, time::Duration};

#[derive(Default)]
struct FakeDoer {
    off: bool,
    refuses: bool,
    asked: Mutex<Vec<(String, Tell)>>,
    stops: Mutex<u32>,
}

impl Doer for FakeDoer {
    fn ready(&self) -> bool {
        !self.off
    }
    fn start(&self, task: &str, tell: Tell) -> Result<(), String> {
        if self.refuses {
            return Err("the Mac is locked".into());
        }
        self.asked.lock().unwrap().push((task.into(), tell));
        Ok(())
    }
    fn stop(&self) {
        *self.stops.lock().unwrap() += 1;
        if let Some((_, tell)) = self.asked.lock().unwrap().last() {
            tell(News::Stopped);
        }
    }
}

impl FakeDoer {
    fn tasks(&self) -> Vec<String> {
        self.asked.lock().unwrap().iter().map(|a| a.0.clone()).collect()
    }
    fn tell(&self, n: usize, news: News) {
        (self.asked.lock().unwrap()[n].1)(news);
    }
}

fn computer() -> Arc<FakeBrain> {
    FakeBrain::new(vec![BrainEvent::Delta("On it. ".into()), BrainEvent::Computer, BrainEvent::Computer, BrainEvent::Done(ReplySource::Haiku)], false)
}

fn with(brain: Arc<FakeBrain>, doer: &Arc<FakeDoer>) -> Rig {
    let d: Arc<dyn Doer> = doer.clone();
    rig_with(brain, FakeSpeaker::new(false), |c| c.doer = Some(d))
}

fn said(r: &Rig) -> Vec<String> {
    r.speaker.said.lock().unwrap().iter().map(|s| s.0.clone()).collect()
}

#[test]
fn the_computer_gets_the_persons_own_words_once() {
    let d = Arc::new(FakeDoer::default());
    let r = with(computer(), &d);
    r.feed(&utterance());
    r.wait("reply done", |e| done(e, 1));
    assert_eq!(d.tasks(), ["question 1"], "what was heard, once, though the brain said it twice");
    assert!(r.brain.seen.lock().unwrap()[0].computer, "the brain is told that it may");
    r.close();
}

#[test]
fn a_result_is_said_aloud_and_never_reaches_the_page_or_the_next_question() {
    let d = Arc::new(FakeDoer::default());
    let r = with(computer(), &d);
    r.feed(&utterance());
    r.wait("reply done", |e| done(e, 1));
    d.tell(0, News::Done("The balance is 4210.".into()));
    r.wait("the result", |e| done(e, 2));
    assert_eq!(said(&r).last().unwrap(), "The balance is 4210.");
    r.feed(&utterance());
    r.wait("next turn", |e| done(e, 3));
    let seen = format!("{:?}", r.close());
    assert!(!seen.contains("4210") && seen.contains("Done, on your computer."), "{seen}");
    let asked = format!("{:?}", r.brain.seen.lock().unwrap()[1]);
    assert!(!asked.contains("4210") && asked.contains("Done, on your computer."), "{asked}");
}

#[test]
fn a_result_cut_short_does_not_give_its_words_away() {
    let d = Arc::new(FakeDoer::default());
    let r = with(computer(), &d);
    r.feed(&utterance());
    r.wait("reply done", |e| done(e, 1));
    d.tell(0, News::Done("The balance is 4210.".into()));
    r.wait("the result", |e| done(e, 2));
    r.h.playing(true);
    r.feed(&utterance());
    r.wait("cut", |e| barges(e).contains(&2));
    let seen = format!("{:?}", r.close());
    assert!(!seen.contains("4210"), "{seen}");
}

#[test]
fn an_early_brain_does_nothing_until_the_words_are_the_turn() {
    let d = Arc::new(FakeDoer::default());
    let r = with(computer(), &d);
    r.feed(&[room(0.5), tone(1.0), room(0.3)].concat());
    let end = Instant::now() + Duration::from_secs(10);
    while r.brain.seen.lock().unwrap().is_empty() {
        assert!(Instant::now() < end, "the early brain was not asked");
        std::thread::sleep(Duration::from_millis(5));
    }
    std::thread::sleep(Duration::from_millis(150));
    assert!(d.tasks().is_empty(), "the person has not finished");
    r.feed(&room(1.0));
    r.wait("reply done", |e| done(e, 1));
    assert_eq!(d.tasks(), ["question 1"]);
    r.close();
}

#[test]
fn off_means_the_brain_is_not_told_and_nothing_starts() {
    let d = Arc::new(FakeDoer { off: true, ..FakeDoer::default() });
    let r = with(computer(), &d);
    r.feed(&utterance());
    r.wait("reply done", |e| done(e, 1));
    assert!(!r.brain.seen.lock().unwrap()[0].computer);
    assert!(d.tasks().is_empty());
    r.close();
}

#[test]
fn a_refusal_is_said_with_its_reason() {
    let d = Arc::new(FakeDoer { refuses: true, ..FakeDoer::default() });
    let r = with(computer(), &d);
    r.feed(&utterance());
    r.wait("the refusal", |e| done(e, 2));
    assert_eq!(said(&r).last().unwrap(), "That didn't work on your computer. the Mac is locked");
    r.close();
}

/// The actor without audio, for words the fake speech model does not say.
fn hears(r: &Rig, text: &str) {
    let _ = r.h.tx.send(Cmd::Sess(crate::voice::types::SessionEvent::Final { session: 1, text: text.into(), seq: 0 }));
}

#[test]
fn words_that_name_the_computer_never_reach_the_brain_and_stop_ends_it() {
    let d = Arc::new(FakeDoer::default());
    let r = with(FakeBrain::says("I heard you."), &d);
    hears(&r, "Open Notes on my computer");
    r.wait("on it", |e| done(e, 2));
    assert_eq!(d.tasks(), ["Open Notes on my computer"]);
    assert_eq!(said(&r), ["On it."]);
    hears(&r, "Stop.");
    r.wait("stopped", |e| done(e, 4));
    assert_eq!((*d.stops.lock().unwrap(), said(&r).last().unwrap().as_str()), (1, "I stopped."));
    assert!(r.brain.seen.lock().unwrap().is_empty(), "no brain was asked");
    hears(&r, "Stop.");
    r.wait("a stop with nothing to stop is a turn", |e| done(e, 5));
    assert_eq!(r.brain.seen.lock().unwrap().len(), 1);
    r.close();
}

#[test]
fn news_of_an_older_request_is_not_said() {
    let d = Arc::new(FakeDoer::default());
    let r = with(FakeBrain::says("I heard you."), &d);
    hears(&r, "Open Notes on my computer");
    r.wait("first", |e| done(e, 2));
    hears(&r, "Open Mail on my computer");
    r.wait("second", |e| done(e, 4));
    d.tell(0, News::Stopped);
    d.tell(1, News::Asks);
    r.wait("the question", |e| done(e, 5));
    assert_eq!(said(&r), ["On it.", "On it.", "I need your yes. Look at the top of your screen."]);
    r.close();
}

#[test]
fn only_words_that_name_the_computer_as_the_place_count() {
    for yes in ["Open Notes on my computer.", "On my computer, open Notes", "please open Notes on my computer please", "افتح الملاحظات على الكمبيوتر"] {
        assert!(names_computer(yes), "{yes}");
    }
    for no in ["open Notes", "on my computer", "my computer is slow", "what on my computer is it about", "open an issue"] {
        assert!(!names_computer(no), "{no}");
    }
}

#[test]
fn a_reason_in_the_other_language_is_left_out() {
    assert_eq!(News::Failed("the Mac is locked".into()).words(true).1, "ما نفع على جهازك.");
    assert!(News::Failed("ما لقيت الملف".into()).words(true).1.ends_with("ما لقيت الملف"));
}

#[test]
fn closing_the_conversation_stops_the_computer() {
    for cancel in [false, true] {
        let d = Arc::new(FakeDoer::default());
        let r = with(FakeBrain::says("I heard you."), &d);
        hears(&r, "Open Notes on my computer");
        r.wait("on it", |e| done(e, 2));
        if cancel {
            r.h.cancel();
        } else {
            r.close();
        }
        let end = Instant::now() + Duration::from_secs(5);
        while *d.stops.lock().unwrap() == 0 {
            assert!(Instant::now() < end, "still running (cancel: {cancel})");
            std::thread::sleep(Duration::from_millis(5));
        }
    }
}
