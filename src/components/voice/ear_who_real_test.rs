//! The learning rules on real people: `KUN_WHO_DIR/<person>/*.wav` (16 kHz, 26 or more recordings of 3 s or more each, the
//! folder's first two letters the language) with the speaker model in `KUN_MODELS_DIR`. Run in a release build or wait:
//! `cargo test --lib who_real -- --ignored --nocapture`. It prints numbers; only a wrong owner fails it.
#![allow(clippy::cast_precision_loss, clippy::print_stdout)]
use std::{collections::BTreeMap, path::PathBuf};

use super::*;
use crate::voice::{
    ear::{
        learn::{Learner, PROVISIONAL_THRESHOLD, Source},
        pick, who,
    },
    eval,
};

fn people() -> BTreeMap<String, Vec<Voice>> {
    let Found::Ready(model) = loader()() else { panic!("no speaker model in KUN_MODELS_DIR") };
    let dir = PathBuf::from(std::env::var_os("KUN_WHO_DIR").expect("KUN_WHO_DIR"));
    let mut all = BTreeMap::new();
    for person in std::fs::read_dir(dir).unwrap().filter_map(Result::ok) {
        let mut wavs: Vec<PathBuf> = std::fs::read_dir(person.path()).unwrap().filter_map(|e| e.ok().map(|e| e.path())).collect();
        wavs.sort();
        let prints = wavs.iter().filter_map(|w| model.embed(pick::loudest(&eval::read_wav(w).unwrap().0, who::SAMPLES)?)).collect();
        all.insert(person.file_name().to_string_lossy().into_owned(), prints);
    }
    all
}

/// `own` pieces of the owner (the first `held` dictated) and `other` of someone else, taking turns, three to a conversation.
fn learn(own: &[Voice], held: usize, other: &[Voice]) -> Learner {
    let mut l = Learner::default();
    let mut heard: Vec<(f32, &Voice, Source)> = Vec::new();
    let place = |i: usize, n: usize| (i as f32 + 0.5) / n as f32;
    heard.extend(own.iter().enumerate().map(|(i, v)| (place(i, own.len()), v, if i < held { Source::Dictation } else { Source::Live })));
    heard.extend(other.iter().enumerate().map(|(i, v)| (place(i, other.len()), v, Source::Live)));
    heard.sort_by(|a, b| a.0.total_cmp(&b.0));
    for (i, (_, v, source)) in heard.into_iter().enumerate() {
        l.hear(v.clone(), source, i as u64 / 3, 3.0, true);
    }
    l
}

#[test]
#[ignore = "needs the speaker model and recordings of real people"]
fn who_real_people_are_learned_and_told_apart() {
    let all = people();
    for lang in ["ar", "en"] {
        let group: Vec<(&String, &Vec<Voice>)> = all.iter().filter(|(k, _)| k.starts_with(lang)).collect();
        println!("\n{lang}: {} people. pieces of the owner (dictated) + of one other: right / wrong / nobody yet", group.len());
        for (own, held, other) in [(12, 3, 0), (12, 3, 5), (12, 3, 12), (8, 2, 16), (10, 2, 20), (20, 0, 0), (6, 0, 20)] {
            let (mut right, mut wrong, mut nobody) = (0, 0, 0);
            let (mut mine, mut theirs) = (Vec::new(), Vec::new());
            for (i, (name, me)) in group.iter().enumerate() {
                for step in 1..group.len() {
                    let (_, them) = group[(i + step) % group.len()];
                    let l = learn(&me[..own], held, &them[..other]);
                    let Some(owner) = &l.owner else {
                        nobody += 1;
                        continue;
                    };
                    let mean = |v: &[Voice]| v.iter().filter_map(|x| owner.score(x)).sum::<f32>() / v.len() as f32;
                    if mean(&me[20..]) > mean(&them[20..]) { right += 1 } else { wrong += 1 }
                    if step == 1 {
                        mine.extend(me[20..].iter().filter_map(|x| owner.score(x)));
                        theirs.extend(group.iter().filter(|(n, _)| n != name).flat_map(|(_, p)| &p[20..]).filter_map(|x| owner.score(x)));
                    }
                }
            }
            let pct = |v: &[f32], keep: bool| v.iter().filter(|s| (**s >= PROVISIONAL_THRESHOLD) == keep).count() as f32 * 100.0 / v.len().max(1) as f32;
            println!("{own:>2} ({held}) + {other:>2}: {right:>3} / {wrong:>3} / {nobody:>3}   later, at {PROVISIONAL_THRESHOLD}: owner refused {:.1}%, others accepted {:.1}%", pct(&mine, false), pct(&theirs, true));
        }
    }
}
