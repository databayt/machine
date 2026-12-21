//! The early final (`converse_early.rs`): the brain starts in the pause, the page hears nothing of it until the close.
#![allow(clippy::cast_precision_loss, clippy::cast_possible_truncation, clippy::cast_sign_loss)]
use crate::voice::session::vad::{Early, Out, Vad, VadConfig};

use super::*;

/// What a page may only hear from a turn that has begun.
fn turn_event(e: &ConverseEvent) -> bool {
    !matches!(e, ConverseEvent::Level { .. } | ConverseEvent::Interim { .. } | ConverseEvent::SilentInput { .. } | ConverseEvent::Closed { .. })
}

/// Speech, then 300 ms of the 500 ms pause: the early decode is due, the close is not.
fn speech_then_part_of_the_pause() -> Vec<f32> {
    [room(0.5), tone(1.0), room(0.3)].concat()
}

fn briefed(r: &Rig, n: usize) {
    let end = Instant::now() + Duration::from_secs(10);
    while r.brain.seen.lock().unwrap().len() < n {
        assert!(Instant::now() < end, "the brain was not asked {n} times");
        std::thread::sleep(Duration::from_millis(5));
    }
}

fn replies(e: &[ConverseEvent]) -> String {
    e.iter().filter_map(|x| if let ConverseEvent::ReplyDelta { text, .. } = x { Some(text.as_str()) } else { None }).collect()
}

// ───────────── the detector's offer ─────────────

fn early_vad() -> Vad {
    Vad::new(VadConfig { hangover: 20, early: 10, ..VadConfig::default() })
}

fn run(vad: &mut Vad, pcm: &[f32]) -> Vec<Out> {
    pcm.chunks(1600).flat_map(|c| vad.push(c)).collect()
}

fn offers(outs: &[Out]) -> Vec<&Early> {
    outs.iter().filter_map(|o| if let Out::Early(e) = o { Some(e) } else { None }).collect()
}

fn pieces(outs: &[Out]) -> Vec<&Vec<f32>> {
    outs.iter().filter_map(|o| if let Out::Piece(p) = o { Some(p) } else { None }).collect()
}

#[test]
fn the_early_offer_is_the_piece_that_closes_when_only_quiet_follows() {
    let outs = run(&mut early_vad(), &[room(0.5), tone(1.0), room(1.2)].concat());
    let (early, piece) = (offers(&outs), pieces(&outs));
    assert_eq!((early.len(), piece.len()), (1, 1));
    assert_eq!(&early[0].piece, piece[0], "byte for byte the piece that closes");
    let at = |f: fn(&Out) -> bool| outs.iter().position(f).unwrap();
    assert!(at(|o| matches!(o, Out::Early(_))) < at(|o| matches!(o, Out::Piece(_))));
}

#[test]
fn speech_after_the_offer_makes_it_stale() {
    let outs = run(&mut early_vad(), &[room(0.5), tone(1.0), room(0.3), tone(0.5), room(1.2)].concat());
    let (early, piece) = (offers(&outs), pieces(&outs));
    assert_eq!((early.len(), piece.len()), (2, 1), "one offer per pause");
    assert!(early[0].loud < early[1].loud, "the first offer is older than the speech that followed");
    assert_ne!(&early[0].piece, piece[0]);
    assert_eq!(&early[1].piece, piece[0]);
}

#[test]
fn no_offer_when_off_for_a_blip_or_for_a_pause_shorter_than_the_early_mark() {
    let audio = [room(0.5), tone(1.0), room(1.2)].concat();
    assert_eq!(offers(&run(&mut Vad::new(VadConfig { hangover: 20, ..VadConfig::default() }), &audio)).len(), 0);
    assert_eq!(offers(&run(&mut early_vad(), &[room(0.5), tone(0.1), room(1.2)].concat())).len(), 0);
    assert_eq!(offers(&run(&mut early_vad(), &[room(0.5), tone(1.0), room(0.2), tone(1.0), room(0.2)].concat())).len(), 0);
}

