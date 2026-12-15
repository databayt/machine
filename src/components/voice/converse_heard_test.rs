use std::time::Duration;

use super::*;

fn history() -> Vec<ChatTurn> {
    vec![ChatTurn { role: "user".into(), text: "q".into() }, ChatTurn { role: "assistant".into(), text: "One. Two.".into() }]
}

/// Two sentences of a second each, cut after `ms` of playing.
fn cut_after(ms: u64) -> Vec<String> {
    let (mut spoken, at, mut h) = (Spoken::default(), Instant::now(), history());
    spoken.sent("One.".into(), 1.0);
    spoken.sent("Two.".into(), 1.0);
    if ms > 0 {
        spoken.playing(true, at);
    }
    let kept = spoken.cut(at + Duration::from_millis(ms), &mut h);
    // What the page is told is what the history keeps.
    assert_eq!(kept.filter(|k| !k.is_empty()), (h.len() == 2 && h[1].text.ends_with('…')).then(|| h[1].text.clone()));
    h.into_iter().map(|t| t.text).collect()
}

#[test]
fn only_the_sentences_that_started_playing_stay() {
    assert_eq!(cut_after(500), ["q", "One. …"]);
    assert_eq!(cut_after(1500), ["q", "One. Two."]);
}

#[test]
fn a_reply_cut_before_any_sound_leaves_only_the_question() {
    assert_eq!(cut_after(0), ["q"]);
}

#[test]
fn a_reply_with_no_audio_stays_whole() {
    let mut h = history();
    Spoken::default().cut(Instant::now(), &mut h);
    assert_eq!(h.len(), 2);
    assert_eq!(h[1].text, "One. Two.");
}
