use super::{State, view};
use crate::{
    computer::{NO_ANSWER, Question, Reason},
    dive::types::Phase,
};

#[test]
fn every_state_has_words_and_only_work_has_a_stop() {
    for ar in [false, true] {
        assert!(view(&State::Idle, None, ar).is_none());
        assert!(view(&State::Listening, None, ar).unwrap().no.is_none());
        for s in [State::Hearing, State::Working(String::new()), State::Working("scroll down".into())] {
            let v = view(&s, None, ar).unwrap();
            assert!(!v.text.is_empty() && v.no.is_some() && v.yes.is_none() && v.rtl == ar);
        }
        for p in [Phase::Done, Phase::Stopped, Phase::Declined, Phase::Failed] {
            assert!(!view(&State::Ended(p, String::new()), None, ar).unwrap().text.is_empty());
        }
    }
}

#[test]
fn a_question_names_the_app_and_the_button_and_wins_over_the_state() {
    let q = Question::Act { app: "Mail".into(), reason: Reason::Send, quote: "Send".into() };
    let v = view(&State::Working("click #3".into()), Some(&q), false).unwrap();
    assert_eq!(v.text, "Mail: «Send» sends something. Go on?");
    assert!(v.yes.is_some() && v.no == Some("No"));
    let long = Question::Act { app: "Mail".into(), reason: Reason::LineBreak, quote: "a".repeat(500) };
    assert!(view(&State::Idle, Some(&long), true).unwrap().text.chars().count() < 170);
}

#[test]
fn a_question_nobody_answered_is_not_told_as_a_no() {
    let end = |text: &str, ar| view(&State::Ended(Phase::Declined, text.into()), None, ar).unwrap().text;
    for ar in [false, true] {
        let no = end("not done: it sends something, and the person said no", ar);
        for missed in [NO_ANSWER.to_owned(), format!("not done: it sends something, and {NO_ANSWER}")] {
            assert_ne!(end(&missed, ar), no);
        }
    }
    assert!(end(NO_ANSWER, false).starts_with("Nobody answered"));
}
