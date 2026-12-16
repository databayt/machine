use std::time::Duration;

use super::{Input, Signal, Takeover};

const ESC: Input = Input::Esc { repeat: false };
const LETTER: Input = Input::Key { modifier: false };

const fn ms(n: u64) -> Duration {
    Duration::from_millis(n)
}

/// The signals of a list of events, each at its time, with the talk key's timer running between them.
fn run(events: &[(u64, Input)]) -> Vec<Signal> {
    let mut t = Takeover::default();
    let mut out = Vec::new();
    for (at, input) in events {
        if let Some(due) = t.due().filter(|d| *d <= ms(*at)) {
            out.extend(t.tick(due));
        }
        out.extend(t.see(*input, ms(*at)));
    }
    out
}

#[test]
fn esc_twice_stops_and_a_held_esc_does_not() {
    assert_eq!(run(&[(0, ESC), (900, ESC)]), [Signal::Took, Signal::Stop]);
    assert_eq!(run(&[(0, ESC), (1100, ESC), (1900, ESC)]), [Signal::Took, Signal::Took, Signal::Stop]);
    assert_eq!(run(&[(0, ESC), (30, Input::Esc { repeat: true }), (60, Input::Esc { repeat: true })]), [Signal::Took]);
    assert_eq!(run(&[(0, ESC), (200, LETTER), (400, ESC)]), [Signal::Took; 3], "not twice in a row");
}

#[test]
fn keys_clicks_and_scrolls_take_over_and_a_bare_modifier_does_not() {
    assert_eq!(run(&[(0, LETTER), (10, Input::Click), (20, Input::Scroll)]), [Signal::Took; 3]);
    assert_eq!(run(&[(0, Input::Key { modifier: true })]), []);
}

#[test]
fn a_nudge_is_not_a_move() {
    assert_eq!(run(&[(0, Input::Move(40.0)), (10, Input::Move(40.0))]), [], "two moves");
    assert_eq!(run(&[(0, Input::Move(2.0)), (10, Input::Move(2.0)), (20, Input::Move(2.0))]), [], "three points");
    assert_eq!(run(&[(0, Input::Move(20.0)), (200, Input::Move(20.0)), (500, Input::Move(20.0))]), [], "too slow");
    assert_eq!(run(&[(0, Input::Move(10.0)), (10, Input::Move(10.0)), (20, Input::Move(10.0))]), [Signal::Moved]);
}

#[test]
fn the_talk_key_held_alone_is_a_request() {
    let (down, up) = (Input::Talk { down: true }, Input::Talk { down: false });
    assert_eq!(run(&[(0, down), (900, up)]), [Signal::TalkStart, Signal::TalkEnd]);
    assert_eq!(run(&[(0, down), (200, up), (900, LETTER)]), [Signal::Took], "a tap is nothing");
    // ⌥ and a letter types a character, whatever comes after.
    assert_eq!(run(&[(0, down), (100, LETTER), (900, up)]), [Signal::Took]);
    assert_eq!(run(&[(0, down), (400, LETTER), (500, LETTER), (900, up)]), [Signal::TalkStart, Signal::TalkCancel, Signal::Took]);
    assert_eq!(run(&[(0, down), (100, Input::Click), (900, up)]), [Signal::Took], "⌥ click");
    assert_eq!(run(&[(0, down), (400, Input::Scroll), (900, up)]), [Signal::TalkStart, Signal::TalkEnd]);
    assert_eq!(run(&[(0, down), (400, ESC), (500, ESC), (900, up)]), [Signal::TalkStart, Signal::TalkCancel, Signal::Stop]);
}

#[test]
fn a_lost_listener_is_said_and_forgets_everything() {
    assert_eq!(run(&[(0, ESC), (100, Input::Lost), (200, ESC)]), [Signal::Took, Signal::Lost, Signal::Took]);
}
