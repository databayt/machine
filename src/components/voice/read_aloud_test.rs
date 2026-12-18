use std::collections::{BTreeMap, HashSet};

use super::{super::lexicon::Name, *};

fn lex() -> Lexicon {
    let name = |w: &str, kind| Name { w: w.into(), kind, also: Vec::new() };
    let words = vec![
        name("Marwan", Kind::Person),
        name("سلمى", Kind::Person),
        name("مدارس النيل الأزرق", Kind::Client),
        name("مدرســة الوادي", Kind::Client),
        name("Blue Nile School", Kind::Client),
        name("madares alnil", Kind::Client),
        name("School 12 / A", Kind::Client),
    ];
    Lexicon::build(words, &BTreeMap::new(), &HashSet::new())
}

#[allow(clippy::cast_precision_loss)]
fn tone(secs: usize) -> Vec<f32> {
    (0..48_000 * secs).map(|i| (i as f32 * 0.05).sin() * 0.2).collect()
}

fn dir() -> tempfile::TempDir {
    tempfile::tempdir().unwrap()
}

#[test]
fn the_bank_is_sixty_sentences_the_scorecard_can_read() {
    let ids: HashSet<&str> = bank().map(|(id, _)| id).collect();
    assert_eq!((bank().count(), ids.len()), (60, 60));
    for lang in ["ar-", "en-", "mixed-"] {
        assert_eq!(ids.iter().filter(|i| i.starts_with(lang)).count(), 20, "{lang}");
    }
    for (id, text) in bank() {
        assert!(eval::parse_tags(id).is_ok(), "{id}");
        assert!(!text.chars().any(char::is_numeric), "{id}: a digit can be written two ways");
    }
}

#[test]
fn the_fixer_changes_no_sentence() {
    let lex = lex();
    for l in fill(&lex).0.iter().chain(&fill(&Lexicon::builtin()).0) {
        assert!(!l.text.contains('{'), "{}", l.text);
        assert_eq!(namefix::fix_with(&l.text, &lex), l.text);
    }
}

#[test]
fn a_name_stands_in_its_own_script_and_only_a_readable_one() {
    let (lines, used) = fill(&lex());
    assert_eq!(used.iter().collect::<HashSet<_>>().len(), 4, "{used:?}");
    for bad in ["مدرســة", "madares", "12"] {
        assert!(!lines.iter().any(|l| l.text.contains(bad)), "{bad}");
    }
    assert!(lines.iter().filter(|l| l.id.starts_with("en-")).all(|l| !l.text.chars().any(|c| script_of(c) == Some(Script::Arabic))));
    assert!(lines.iter().filter(|l| !l.id.starts_with("en-")).all(|l| !l.text.contains("Marwan")));
}

#[test]
fn the_names_are_said_about_a_hundred_times() {
    let (lines, used) = fill(&lex());
    let names = eval::parse_names(&eval::DEFAULT_NAMES.iter().map(|n| (*n).to_owned()).chain(used).collect::<Vec<_>>().join("\n"));
    let said: usize = lines.iter().flat_map(|l| eval::name_tallies(&l.text, "", &names)).map(|t| t.total).sum();
    assert!((85..=120).contains(&said), "{said}");
}

#[test]
fn a_saved_clip_is_one_the_scorecard_finds() {
    let (d, lex) = (dir(), lex());
    let set = save(d.path(), &lex, "mixed-names-read-01", &tone(3), 48_000).unwrap();
    assert_eq!(set.lines.iter().filter(|l| l.recorded).count(), 1);
    let found = eval::discover(d.path()).unwrap();
    assert!(found.skipped.is_empty());
    let c = &found.clips[0];
    assert_eq!((c.tags.lang, c.tags.names), (eval::Lang::Mixed, true));
    assert_eq!(c.reference, set.lines.iter().find(|l| l.id == c.name).unwrap().text);
    let (samples, rate) = eval::read_wav(&c.wav).unwrap();
    assert_eq!((samples.len(), rate), (144_000, 48_000));
    assert!(eval::load_names(d.path()).contains(&"blue nile school".to_owned()));
    assert_eq!(clip(d.path(), &lex, "mixed-names-read-01").unwrap().len(), 44 + 288_000);
}