#[test]
fn no_offer_for_a_piece_the_length_limit_could_cut_before_the_pause_ends() {
    // 24.6 s of speech: 250 ms of quiet is still inside the limit, 500 ms is not.
    let outs = run(&mut early_vad(), &[tone(24.6), room(1.2)].concat());
    assert_eq!(offers(&outs).len(), 0);
    assert_eq!(pieces(&outs).len(), 1);
}

// ───────────── the turn ─────────────

#[test]
fn early_words_start_the_brain_in_the_pause_and_the_page_hears_it_at_the_close() {
    let r = rig(FakeBrain::echoes(false));
    r.feed(&speech_then_part_of_the_pause());
    briefed(&r, 1);
    std::thread::sleep(Duration::from_millis(150));
    // The brain has answered by now, and none of it is out.
    let quiet: Vec<_> = r.seen().into_iter().filter(turn_event).collect();
    assert!(quiet.is_empty(), "{quiet:?}");
    assert!(r.speaker.said.lock().unwrap().is_empty(), "nothing is voiced before the close");
    assert_eq!(r.brain.seen.lock().unwrap()[0].text, "question 1");

    r.feed(&room(1.0));
    r.wait("reply done", |e| done(e, 1));
    let seen = r.close();
    assert!(matches!(&seen[0], ConverseEvent::UserFinal { turn: 1, text, .. } if text == "question 1"), "{seen:?}");
    assert!(matches!(seen[1], ConverseEvent::Thinking { turn: 1, .. }), "{seen:?}");
    assert_eq!(replies(&seen), "Re question 1. ");
    assert_eq!(user_finals(&seen), 1);
    assert_eq!(r.brain.seen.lock().unwrap().len(), 1, "one brain call for the turn");
    assert_eq!(r.tr.decodes.lock().unwrap().len(), 1, "the piece was decoded once, early");
    assert!(r.tr.decodes.lock().unwrap()[0].is_some());
    assert_eq!(r.speaker.said.lock().unwrap().len(), 1);
    assert!(seen.iter().any(|e| matches!(e, ConverseEvent::ReplyAudio { turn: 1, seq: 0, .. })));
}

#[test]
fn a_failure_of_the_early_brain_is_told_at_the_close_and_its_code_is_logged() {
    let (r, rows) = logging_rig(FakeBrain::new(vec![BrainEvent::Error { code: "offline", msg: "no road".into() }, BrainEvent::Done(ReplySource::None)], false));
    r.feed(&speech_then_part_of_the_pause());
    briefed(&r, 1);
    std::thread::sleep(Duration::from_millis(150));
    assert!(!r.seen().iter().any(|e| matches!(e, ConverseEvent::Error { .. })), "nothing of the early brain is out before the close");

    r.feed(&room(1.0));
    let seen = r.wait("reply done", |e| done(e, 1));
    let got = wait_rows(&rows, 1);
    r.close();
    assert!(seen.iter().any(|e| matches!(e, ConverseEvent::Error { msg, .. } if msg == "no road")), "{seen:?}");
    assert_eq!(got[0].why.as_deref(), Some("offline"), "the held stream's code reaches the turn log");
    assert_eq!(r.brain.seen.lock().unwrap().len(), 1, "one brain call for the turn");
}

#[test]
fn a_brain_still_talking_at_the_close_goes_on_live() {
    let r = rig(FakeBrain::echoes(true));
    r.feed(&speech_then_part_of_the_pause());
    briefed(&r, 1);
    r.feed(&room(1.0));
    r.wait("the turn and its first words", |e| user_finals(e) == 1 && replies(e) == "Re question 1. ");
    r.h.interrupt();
    r.wait("barge in", |e| !barges(e).is_empty());
    r.close();
    assert_eq!(r.brain.cancelled.load(Ordering::SeqCst), 1, "the adopted stream is the turn's: interrupt cancels it");
}

