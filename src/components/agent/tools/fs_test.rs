//! read, list, write, edit.

use std::time::Duration;

use serde_json::{Value, json};
use tokio::sync::watch;

use super::{
    args::text_of,
    edit::{self, Edit},
    list::List,
    read::{self, Read},
    write::Write,
};
use crate::agent::{
    model::ResultBlock,
    tool::{Tool, ToolCtx},
};

fn ctx(dir: &std::path::Path) -> ToolCtx {
    ToolCtx::new(dir.to_path_buf(), watch::channel(false).1)
}

async fn run(t: &dyn Tool, c: &ToolCtx, input: Value) -> (String, bool) {
    let o = t.run(c, input).await;
    (text_of(&o), o.is_error)
}

/// Rewrites a file with a modification time that is surely different from the one the ledger holds.
fn touch_later(path: &std::path::Path, body: &str) {
    std::fs::write(path, body).unwrap();
    let f = std::fs::OpenOptions::new().write(true).open(path).unwrap();
    f.set_modified(std::time::SystemTime::now() + Duration::from_secs(60)).unwrap();
}

#[tokio::test]
async fn read_numbers_slices_truncates_and_refuses_binary_and_folders() {
    let dir = tempfile::tempdir().unwrap();
    let c = ctx(dir.path());
    std::fs::write(dir.path().join("f.txt"), "a\nb\r\nc\nd\n").unwrap();
    let (all, err) = run(&Read, &c, json!({"file_path": "f.txt"})).await;
    assert!(!err);
    assert_eq!(all, "     1\ta\n     2\tb\n     3\tc\n     4\td\n");
    let (slice, _) = run(&Read, &c, json!({"file_path": "f.txt", "offset": 2, "limit": 2})).await;
    assert!(slice.starts_with("     2\tb\n     3\tc\n") && slice.contains("showing lines 2-3 of 4"), "{slice}");
    let (past, _) = run(&Read, &c, json!({"file_path": "f.txt", "offset": 99})).await;
    assert!(past.contains("past the end"));

    std::fs::write(dir.path().join("long.txt"), "x".repeat(5000)).unwrap();
    let (long, _) = run(&Read, &c, json!({"file_path": "long.txt"})).await;
    assert!(long.contains("line cut at 2000") && long.len() < 2200, "{}", long.len());

    let many: String = (1..=2500).map(|i| i.to_string()).map(|n| ["l", n.as_str(), "\n"].concat()).collect();
    std::fs::write(dir.path().join("many.txt"), many).unwrap();
    let (m, _) = run(&Read, &c, json!({"file_path": "many.txt"})).await;
    assert!(m.contains("  2000\tl2000\n") && !m.contains("l2001\n") && m.contains("showing lines 1-2000 of 2500"));

    std::fs::write(dir.path().join("b.bin"), [1u8, 0, 2, 3]).unwrap();
    let (bin, err) = run(&Read, &c, json!({"file_path": "b.bin"})).await;
    assert!(err && bin.contains("binary"));
    let (d, err) = run(&Read, &c, json!({"file_path": "."})).await;
    assert!(err && d.contains("folder"));
    assert!(run(&Read, &c, json!({"file_path": "nope"})).await.1);
    assert!(run(&Read, &c, json!({})).await.1);
    assert!(Read.read_only());
}

#[tokio::test]
async fn read_returns_an_image_block_for_a_png() {
    let dir = tempfile::tempdir().unwrap();
    let png = [0x89u8, b'P', b'N', b'G', 13, 10, 26, 10];
    std::fs::write(dir.path().join("p.png"), png).unwrap();
    let o = Read.run(&ctx(dir.path()), json!({"file_path": "p.png"})).await;
    assert!(!o.is_error);
    match &o.content[..] {
        [ResultBlock::Image { media_type, data }] => {
            assert_eq!(media_type, "image/png");
            assert_eq!(data, "iVBORw0KGgo=");
        }
        other => panic!("{other:?}"),
    }
}

#[test]
fn numbered_has_no_trailing_note_when_all_fits() {
    assert_eq!(read::numbered("", 1, 10), "(the file is empty)");
    assert_eq!(read::numbered("a", 1, 10), "     1\ta\n");
}

#[tokio::test]
async fn list_marks_folders_and_says_when_empty() {
    let dir = tempfile::tempdir().unwrap();
    let c = ctx(dir.path());
    assert_eq!(run(&List, &c, json!({})).await.0, "(empty folder)");
    std::fs::write(dir.path().join("f.txt"), "").unwrap();
    std::fs::create_dir(dir.path().join("sub")).unwrap();
    assert_eq!(run(&List, &c, json!({})).await.0, "f.txt\nsub/");
    assert!(run(&List, &c, json!({"dir": "missing"})).await.1);
}

#[tokio::test]
async fn write_creates_with_parents_and_leaves_no_temp_file() {
    let dir = tempfile::tempdir().unwrap();
    let c = ctx(dir.path());
    let (msg, err) = run(&Write, &c, json!({"file_path": "a/b/new.txt", "content": "hi"})).await;
    assert!(!err && msg.starts_with("Created a/b/new.txt"), "{msg}");
    assert_eq!(std::fs::read_to_string(dir.path().join("a/b/new.txt")).unwrap(), "hi");
    let names: Vec<_> = std::fs::read_dir(dir.path().join("a/b")).unwrap().map(|e| e.unwrap().file_name()).collect();
    assert_eq!(names.len(), 1);
    assert!(!Write.read_only());
}

