use super::*;

fn sound(pcm: &[f32], piece: u32) -> Sound<'_> {
    Sound { pcm, room: 0.002, after_ms: 900, piece }
}

fn rows(dir: &Path) -> Vec<CutRow> {
    let text = std::fs::read_to_string(dir.join(CUTS_FILE)).unwrap_or_default();
    text.lines().map(|l| serde_json::from_str(l).unwrap()).collect()
}

#[test]
fn a_cut_waits_for_the_words_of_its_own_piece() {
    let dir = tempfile::tempdir().unwrap();
    let mut cuts = Cuts::new(Some(dir.path().into()));
    cuts.cut(&sound(&vec![0.1; 8_000], 3));
    cuts.words(2, "an earlier piece", "");
    assert!(rows(dir.path()).is_empty(), "the earlier piece says nothing about the cut");
    cuts.words(3, "Stop, the school", "the school is open");
    let row = &rows(dir.path())[0];
    assert_eq!((row.sound_ms, row.level, row.room, row.after_ms), (500, 1_000, 20, 900));
    assert_eq!((row.words, row.echo), (true, 66));
}

#[test]
fn a_noise_is_a_cut_with_no_words() {
    let dir = tempfile::tempdir().unwrap();
    let mut cuts = Cuts::new(Some(dir.path().into()));
    cuts.cut(&sound(&vec![0.1; 8_000], 1));
    cuts.words(2, "the next thing said", "");
    cuts.cut(&sound(&vec![0.1; 8_000], 5));
    drop(cuts);
    let got: Vec<bool> = rows(dir.path()).iter().map(|r| r.words).collect();
    assert_eq!(got, [false, false], "a later piece, or the end, closes it");
}

#[test]
fn the_file_never_holds_what_was_said() {
    let dir = tempfile::tempdir().unwrap();
    let mut cuts = Cuts::new(Some(dir.path().into()));
    cuts.cut(&sound(&[0.1; 800], 0));
    cuts.words(0, "salary of the teacher", "salary");
    let text = std::fs::read_to_string(dir.path().join(CUTS_FILE)).unwrap();
    assert!(!text.contains("salary") && !text.contains("teacher"));
}

#[test]
fn echo_counts_words_in_both_scripts() {
    assert_eq!(echo("The School, is open!", "the school is open today"), 100);
    assert_eq!(echo("المدرسة مفتوحة", "نعم، المدرسة مغلقة."), 50);
    assert_eq!(echo("", "anything"), 0);
}
