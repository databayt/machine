use std::time::{Duration, Instant};

use super::*;

fn ms(n: u64) -> Duration {
    Duration::from_millis(n)
}

#[test]
fn marks_are_offsets_from_speech_end() {
    let end = Instant::now();
    let mut c = TurnClock::start(end, false);
    c.mark(Stage::Endpoint, end + ms(700));
    c.mark(Stage::Transcript, end + ms(1_100));
    assert_eq!(c.get(Stage::Endpoint), Some(700));
    assert_eq!(c.get(Stage::Transcript), Some(1_100));
    assert_eq!(c.get(Stage::FirstToken), None);
    assert!(!c.forced());
}

#[test]
fn the_first_mark_of_a_stage_wins() {
    let end = Instant::now();
    let mut c = TurnClock::start(end, false);
    c.mark(Stage::FirstAudio, end + ms(900));
    c.mark(Stage::FirstAudio, end + ms(2_000));
    assert_eq!(c.get(Stage::FirstAudio), Some(900));
}

#[test]
fn a_mark_before_speech_end_is_zero() {
    let base = Instant::now();
    let mut c = TurnClock::start(base + ms(1_000), true);
    c.mark(Stage::Endpoint, base);
    assert_eq!(c.get(Stage::Endpoint), Some(0));
    assert!(c.forced());
}

#[test]
fn speech_end_subtracts_the_hangover_only_when_not_forced() {
    let closed = Instant::now() + ms(5_000);
    assert_eq!(speech_end(closed, ms(700), false), closed.checked_sub(ms(700)).unwrap());
    assert_eq!(speech_end(closed, ms(700), true), closed);
}

#[test]
fn a_full_turn_sets_every_field_but_cleaned() {
    let end = Instant::now();
    let mut c = TurnClock::start(end, false);
    let stages = [
        Stage::Endpoint,
        Stage::Transcript,
        Stage::FirstToken,
        Stage::FirstSentence,
        Stage::AudioReady,
        Stage::FirstAudio,
        Stage::AudioEnd,
        Stage::Interrupt,
        Stage::InterruptStop,
    ];
    for (s, n) in stages.into_iter().zip(1_u64..) {
        c.mark(s, end + ms(100 * n));
    }
    let m = c.ms();
    assert_eq!(m.endpoint, Some(100));
    assert_eq!(m.transcript, Some(200));
    assert_eq!(m.first_token, Some(300));
    assert_eq!(m.first_sentence, Some(400));
    assert_eq!(m.audio_ready, Some(500));
    assert_eq!(m.first_audio, Some(600));
    assert_eq!(m.audio_end, Some(700));
    assert_eq!(m.interrupt, Some(800));
    assert_eq!(m.interrupt_stop, Some(900));
    assert_eq!(m.cleaned, None);
}

#[test]
fn an_interrupted_turn_has_the_pair_and_no_audio_end() {
    let end = Instant::now();
    let mut c = TurnClock::start(end, false);
    c.mark(Stage::FirstAudio, end + ms(800));
    c.mark(Stage::Interrupt, end + ms(2_000));
    c.mark(Stage::InterruptStop, end + ms(2_120));
    let m = c.ms();
    assert_eq!(m.interrupt, Some(2_000));
    assert_eq!(m.interrupt_stop, Some(2_120));
    assert_eq!(m.audio_end, None);
}

// ───────────── Tracker ─────────────

fn tracker() -> Tracker {
    Tracker::new(ms(700), 400_000, Some("base".into()))
}

/// A tracker whose piece 0 closed at base + 1000 ms, with a turn open since base + 1400 ms (speech ended at +300 ms).
fn open_turn(base: Instant) -> Tracker {
    let mut t = tracker();
    t.piece_closed(base + ms(1_000), 16_000);
    assert!(t.turn(Some(0), base + ms(1_400), "en").is_none());
    t
}

