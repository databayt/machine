#![allow(clippy::cast_precision_loss, clippy::cast_possible_truncation, clippy::float_cmp, clippy::bool_assert_comparison)]
use super::*;

const DIM: usize = 12;

/// A voice of person `p`: its own direction plus a little of everything else, the same each time for the same `i`.
fn voice(p: usize, i: usize) -> Voice {
    let mut v = vec![0.0_f32; DIM];
    v[p] = 1.0;
    let mut x = (i as u32 + 1).wrapping_mul(2_654_435_761) ^ (p as u32 * 97);
    for slot in v.iter_mut().skip(6) {
        x = x.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        *slot += ((x >> 16) as f32 / 65_536.0 - 0.5) * 0.4;
    }
    Voice::from_slice(&v).unwrap()
}

fn cand(p: usize, i: usize, source: Source, conv: u64) -> Candidate {
    Candidate { voice: voice(p, i), source, conv, secs: 3.0 }
}

/// `n` pieces of person `p`, spread over `convs` conversations (numbered from `first`), the first two of them dictation when asked.
fn pieces(p: usize, n: usize, convs: u64, first: u64, dictated: bool) -> Vec<Candidate> {
    (0..n).map(|i| cand(p, i, if dictated && i < 2 { Source::Dictation } else { Source::Live }, first + i as u64 % convs)).collect()
}

#[test]
fn one_voice_that_dictated_twice_in_two_conversations_is_the_owner() {
    let c = pieces(0, 8, 2, 1, true);
    assert_eq!(find_owner(&c).unwrap().pieces(), 8);
}

#[test]
fn the_owner_needs_eight_pieces_two_conversations_and_two_dictation_pieces() {
    assert!(find_owner(&pieces(0, 7, 2, 1, true)).is_none(), "seven is too few");
    assert!(find_owner(&pieces(0, 12, 1, 1, true)).is_none(), "one conversation is not enough");
    let mut once = pieces(0, 12, 3, 1, true);
    once[1].source = Source::Live;
    assert!(find_owner(&once).is_none(), "one dictation piece could be a guest's");
}

#[test]
fn with_no_dictation_nobody_is_the_owner_however_much_they_talk() {
    assert!(find_owner(&pieces(0, 60, 10, 1, false)).is_none());
}

#[test]
fn the_voice_that_dictated_is_the_owner_when_another_talks_as_much_or_more() {
    for other in [4, 8, 30] {
        let owner = find_owner(&[pieces(0, 8, 2, 1, true), pieces(1, other, 5, 1, false)].concat()).unwrap();
        assert!(owner.anchor().unwrap().like(&voice(0, 0)) > 0.9, "{other} pieces of someone else");
    }
}

#[test]
fn two_voices_that_dictated_alike_are_nobody_until_one_clearly_leads() {
    assert!(find_owner(&[pieces(0, 12, 2, 1, true), pieces(1, 12, 3, 1, true)].concat()).is_none());
    let mut more = pieces(0, 12, 2, 1, true);
    more[2].source = Source::Dictation;
    more[3].source = Source::Dictation;
    let owner = find_owner(&[more, pieces(1, 12, 3, 1, true)].concat()).unwrap();
    assert!(owner.anchor().unwrap().like(&voice(0, 0)) > 0.9);
}

#[test]
fn groups_join_while_their_average_cosine_is_at_least_point_four() {
    let at = |c: f32| {
        let v = vec![Voice::from_slice(&[1.0, 0.0]).unwrap(), Voice::from_slice(&[c, (1.0 - c * c).sqrt()]).unwrap()];
        let cands: Vec<Candidate> = v.into_iter().map(|voice| Candidate { voice, source: Source::Live, conv: 1, secs: 3.0 }).collect();
        groups(&cands).len()
    };
    assert_eq!(at(0.45), 1, "distance 0.55 joins");
    assert_eq!(at(0.35), 2, "distance 0.65 does not");
}

#[test]
fn average_link_does_not_chain_through_a_middle_voice() {
    // a-b alike, b-c alike, a-c not: the average over the groups decides, not the nearest pair.
    let v = |deg: f32| Voice::from_slice(&[deg.to_radians().cos(), deg.to_radians().sin()]).unwrap();
    let c: Vec<Candidate> = [0.0, 50.0, 100.0].into_iter().map(|d| Candidate { voice: v(d), source: Source::Live, conv: 1, secs: 3.0 }).collect();
    assert_eq!(groups(&c).len(), 2);
}