#[test]
fn speech_after_the_early_decode_cancels_the_brain_and_nothing_of_it_reaches_the_page() {
    let r = rig(FakeBrain::echoes(true));
    r.feed(&speech_then_part_of_the_pause());
    briefed(&r, 1);
    r.feed(&tone(0.6));
    let end = Instant::now() + Duration::from_secs(10);
    while r.brain.cancelled.load(Ordering::SeqCst) < 1 {
        assert!(Instant::now() < end, "the early brain was not cancelled");
        std::thread::sleep(Duration::from_millis(5));
    }
    std::thread::sleep(Duration::from_millis(100));
    let said: Vec<_> = r.seen().into_iter().filter(turn_event).collect();
    assert!(said.is_empty(), "{said:?}");
    assert!(r.speaker.said.lock().unwrap().is_empty());

    // The pause that follows runs the turn on the whole piece.
    r.feed(&room(1.2));
    let seen = r.wait("the turn's audio", |e| e.iter().any(|x| matches!(x, ConverseEvent::ReplyAudio { .. })));
    assert!(matches!(&seen[0], ConverseEvent::UserFinal { turn: 1, text, .. } if text == "question 2"), "{seen:?}");
    assert_eq!(replies(&seen), "Re question 2. ", "nothing of the first brain");
    assert_eq!(user_finals(&seen), 1);
    let asked = r.brain.seen.lock().unwrap().clone();
    assert_eq!(asked.len(), 2);
    assert!(asked[0].cancel.load(Ordering::Acquire));
    assert_eq!(asked[1].text, "question 2");
    assert!(asked[1].history.is_empty(), "the dropped stream left no history");
    r.close();
}

#[test]
fn a_decode_that_finds_no_words_starts_no_brain_and_the_close_decodes_again() {
    let r = rig(FakeBrain::echoes(false));
    r.feed(&[room(0.5), mumble(1.0), room(1.2)].concat());
    std::thread::sleep(Duration::from_millis(300));
    assert_eq!(user_finals(&r.close()), 0);
    assert!(r.brain.seen.lock().unwrap().is_empty());
    assert_eq!(r.tr.decodes.lock().unwrap().len(), 2, "the early decode and the close's own");
}

#[test]
fn a_cut_piece_never_goes_early() {
    // 24.6 s of speech, then a pause: the 25 s limit cuts the piece inside the pause.
    let r = rig(FakeBrain::echoes(false));
    r.feed(&[tone(24.6), room(1.2)].concat());
    r.wait("the turn", |e| done(e, 1));
    r.close();
    assert_eq!(*r.tr.decodes.lock().unwrap(), [None], "one ordinary decode, no early one");
    assert_eq!(r.brain.seen.lock().unwrap().len(), 1);

    // Speech past the limit: the first piece is cut mid-word.
    let r = rig(FakeBrain::echoes(false));
    r.feed(&[tone(26.0), room(1.2)].concat());
    // On a busy machine the second piece is heard before the first reply ends, and the two become one turn.
    r.wait("a reply", |e| done(e, 1) || done(e, 2));
    r.close();
    assert_eq!(r.tr.decodes.lock().unwrap()[0], None);
}

#[test]
fn muting_drops_the_early_brain() {
    let r = rig(FakeBrain::echoes(true));
    r.feed(&speech_then_part_of_the_pause());
    briefed(&r, 1);
    r.h.mute(true);
    let end = Instant::now() + Duration::from_secs(10);
    while r.brain.cancelled.load(Ordering::SeqCst) < 1 {
        assert!(Instant::now() < end, "the early brain was not cancelled");
        std::thread::sleep(Duration::from_millis(5));
    }
    let seen = r.close();
    assert_eq!(user_finals(&seen), 0, "{seen:?}");
}

#[test]
fn a_reply_in_flight_blocks_the_early_brain() {
    // The first reply has spoken (a silent one would be joined to the next question: `converse_join.rs`).
    let r = rig(FakeBrain::new(vec![BrainEvent::Delta("Well. ".into())], true));
    r.feed(&utterance());
    r.wait("first words", |e| e.iter().any(|x| matches!(x, ConverseEvent::ReplyAudio { .. })));
    // The page played them: only what was heard stays in the history (`converse_heard.rs`).
    r.h.playing(true);
    std::thread::sleep(Duration::from_millis(20));
    r.h.playing(false);
    // A second question while the first reply is still going: its history is only known once that reply is cut off.
    r.feed(&speech_then_part_of_the_pause());
    std::thread::sleep(Duration::from_millis(200));
    assert_eq!(r.brain.seen.lock().unwrap().len(), 1, "no early brain over a running reply");
    r.feed(&room(1.0));
    r.wait("the second turn", |e| user_finals(e) == 2);
    let asked = r.brain.seen.lock().unwrap().clone();
    assert_eq!(asked[1].history.len(), 2, "the cut-off reply is in the history of the second turn");
    r.close();
}

