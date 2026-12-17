use std::collections::VecDeque;

use super::{LOG_MAX, decide, record};
use crate::dive::types::{Notice, Phase};

fn n(request: u32, phase: Phase, text: &str) -> Notice {
    Notice { request, phase, text: text.into() }
}

#[test]
fn the_switch_wins_over_the_variable_but_not_over_the_build() {
    assert!(decide(true, true, None) && !decide(true, false, None));
    assert!(!decide(true, true, Some(false)) && decide(true, false, Some(true)));
    assert!(!decide(false, false, Some(true)), "a release stays off whatever was saved");
}

#[test]
fn the_log_keeps_one_line_a_request_newest_first() {
    let mut log = VecDeque::new();
    record(&mut log, &n(1, Phase::Thinking, ""));
    record(&mut log, &n(1, Phase::Done, "typed hello"));
    record(&mut log, &n(2, Phase::Failed, "no window"));
    let got: Vec<_> = log.iter().map(|l| (l.request, l.phase, l.text.as_str())).collect();
    assert_eq!(got, [(2, Phase::Failed, "no window"), (1, Phase::Done, "typed hello")]);
    for i in 3..200 {
        record(&mut log, &n(i, Phase::Done, ""));
    }
    assert_eq!(log.len(), LOG_MAX);
}
