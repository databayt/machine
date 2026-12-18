use super::*;
use crate::voice::{lexicon_cache::{WordsFile, RawWord, FILE as WORDS, write_private}, lexicon_load::load_from};

fn setup() -> (tempfile::TempDir, std::path::PathBuf) {
    let root = tempfile::tempdir().unwrap();
    let machine = root.path().join("machine");
    std::fs::create_dir_all(&machine).unwrap();
    let words = WordsFile { words: vec![RawWord { w: "Tarvelin".into(), kind: "person".into(), also: vec![] }], ..WordsFile::default() };
    write_private(&machine.join(WORDS), &serde_json::to_vec(&words).unwrap()).unwrap();
    std::fs::write(root.path().join("gate-vocab.json"), r#"{"dictionary":{"zorv":"Tarvelin","wdith":"with"},"hotwords":[]}"#).unwrap();
    (root, machine)
}

#[test]
fn a_removed_pair_survives_the_learn_step_rewriting_the_file() {
    let (root, machine) = setup();
    assert_eq!(learned(&load_from(&machine)), [LearnedPair { heard: "zorv".into(), written: "Tarvelin".into() }]);
    remove(&machine, "zorv", "Tarvelin").unwrap();
    assert!(learned(&load_from(&machine)).is_empty());
    // The nightly step writes the file again, with the same pair in it.
    std::fs::write(root.path().join("gate-vocab.json"), r#"{"dictionary":{"zorv":"Tarvelin","wdith":"with"},"hotwords":["a"]}"#).unwrap();
    assert!(learned(&load_from(&machine)).is_empty());
    // Removing twice keeps one record; a different written side is a different pair.
    remove(&machine, "zorv", "Tarvelin").unwrap();
    assert_eq!(read_removed(&machine).len(), 1);
}

#[test]
fn bad_input_is_refused_and_a_damaged_file_removes_nothing() {
    let (_root, machine) = setup();
    assert!(remove(&machine, "", "x").is_err());
    assert!(remove(&machine, "x", &"y".repeat(61)).is_err());
    std::fs::write(machine.join(FILE), "{{").unwrap();
    assert!(read_removed(&machine).is_empty());
    assert_eq!(learned(&load_from(&machine)).len(), 1);
}
