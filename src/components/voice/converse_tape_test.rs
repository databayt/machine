use super::*;

fn files(dir: &Path) -> Vec<PathBuf> {
    let mut all: Vec<PathBuf> = fs::read_dir(dir).unwrap().map(|f| f.unwrap().path()).collect();
    all.sort();
    all
}

#[test]
fn a_recording_keeps_when_kun_spoke_and_was_cut() {
    let dir = tempfile::tempdir().unwrap();
    let mut tape = Tape::new(dir.path().into(), Look::default());
    tape.push(&[0.1; 1_600], false);
    tape.push(&[0.1; 1_600], true);
    tape.push(&[0.1; 1_600], true);
    tape.cut();
    tape.push(&[0.1; 1_600], false);
    tape.push(&[0.1; 1_600], true);
    drop(tape);
    let got = files(dir.path());
    assert_eq!(got.len(), 2);
    let marks: Marks = serde_json::from_str(&fs::read_to_string(&got[0]).unwrap()).unwrap();
    assert_eq!(marks, Marks { playing: vec![(1_600, 4_800), (6_400, 8_000)], cuts: vec![4_800] });
    let (pcm, rate) = eval::read_wav(&got[1]).unwrap();
    assert_eq!((pcm.len(), rate), (8_000, 16_000));
}

#[test]
fn a_chat_that_turns_private_throws_the_recording_away() {
    let dir = tempfile::tempdir().unwrap();
    let look = Look::new(None, None, Some(DataClass::Own));
    let mut tape = Tape::new(dir.path().into(), look.clone());
    tape.push(&[0.1; 1_600], false);
    look.push_chat(Vec::new(), Some(true));
    look.push_chat(Vec::new(), Some(false));
    drop(tape);
    assert!(files(dir.path()).is_empty(), "once private, it stays thrown away");
}

#[test]
fn it_records_only_when_asked_and_only_own_data() {
    let dir = tempfile::tempdir().unwrap();
    let clips = || Some(dir.path().to_path_buf());
    fs::create_dir(dir.path().join(LIVE)).unwrap();
    assert!(wanted(clips(), Some(DataClass::Own), Some(false)).is_none(), "no RECORD file");
    fs::write(dir.path().join(LIVE).join("RECORD"), "").unwrap();
    assert!(wanted(clips(), Some(DataClass::Own), Some(false)).is_some());
    assert!(wanted(clips(), Some(DataClass::Own), Some(true)).is_none());
    assert!(wanted(clips(), Some(DataClass::Own), None).is_none(), "a page that did not say is private");
    assert!(wanted(clips(), None, Some(false)).is_none(), "a class that cannot be read is private");
}
