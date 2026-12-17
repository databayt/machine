use super::{State, view};
use crate::{
    computer::{Question, Reason},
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