#[test]
fn the_sentences_stay_when_kuns_names_change() {
    let d = dir();
    let before = list(d.path(), &lex()).unwrap();
    let after = list(d.path(), &Lexicon::builtin()).unwrap();
    assert!(before.lines.iter().zip(&after.lines).all(|(a, b)| a.text == b.text));
    std::fs::write(d.path().join("set.json"), "{").unwrap();
    assert!(list(d.path(), &lex()).is_err(), "a damaged set is never replaced");
}

#[test]
fn an_edit_also_corrects_the_reference_of_its_clip() {
    let (d, lex) = (dir(), lex());
    save(d.path(), &lex, "en-read-16", &tone(2), 48_000).unwrap();
    let set = edit(d.path(), &lex, "en-read-16", "  What did\nwe agree yesterday? ").unwrap();
    let said = "What did we agree yesterday?";
    assert_eq!(set.lines.iter().find(|l| l.id == "en-read-16").unwrap().text, said);
    assert_eq!(std::fs::read_to_string(d.path().join("en-read-16.txt")).unwrap(), said);
    assert!(edit(d.path(), &lex, "en-read-16", " ؟ ").is_err());
    edit(d.path(), &lex, "en-read-17", "Not recorded yet.").unwrap();
    assert!(!d.path().join("en-read-17.txt").exists());
}

#[test]
fn a_bad_take_replaces_nothing_and_a_path_is_no_sentence() {
    let (d, lex) = (dir(), lex());
    save(d.path(), &lex, "en-read-16", &tone(2), 48_000).unwrap();
    for bad in [tone(1), vec![0.0; 144_000], tone(31)] {
        assert!(save(d.path(), &lex, "en-read-16", &bad, 48_000).is_err());
    }
    assert_eq!(clip(d.path(), &lex, "en-read-16").unwrap().len(), 44 + 192_000);
    assert!(save(d.path(), &lex, "../en-read-16", &tone(2), 48_000).is_err());
    assert!(clip(d.path(), &lex, "../set").is_err());
}

#[test]
fn only_a_whole_set_locks_and_a_locked_one_never_changes() {
    let (d, lex) = (dir(), lex());
    let set = list(d.path(), &lex).unwrap();
    assert!(lock(d.path(), &lex).is_err());
    for l in &set.lines {
        std::fs::write(d.path().join(format!("{}.wav", l.id)), eval::wav_bytes(&tone(2)[..200], 48_000)).unwrap();
        std::fs::write(d.path().join(format!("{}.txt", l.id)), &l.text).unwrap();
    }
    assert!(lock(d.path(), &lex).unwrap().locked);
    assert!(save(d.path(), &lex, "en-read-16", &tone(2), 48_000).is_err());
    assert!(edit(d.path(), &lex, "en-read-16", "Something else.").is_err());
    assert!(list(d.path(), &lex).unwrap().locked);
}

/// Fills a set in `KUN_READ_DIR` from `<id>.wav` files in `KUN_READ_FROM`, through the same save as the screen, with this
/// computer's own names: `cargo test --lib read_from_folder -- --ignored`. Then `Kun --voice-eval $KUN_READ_DIR`.
#[test]
#[ignore = "needs a folder of recordings"]
fn read_from_folder() {
    let at = |k: &str| std::path::PathBuf::from(std::env::var_os(k).unwrap());
    let (dir, from) = (at("KUN_READ_DIR"), at("KUN_READ_FROM"));
    let lex = super::super::lexicon_load::load_from(&super::super::lexicon_load::machine_dir().unwrap());
    for l in list(&dir, &lex).unwrap().lines {
        if let Ok((samples, rate)) = eval::read_wav(&from.join(format!("{}.wav", l.id))) {
            save(&dir, &lex, &l.id, &samples, rate).unwrap();
        }
    }
}