#[test]
fn a_normal_turn_gives_one_row_with_every_stage() {
    let base = Instant::now();
    let mut t = open_turn(base);
    t.mark(Stage::FirstToken, base + ms(1_600));
    t.mark(Stage::FirstSentence, base + ms(1_900));
    t.audio(base + ms(2_300));
    assert!(t.playing(true, base + ms(2_400)).is_none());
    assert!(t.reply_done(ReplySource::Haiku).is_none());
    let row = t.playing(false, base + ms(5_000)).unwrap();
    assert_eq!(row.mode, TurnMode::Converse);
    assert_eq!((row.lang.as_deref(), row.model.as_deref(), row.source.as_deref()), (Some("en"), Some("base"), Some("haiku")));
    assert!(!row.forced);
    let m = row.ms;
    assert_eq!(m.endpoint, Some(700));
    assert_eq!(m.transcript, Some(1_100));
    assert_eq!(m.first_token, Some(1_300));
    assert_eq!(m.first_sentence, Some(1_600));
    assert_eq!(m.audio_ready, Some(2_000));
    assert_eq!(m.first_audio, Some(2_100));
    assert_eq!(m.audio_end, Some(4_700));
    assert_eq!((m.interrupt, m.interrupt_stop), (None, None));
    assert!(t.flush().is_none());
}

#[test]
fn going_quiet_between_two_sentences_does_not_end_the_turn() {
    let base = Instant::now();
    let mut t = open_turn(base);
    t.audio(base + ms(2_000));
    t.playing(true, base + ms(2_100));
    assert!(t.playing(false, base + ms(2_500)).is_none());
    t.audio(base + ms(3_000));
    t.playing(true, base + ms(3_100));
    assert!(t.reply_done(ReplySource::Local).is_none());
    let row = t.playing(false, base + ms(4_000)).unwrap();
    assert_eq!(row.ms.audio_end, Some(3_700));
    assert_eq!(row.source.as_deref(), Some("local"));
}

#[test]
fn done_after_the_final_quiet_closes_at_once() {
    let base = Instant::now();
    let mut t = open_turn(base);
    t.audio(base + ms(2_000));
    t.playing(true, base + ms(2_100));
    assert!(t.playing(false, base + ms(3_000)).is_none());
    let row = t.reply_done(ReplySource::Haiku).unwrap();
    assert_eq!(row.ms.audio_end, Some(2_700));
}

#[test]
fn a_reply_that_never_got_audio_closes_when_done() {
    let base = Instant::now();
    let mut t = open_turn(base);
    let row = t.reply_done(ReplySource::None).unwrap();
    assert_eq!((row.source.as_deref(), row.ms.audio_end, row.ms.first_audio), (Some("none"), None, None));
}

#[test]
fn a_voice_barge_in_back_dates_the_interrupt_and_has_no_audio_end() {
    let base = Instant::now();
    let mut t = open_turn(base);
    t.audio(base + ms(2_000));
    t.playing(true, base + ms(2_100));
    assert!(t.interrupted(base + ms(3_000), CutBy::Voice(ms(400))).is_none());
    let row = t.playing(false, base + ms(3_100)).unwrap();
    assert_eq!((row.ms.interrupt, row.ms.interrupt_stop, row.ms.audio_end), (Some(2_300), Some(2_800), None));
    assert_eq!(row.cut.as_deref(), Some("voice"));
}

#[test]
fn a_tap_while_nothing_plays_returns_the_row_at_once() {
    let base = Instant::now();
    let mut t = open_turn(base);
    let row = t.interrupted(base + ms(2_000), CutBy::Tap).unwrap();
    assert_eq!((row.ms.interrupt, row.ms.interrupt_stop), (Some(1_700), None));
    assert_eq!(row.cut.as_deref(), Some("tap"));
    assert!(t.flush().is_none());
}

#[test]
fn an_empty_piece_in_between_does_not_shift_the_pairing() {
    let base = Instant::now();
    let mut t = tracker();
    t.piece_closed(base + ms(1_000), 16_000);
    t.piece_closed(base + ms(2_000), 16_000);
    t.turn(Some(1), base + ms(2_400), "ar");
    let row = t.flush().unwrap();
    assert_eq!((row.ms.endpoint, row.ms.transcript), (Some(700), Some(1_100)));
    assert_eq!(row.lang.as_deref(), Some("ar"));
}

#[test]
fn a_turn_without_its_piece_is_forced_with_no_endpoint() {
    let base = Instant::now();
    let mut t = tracker();
    t.turn(None, base + ms(500), "en");
    let row = t.flush().unwrap();
    assert!(row.forced);
    assert_eq!((row.ms.endpoint, row.ms.transcript), (None, Some(0)));
    let mut t = tracker();
    t.piece_closed(base + ms(500), 16_000);
    t.turn(Some(7), base + ms(900), "en");
    assert!(t.flush().unwrap().forced);
}

