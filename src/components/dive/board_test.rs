use std::sync::{Arc, Mutex};

use tokio::sync::oneshot;

use super::{Board, State, View};
use crate::{
    computer::{Person as _, Question, Reason},
    dive::types::Phase,
};

fn board() -> (Board, Arc<Mutex<Vec<Option<View>>>>) {
    let (b, seen) = (Board::default(), Arc::new(Mutex::new(Vec::new())));
    let out = Arc::clone(&seen);
    b.draw_with(Box::new(move |v| out.lock().unwrap().push(v)));
    (b, seen)
}

fn send() -> Question {
    Question::Act { app: "Mail".into(), reason: Reason::Send, quote: "Send".into() }
}

fn text(seen: &Mutex<Vec<Option<View>>>) -> String {
    seen.lock().unwrap().last().unwrap().as_ref().map(|v| v.text.clone()).unwrap_or_default()
}

#[test]
fn a_question_stays_until_it_is_answered() {
    let (b, seen) = board();
    let (tx, mut rx) = oneshot::channel();
    b.ask(1, send(), tx);
    b.show(State::Working("scroll down".into()));
    assert!(text(&seen).contains("Mail"), "progress does not cover it");
    assert!(b.yes() && rx.try_recv().unwrap());
    assert_eq!(text(&seen), "scroll down");
    assert!(!b.yes() && !b.no(), "nothing is asked any more");
}

#[test]
fn a_question_that_is_over_leaves_and_an_older_end_does_not_take_a_newer_one() {
    let (b, seen) = board();
    let (tx, mut rx) = oneshot::channel();
    b.ask(1, send(), tx);
    let (tx2, _rx2) = oneshot::channel();
    b.ask(2, send(), tx2);
    assert!(rx.try_recv().is_err(), "the first lost its place: a no");
    b.forget(1);
    assert!(text(&seen).contains("Mail"));
    b.forget(2);
    assert!(seen.lock().unwrap().last().unwrap().is_none());
}

#[test]
fn an_app_is_asked_about_once_but_more_than_the_app_every_time() {
    let (b, _) = board();
    let apps = |more| Question::Apps { names: vec!["Notes".into()], more };
    let (tx, _rx) = oneshot::channel();
    b.ask(1, apps(false), tx);
    b.yes();
    let (tx, mut rx) = oneshot::channel();
    b.ask(2, apps(false), tx);
    assert!(rx.try_recv().unwrap());
    let (tx, mut rx) = oneshot::channel();
    b.ask(3, apps(true), tx);
    assert!(rx.try_recv().is_err(), "still open");
    assert_eq!(b.remembered(), ["Notes"]);
    b.forget_apps(Some("Notes"));
    assert!(b.remembered().is_empty());
}

#[test]
fn the_end_goes_away_unless_something_new_began() {
    let (b, seen) = board();
    let v = b.show(State::Ended(Phase::Done, "ok".into()));
    b.show(State::Listening);
    b.clear(v);
    assert!(seen.lock().unwrap().last().unwrap().is_some());
    let v = b.show(State::Ended(Phase::Done, "ok".into()));
    b.clear(v);
    assert!(seen.lock().unwrap().last().unwrap().is_none());
}

#[test]
fn the_voice_hears_of_a_question_only_when_the_person_must_answer() {
    let (b, _) = board();
    let n = Arc::new(Mutex::new(0));
    let count = Arc::clone(&n);
    b.told(Some(Arc::new(move |_| *count.lock().unwrap() += 1)));
    let notes = || Question::Apps { names: vec!["Notes".into()], more: false };
    let (tx, _rx) = oneshot::channel();
    b.ask(1, notes(), tx);
    b.yes();
    let (tx, _rx) = oneshot::channel();
    b.ask(2, notes(), tx);
    assert_eq!(*n.lock().unwrap(), 1, "the second was remembered, so nobody is asked");
    b.told(None);
    let (tx, _rx) = oneshot::channel();
    b.ask(3, send(), tx);
    assert_eq!(*n.lock().unwrap(), 1, "a typed request tells nobody");
}
