use super::{Row, as_heard, lines_of, parse, parse_opts, score_play, tally};
use crate::meeting::summary::Item;

const SCRIPT: &str = "# a comment\n00:01 | Ali | we ship on Sunday | d\n\n01:05 | Sara | I will write the notes | t\n01:09 | Ali | thank you\n";

fn rows() -> Vec<Row> {
    parse(SCRIPT).unwrap()
}

#[test]
fn a_script_is_read_row_by_row() {
    let r = rows();
    assert_eq!(r.iter().map(|x| (x.at_ms, x.who.as_str(), x.mark)).collect::<Vec<_>>(), [(1_000, "Ali", Some('d')), (65_000, "Sara", Some('t')), (69_000, "Ali", None)]);
    assert!(parse("soon | Ali | x").is_err());
    assert!(parse("00:01 | Ali").is_err());
}

#[test]
fn an_item_is_right_missed_or_invented_by_the_row_it_cites() {
    let item = |at: &str| Item { text: "x".into(), who: String::new(), at: at.into() };
    assert_eq!(tally(&rows(), &[item("00:01"), item("01:09")], 'd'), (1, 0, 1));
    assert_eq!(tally(&rows(), &[], 't'), (0, 1, 0));
    // "Agreed" is as good a line to cite as the proposal it accepts, and counts once.
    let r = parse("00:01 | A | we move it | d\n00:04 | B | agreed | =\n00:09 | B | bye").unwrap();
    assert_eq!(tally(&r, &[item("00:04")], 'd'), (1, 0, 0));
    assert_eq!(tally(&r, &[], 'd'), (0, 1, 0));
}

#[test]
fn a_perfect_transcript_scores_so_and_a_row_on_another_track_is_lost() {
    let r = rows();
    let sounds = vec![vec![0.0; 16_000]; 3];
    let mut got: Vec<_> = lines_of(&r).into_iter().map(|l| { let at = l.at_ms + 1_500; (l, at) }).collect();
    assert!(score_play(&r, &sounds, &got).starts_with("0.0% words wrong (0 of 11) · 0 of 3 rows lost · words after a row: p50 500 ms"), "{}", score_play(&r, &sounds, &got));
    got[1].0.track = "Ali".into();
    assert!(score_play(&r, &sounds, &got).contains("1 of 3 rows lost"));
}

#[test]
fn something_must_be_asked_for() {
    let o = |l: &str| parse_opts(&l.split(' ').map(str::to_owned).collect::<Vec<_>>());
    assert!(o("--meeting /x").is_err() && o("--meeting /x --minutes opus").is_err());
    assert_eq!(o("--meeting /x --minutes haiku,sonnet --runs 2").unwrap().minutes.len(), 2);
}

#[test]
fn the_heard_script_keeps_the_marks_and_takes_the_words_that_were_written() {
    let r = rows();
    let mut got: Vec<_> = lines_of(&r).into_iter().map(|l| (l, 0)).collect();
    got[0].0.text = "we sheep on Sunday".into();
    got.remove(2);
    let h = as_heard(&r, &got);
    assert_eq!(h.iter().map(|x| (x.words.as_str(), x.mark)).collect::<Vec<_>>(), [("we sheep on Sunday", Some('d')), ("I will write the notes", Some('t')), ("", None)]);
}