#[test]
fn a_forced_piece_has_endpoint_zero() {
    let base = Instant::now();
    let mut t = tracker();
    t.piece_closed(base + ms(1_000), 400_000);
    t.turn(Some(0), base + ms(1_500), "en");
    let row = t.flush().unwrap();
    assert!(row.forced);
    assert_eq!((row.ms.endpoint, row.ms.transcript), (Some(0), Some(500)));
}

#[test]
fn a_new_turn_flushes_the_open_one_and_flush_with_nothing_open_is_none() {
    let base = Instant::now();
    let mut t = open_turn(base);
    t.piece_closed(base + ms(6_000), 16_000);
    let prev = t.turn(Some(1), base + ms(6_400), "en").unwrap();
    assert_eq!(prev.ms.endpoint, Some(700));
    assert!(t.flush().is_some());
    assert!(t.flush().is_none());
    assert!(tracker().flush().is_none());
}

#[test]
fn an_acknowledgement_is_not_the_replys_first_audio() {
    let base = Instant::now(); // speech ended at base + 300 ms
    let mut t = open_turn(base);
    t.ack(base + ms(1_500)); // the ack is handed over and plays until +1 500
    t.playing(true, base + ms(1_250)); // the page starts the ack
    t.playing(false, base + ms(1_500));
    t.audio(base + ms(1_800)); // the reply's own first sentence is ready
    t.playing(true, base + ms(1_830));
    t.playing(false, base + ms(2_500));
    let row = t.reply_done(ReplySource::Haiku).expect("row");
    assert_eq!(row.ms.first_audio, Some(1_530), "the first real sentence, not the ack");
}

#[test]
fn a_reply_that_follows_the_ack_without_a_pause_is_heard_when_the_ack_ends() {
    let base = Instant::now();
    let mut t = open_turn(base);
    t.ack(base + ms(1_500));
    t.playing(true, base + ms(1_250));
    t.audio(base + ms(1_400)); // the page is still on the ack: no new playing event will come
    t.playing(false, base + ms(2_500));
    let row = t.reply_done(ReplySource::Haiku).expect("row");
    assert_eq!(row.ms.first_audio, Some(1_200));
}

// ───────────── what kun's server said ─────────────

fn server(total: u32) -> super::super::super::turnlog::KunTiming {
    super::super::super::turnlog::KunTiming { total: Some(total), ..Default::default() }
}

#[test]
fn the_row_keeps_the_first_server_timing_and_the_early_flag() {
    let base = Instant::now();
    let mut t = open_turn(base);
    t.timing(server(900));
    t.timing(server(5));
    t.early();
    let row = t.reply_done(ReplySource::Haiku).unwrap();
    assert_eq!(row.kun, Some(server(900)));
    assert!(row.early);
    assert_eq!(row.v, None, "the writer stamps the version");
}

#[test]
fn a_turn_without_them_has_neither_and_an_empty_timing_is_not_kept() {
    let base = Instant::now();
    let mut t = open_turn(base);
    t.timing(super::super::super::turnlog::KunTiming::default());
    let row = t.reply_done(ReplySource::Haiku).unwrap();
    assert_eq!((row.kun, row.early), (None, false));
    let mut none = tracker();
    none.timing(server(1));
    none.early();
    assert!(none.flush().is_none(), "nothing open, nothing recorded");
}

#[test]
fn the_next_turn_starts_clean() {
    let base = Instant::now();
    let mut t = open_turn(base);
    t.timing(server(900));
    t.early();
    assert!(t.turn(None, base + ms(3_000), "en").is_some());
    let row = t.reply_done(ReplySource::Haiku).unwrap();
    assert_eq!((row.kun, row.early), (None, false));
}

#[test]
fn the_row_carries_the_listeners_lag_and_the_decode_time_and_the_next_turn_starts_clean() {
    let base = Instant::now();
    let mut t = open_turn(base);
    t.listened(2_400, 310, (Some(740), Some(250)), Some(87));
    let row = t.reply_done(ReplySource::Haiku).unwrap();
    assert_eq!((row.lag, row.ms.decode), (Some(2_400), Some(310)));
    assert_eq!((row.ms.early_decode, row.ms.check), (Some(740), Some(250)));
    let mut t = open_turn(base);
    assert!(t.turn(None, base + ms(3_000), "en").is_some());
    let row = t.reply_done(ReplySource::Haiku).unwrap();
    assert_eq!((row.lag, row.ms.decode), (None, None));
    let mut none = tracker();
    none.listened(1, 1, (None, None), None);
    assert!(none.flush().is_none(), "nothing open, nothing recorded");
}