#[test]
fn candidates_are_capped_and_the_oldest_live_piece_goes_first() {
    let mut c: Vec<Candidate> = (0..70).map(|i| cand(i % 3, i, if i % 10 == 0 { Source::Dictation } else { Source::Live }, i as u64)).collect();
    let dictated = c.iter().filter(|x| x.source == Source::Dictation).count();
    trim(&mut c);
    assert_eq!(c.len(), MAX_CANDIDATES);
    assert_eq!(c.iter().filter(|x| x.source == Source::Dictation).count(), dictated, "dictation stays");
    assert_eq!(c.iter().find(|x| x.source == Source::Live).unwrap().conv, 7, "pieces 1..=6 (live, oldest) went");
    let mut all_dictation: Vec<Candidate> = (0..66).map(|i| cand(0, i, Source::Dictation, i as u64)).collect();
    trim(&mut all_dictation);
    assert_eq!((all_dictation.len(), all_dictation[0].conv), (64, 2), "with no live piece the oldest goes");
}

#[test]
fn once_there_is_an_owner_the_other_candidates_are_gone() {
    let mut l = Learner::default();
    for c in pieces(1, 3, 2, 1, false) {
        l.hear(c.voice, c.source, c.conv, 3.0, true);
    }
    let own = pieces(0, 12, 3, 5, true);
    let mut founded = 0;
    for c in own {
        founded += usize::from(l.hear(c.voice, c.source, c.conv, 3.0, true).founded);
    }
    assert_eq!(founded, 1);
    assert!(l.candidates.is_empty(), "the other person's prints were not kept");
    let owner = l.owner.as_ref().unwrap();
    assert!(owner.pieces() <= FOUNDING + RECENT);
    assert!(owner.score(&voice(1, 0)).unwrap() < 0.2, "the other person is not the owner");
}

#[test]
fn a_piece_is_scored_before_it_teaches() {
    let mut l = Learner::default();
    for c in pieces(0, 8, 2, 1, true) {
        l.hear(c.voice, c.source, c.conv, 3.0, true);
    }
    let v = voice(0, 99);
    let before = l.owner.as_ref().unwrap().score(&v).unwrap();
    let heard = l.hear(v.clone(), Source::Live, 9, 3.0, true);
    assert!((heard.score.unwrap() - before).abs() < 1e-6);
    let not_learning = l.hear(voice(1, 0), Source::Live, 9, 3.0, false);
    assert!(not_learning.score.is_some() && !not_learning.changed, "a piece over Kun is scored and teaches nothing");
}

#[test]
fn a_slow_drift_cannot_carry_the_owner_away() {
    let mut l = Learner::default();
    for c in pieces(0, 8, 2, 1, true) {
        l.hear(c.voice, c.source, c.conv, 3.0, true);
    }
    let anchor = l.owner.as_ref().unwrap().anchor().unwrap();
    let mut taken = 0;
    for k in 1..=60 {
        let t = (k as f32 * 3.0).to_radians();
        let mut v = vec![0.0_f32; DIM];
        (v[0], v[1]) = (t.cos(), t.sin());
        taken += usize::from(l.hear(Voice::from_slice(&v).unwrap(), Source::Live, 50, 3.0, true).changed);
    }
    let owner = l.owner.as_ref().unwrap();
    assert!(taken < 60, "the pieces past about 49 degrees were refused");
    assert_eq!(owner.anchor().unwrap(), anchor, "the founding prints never move");
    assert!(owner.mean().unwrap().like(&anchor) > 0.85, "the mean stayed near where it began");
    assert!(owner.pieces() <= FOUNDING + RECENT);
}

#[test]
fn more_than_eight_in_the_group_keeps_the_eight_nearest_the_middle() {
    let c = pieces(0, 20, 4, 1, true);
    let owner = find_owner(&c).unwrap();
    assert_eq!(owner.founding.len(), FOUNDING);
    assert!(owner.pieces() > FOUNDING, "the rest that are very alike stay as later prints");
    assert!(owner.sane());
}

#[test]
fn a_voice_must_be_a_real_unit_vector() {
    assert!(Voice::from_slice(&[]).is_none());
    assert!(Voice::from_slice(&[0.0, 0.0]).is_none());
    assert!(Voice::from_slice(&[1.0, f32::NAN]).is_none());
    assert!(serde_json::from_str::<Voice>("[0,0]").is_err());
    let v: Voice = serde_json::from_str("[3,4]").unwrap();
    assert!((v.like(&v) - 1.0).abs() < 1e-6);
    assert_eq!(Voice::from_slice(&[1.0]).unwrap().like(&Voice::from_slice(&[1.0, 0.0]).unwrap()), 0.0, "lengths differ");
}

#[test]
fn progress_counts_the_voice_that_dictated_and_the_dictation_still_missing() {
    let mut l = Learner::default();
    assert_eq!(l.progress(), (0, 2));
    for c in [pieces(1, 5, 2, 1, false), pieces(0, 1, 2, 1, true)].concat() {
        l.hear(c.voice, c.source, c.conv, 3.0, true);
    }
    assert_eq!(l.progress(), (1, 1), "not the five pieces of someone who never dictated");
}
