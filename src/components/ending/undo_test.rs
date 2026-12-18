use super::*;

fn hunk(start: usize, lines: &[&str]) -> Hunk {
    Hunk { start, lines: lines.iter().map(|l| (*l).to_owned()).collect() }
}

fn edits(list: Vec<(&Path, Did)>) -> Edits {
    let mut e = Edits::default();
    for (p, did) in list {
        e.push(&Edit { path: p.display().to_string(), did });
    }
    e
}

#[test]
fn hunks_come_out_exactly_and_a_line_that_moved_refuses() {
    let h = [hunk(1, &[" a", "-b", "+B", "+B2", " c"]), hunk(6, &[" e", "+f"])];
    assert_eq!(reverse("a\nB\nB2\nc\nd\ne\nf\n", &h).as_deref(), Some("a\nb\nc\nd\ne\n"));
    assert_eq!(reverse("a\nsomebody else\nB2\nc\nd\ne\nf\n", &h), None);
    assert_eq!(reverse("x\n", &[hunk(9, &["+y"])]), None, "past the end");
    // The end of the file: the newline goes back too.
    assert_eq!(reverse("one\ntwo\n", &[hunk(1, &["-one", "\\ No newline at end of file", "+one", "+two"])]).as_deref(), Some("one"));
    assert_eq!(reverse("two", &[hunk(1, &["-one", "+two", "\\ No newline at end of file"])]).as_deref(), Some("one\n"));
    // Everything deleted.
    assert_eq!(reverse("", &[hunk(0, &["-one"])]).as_deref(), Some("one\n"));
}

#[test]
fn a_run_is_undone_whole_and_keeps_what_somebody_else_wrote_elsewhere_in_the_file() {
    let dir = tempfile::tempdir().unwrap();
    let (a, b) = (dir.path().join("a.txt"), dir.path().join("b.txt"));
    // Windows line ends; somebody else added the last line after the run.
    std::fs::write(&a, "one\r\nTWO\r\nthree!\r\nsomebody else\r\n").unwrap();
    std::fs::write(&b, "new\n").unwrap();
    let e = edits(vec![
        (&a, Did::Changed(vec![hunk(2, &["-two", "+TWO"])])),
        (&b, Did::Made("new\n".into())),
        (&a, Did::Changed(vec![hunk(3, &["-three", "+three!"])])),
    ]);
    let paths = [a.display().to_string(), b.display().to_string()];
    let c = e.change(&paths[0]);
    assert_eq!((c.name.as_str(), c.added, c.removed, c.made), ("a.txt", 2, 2, false));
    assert!(e.change(&paths[1]).made && e.can_undo(&paths));
    assert!(e.diff(&paths[0]).contains("-two\n+TWO"));
    e.undo(&paths).unwrap();
    assert_eq!(std::fs::read_to_string(&a).unwrap(), "one\r\ntwo\r\nthree\r\nsomebody else\r\n");
    assert!(!b.exists(), "a file the run made is gone");
}

#[test]
fn one_file_that_changed_since_leaves_every_file_alone() {
    let dir = tempfile::tempdir().unwrap();
    let (a, b) = (dir.path().join("a.txt"), dir.path().join("b.txt"));
    std::fs::write(&a, "TWO\n").unwrap();
    std::fs::write(&b, "new, and edited by hand\n").unwrap();
    let e = edits(vec![(&a, Did::Changed(vec![hunk(1, &["-two", "+TWO"])])), (&b, Did::Made("new\n".into()))]);
    let err = e.undo(&[a.display().to_string(), b.display().to_string()]).unwrap_err();
    assert!(matches!(&err, EndingError::Changed(f) if f == "b.txt"), "{err}");
    assert_eq!(std::fs::read_to_string(&a).unwrap(), "TWO\n");
    assert!(b.exists());
}

#[test]
fn an_edit_that_does_not_say_what_it_did_cannot_be_undone() {
    let p = Path::new("/w/a.ipynb");
    let e = edits(vec![(p, Did::Unknown)]);
    assert!(!e.can_undo(&["/w/a.ipynb".to_owned()]) && !e.can_undo(&[]));
    assert!(!Edits::default().can_undo(&["/w/a.txt".to_owned()]), "a file named without its lines");
    let big = edits(vec![(p, Did::Made("x".repeat(KEEP_BYTES + 1)))]);
    assert!(!big.can_undo(&["/w/a.ipynb".to_owned()]));
}
