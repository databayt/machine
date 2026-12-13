//! A sentence split by a long pause is one question through the whole actor (`converse_join.rs`).
use super::*;

fn finals(e: &[ConverseEvent]) -> Vec<(u32, String, Option<u32>)> {
    e.iter().filter_map(|x| if let ConverseEvent::UserFinal { turn, text, replaces, .. } = x { Some((*turn, text.clone(), *replaces)) } else { None }).collect()
}

fn two_halves(r: &Rig) {
    r.feed(&[room(0.5), tone(1.0), room(0.7)].concat());
    r.wait("the first half", |e| user_finals(e) == 1);
    r.feed(&[tone(1.0), room(1.2)].concat());
    r.wait("the second half", |e| user_finals(e) == 2);
}

#[test]
fn a_pause_split_sentence_is_one_brain_request_and_the_page_line_is_replaced() {
    // The brain never answers, so the first half has not spoken when the second arrives.
    let r = rig(FakeBrain::new(Vec::new(), true));
    two_halves(&r);
    let seen = r.close();
    assert_eq!(finals(&seen), [(1, "question 1".to_owned(), None), (2, "question 1 question 2".to_owned(), Some(1))], "{seen:?}");
    let asked = r.brain.seen.lock().unwrap().clone();
    assert_eq!(asked.iter().map(|q| q.text.as_str()).collect::<Vec<_>>(), ["question 1", "question 1 question 2"]);
    assert!(asked[1].history.is_empty(), "neither half nor the cancelled reply is a turn of its own: {:?}", asked[1].history);
}

#[test]
fn a_reply_that_has_spoken_is_cut_off_as_before() {
    let r = rig(FakeBrain::new(vec![BrainEvent::Delta("Hello there. ".into())], true));
    r.feed(&[room(0.5), tone(1.0), room(1.2)].concat());
    r.wait("audio", |e| e.iter().any(|x| matches!(x, ConverseEvent::ReplyAudio { .. })));
    r.feed(&[tone(1.0), room(1.2)].concat());
    r.wait("the second turn", |e| user_finals(e) == 2);
    let seen = r.close();
    assert_eq!(finals(&seen), [(1, "question 1".to_owned(), None), (2, "question 2".to_owned(), None)], "{seen:?}");
}
