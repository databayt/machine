#![allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right

use super::*;
use crate::intent::engine::triggers_of;

#[test]
fn spans_merge_when_they_touch() {
    assert_eq!(merge_spans(vec![[5, 8], [0, 3], [3, 4], [7, 9]]), vec![[0, 4], [5, 9]]);
}

#[test]
fn triggers_follow_the_last_line() {
    assert_eq!(triggers_of("Edit video. Triggers on: make a reel, add captions، قص"), ["make a reel", "add captions", "قص"]);
    assert!(triggers_of("no list here").is_empty());
    assert!(triggers_of("Triggers on: a\nb").is_empty());
}