#[tokio::test]
async fn write_over_an_existing_file_needs_a_fresh_read() {
    let dir = tempfile::tempdir().unwrap();
    let c = ctx(dir.path());
    let p = dir.path().join("f.txt");
    std::fs::write(&p, "old").unwrap();
    // never read
    let (msg, err) = run(&Write, &c, json!({"file_path": "f.txt", "content": "new"})).await;
    assert!(err && msg.contains("Read it with the read tool first"), "{msg}");
    assert_eq!(std::fs::read_to_string(&p).unwrap(), "old");
    // read, then changed behind the model's back
    run(&Read, &c, json!({"file_path": "f.txt"})).await;
    touch_later(&p, "changed");
    let (msg, err) = run(&Write, &c, json!({"file_path": "f.txt", "content": "new"})).await;
    assert!(err && msg.contains("changed after you read it"), "{msg}");
    assert_eq!(std::fs::read_to_string(&p).unwrap(), "changed");
    // read again: allowed, and a second write right after works too
    run(&Read, &c, json!({"file_path": "f.txt"})).await;
    assert!(!run(&Write, &c, json!({"file_path": "f.txt", "content": "new"})).await.1);
    assert!(!run(&Write, &c, json!({"file_path": "f.txt", "content": "newer"})).await.1);
    assert_eq!(std::fs::read_to_string(&p).unwrap(), "newer");
}

#[tokio::test]
async fn edit_requires_a_read_and_exactly_one_match() {
    let dir = tempfile::tempdir().unwrap();
    let c = ctx(dir.path());
    let p = dir.path().join("f.rs");
    std::fs::write(&p, "let a = 1;\nlet b = 1;\n").unwrap();
    let args = |old: &str, new: &str, all: bool| json!({"file_path": "f.rs", "old_string": old, "new_string": new, "replace_all": all});
    let (msg, err) = run(&Edit, &c, args("a", "z", false)).await;
    assert!(err && msg.contains("have not read"), "{msg}");
    run(&Read, &c, json!({"file_path": "f.rs"})).await;
    let (msg, err) = run(&Edit, &c, args("= 1;", "= 2;", false)).await;
    assert!(err && msg.contains("found 2 times"), "{msg}");
    let (msg, err) = run(&Edit, &c, args("nothing here", "x", false)).await;
    assert!(err && msg.contains("0 matches"), "{msg}");
    let (msg, err) = run(&Edit, &c, args("a", "a", false)).await;
    assert!(err && msg.contains("same"), "{msg}");
    assert!(run(&Edit, &c, args("", "x", false)).await.1);
    assert_eq!(std::fs::read_to_string(&p).unwrap(), "let a = 1;\nlet b = 1;\n");
    let (msg, err) = run(&Edit, &c, args("= 1;", "= 2;", true)).await;
    assert!(!err && msg.contains("2 replacements"), "{msg}");
    assert_eq!(std::fs::read_to_string(&p).unwrap(), "let a = 2;\nlet b = 2;\n");
    // the edit refreshed the ledger, so a second edit needs no new read
    assert!(!run(&Edit, &c, args("let a", "let z", false)).await.1);
    // but a change from outside does
    touch_later(&p, "other\n");
    let (msg, err) = run(&Edit, &c, args("other", "x", false)).await;
    assert!(err && msg.contains("changed after you read it"), "{msg}");
    assert!(run(&Edit, &c, json!({"file_path": "gone.rs", "old_string": "a", "new_string": "b"})).await.1);
}

#[test]
fn edit_keeps_crlf_line_endings() {
    let (out, n) = edit::apply("one\r\ntwo\r\nthree\r\n", "one\ntwo", "uno\ndos", false).unwrap();
    assert_eq!((out.as_str(), n), ("uno\r\ndos\r\nthree\r\n", 1));
    // an LF file stays LF, a single-line match in a CRLF file works as well
    assert_eq!(edit::apply("a\nb\n", "a", "c", false).unwrap().0, "c\nb\n");
    assert_eq!(edit::apply("a\r\nb\r\n", "b", "c", false).unwrap().0, "a\r\nc\r\n");
    assert!(edit::apply("a\nb\n", "q", "c", false).unwrap_err().contains("0 matches"));
}

#[tokio::test]
async fn edit_on_disk_preserves_crlf() {
    let dir = tempfile::tempdir().unwrap();
    let c = ctx(dir.path());
    std::fs::write(dir.path().join("w.txt"), "a\r\nb\r\nc\r\n").unwrap();
    run(&Read, &c, json!({"file_path": "w.txt"})).await;
    let (msg, err) = run(&Edit, &c, json!({"file_path": "w.txt", "old_string": "b\nc", "new_string": "B\nC\nD"})).await;
    assert!(!err, "{msg}");
    assert_eq!(std::fs::read(dir.path().join("w.txt")).unwrap(), b"a\r\nB\r\nC\r\nD\r\n");
}