// ───────────── the turn log ─────────────

#[test]
fn the_row_keeps_the_end_of_turn_and_dates_the_early_stages_honestly() {
    let (r, rows) = logging_rig(FakeBrain::echoes(false));
    r.feed(&speech_then_part_of_the_pause());
    briefed(&r, 1);
    // 200 ms of the pause have passed in the room; the rest of it, and the close, come now.
    std::thread::sleep(Duration::from_millis(200));
    r.feed(&room(1.0));
    r.wait("reply done", |e| done(e, 1));
    r.h.playing(true);
    r.h.playing(false);
    let got = wait_rows(&rows, 1);
    r.close();
    let m = &got[0].ms;
    assert!(!got[0].forced, "{got:?}");
    assert_eq!(m.endpoint, Some(500), "the end of turn is still the close");
    let (transcript, first_token, first_sentence) = (m.transcript.unwrap(), m.first_token.unwrap(), m.first_sentence.unwrap());
    assert!(transcript < 500, "the words were ready before the close: {m:?}");
    assert!(first_token < 500, "the brain's first words came before the close: {m:?}");
    assert!(transcript <= first_token);
    assert!(first_sentence >= 500, "the voice got its first sentence at the close or later: {m:?}");
    assert!(m.audio_ready.is_some() && m.first_audio.is_some());
}

#[test]
fn an_early_answer_keeps_its_timing_and_the_row_says_early() {
    use crate::voice::turnlog::KunTiming;
    let t = KunTiming { total: Some(900), notes: Some(180), found: Some("hit".into()), ..KunTiming::default() };
    let brain = Arc::new(FakeBrain { script: vec![BrainEvent::Timing(t.clone()), BrainEvent::Done(ReplySource::Haiku)], echo: true, hang: false, seen: Mutex::new(Vec::new()), cancelled: AtomicUsize::new(0) });
    let (r, rows) = logging_rig(brain);
    r.feed(&speech_then_part_of_the_pause());
    briefed(&r, 1);
    std::thread::sleep(Duration::from_millis(200));
    r.feed(&room(1.0));
    r.wait("reply done", |e| done(e, 1));
    r.h.playing(true);
    r.h.playing(false);
    let got = wait_rows(&rows, 1);
    r.close();
    assert_eq!(got[0].kun, Some(t));
    assert!(got[0].early, "{got:?}");
    assert_eq!(r.brain.seen.lock().unwrap().len(), 1, "the brain was asked once, on the early decode");
}

#[test]
fn the_judge_hears_the_piece_in_its_pause_and_its_percent_is_in_the_turns_row() {
    struct Sure(Mutex<Vec<usize>>);
    impl crate::voice::turn_judge::TurnJudge for Sure {
        fn finished(&self, pcm: &[f32]) -> Option<f32> {
            self.0.lock().unwrap().push(pcm.len());
            Some(0.874)
        }
    }
    let judge = Arc::new(Sure(Mutex::default()));
    let rows = Arc::new(Mutex::new(Vec::new()));
    let (store, given) = (Arc::clone(&rows), judge.clone());
    let r = rig_with(FakeBrain::says("Fine."), FakeSpeaker::new(false), move |c| {
        c.judge = Some(given);
        c.log = Some(Arc::new(move |row| store.lock().unwrap().push(row)));
    });
    r.feed(&utterance());
    r.wait("the reply", |e| done(e, 1));
    r.close();
    assert_eq!(judge.0.lock().unwrap().len(), 1, "one look a pause, and none at the close");
    assert_eq!(rows.lock().unwrap()[0].finished, Some(87));
}
