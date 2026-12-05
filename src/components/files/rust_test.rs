#![allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right; the lint's `assert_eq!(x, [] as [T; 0])` needs Debug + PartialEq on every element type

use std::fs;

use super::*;

/// A throwaway sandbox root with a little tree, and an outside folder next to it.
fn world() -> (tempfile::TempDir, PathBuf, PathBuf) {
    let tmp = tempfile::tempdir().unwrap();
    let base = fs::canonicalize(tmp.path()).unwrap();
    let root = base.join("root");
    let outside = base.join("outside");
    fs::create_dir_all(root.join("b-dir")).unwrap();
    fs::create_dir_all(root.join("A-dir")).unwrap();
    fs::create_dir_all(&outside).unwrap();
    fs::write(root.join("note.md"), "# hi\n").unwrap();
    fs::write(root.join("zed.txt"), "z").unwrap();
    fs::write(outside.join("secret.txt"), "secret").unwrap();
    (tmp, root, outside)
}

fn s(p: &Path) -> String {
    p.display().to_string()
}

#[test]
fn lists_folders_first_then_by_name() {
    let (_t, root, _o) = world();
    let rows = list_in(std::slice::from_ref(&root), &s(&root)).unwrap();
    let names: Vec<_> = rows.iter().map(|r| r.name.as_str()).collect();
    assert_eq!(names, ["A-dir", "b-dir", "note.md", "zed.txt"]);
    assert_eq!(rows[0].kind, EntryKind::Dir);
    assert_eq!(rows[2].kind, EntryKind::File);
    assert_eq!(rows[2].size, 5);
    assert!(rows.iter().all(|r| !r.blocked));
}

#[test]
fn refuses_dotdot_and_outside_paths() {
    let (_t, root, outside) = world();
    let roots = std::slice::from_ref(&root);
    let dotdot = format!("{}/../outside/secret.txt", s(&root));
    assert!(matches!(read_in(roots, &dotdot), Err(FilesError::Outside(_))));
    assert!(matches!(list_in(roots, &s(&outside)), Err(FilesError::Outside(_))));
    assert!(matches!(read_in(roots, &s(&outside.join("secret.txt"))), Err(FilesError::Outside(_))));
    assert!(matches!(read_in(roots, "relative/path"), Err(FilesError::Outside(_))));
}

#[test]
fn a_sibling_with_the_same_prefix_is_outside() {
    let (_t, root, _o) = world();
    let sibling = root.parent().unwrap().join("root-evil");
    fs::create_dir_all(&sibling).unwrap();
    assert!(matches!(list_in(std::slice::from_ref(&root), &s(&sibling)), Err(FilesError::Outside(_))));
}

#[cfg(unix)]
#[test]
fn a_symlink_out_of_the_sandbox_is_blocked() {
    let (_t, root, outside) = world();
    std::os::unix::fs::symlink(&outside, root.join("escape")).unwrap();
    std::os::unix::fs::symlink(outside.join("secret.txt"), root.join("leak.txt")).unwrap();
    let roots = std::slice::from_ref(&root);
    let rows = list_in(roots, &s(&root)).unwrap();
    let escape = rows.iter().find(|r| r.name == "escape").unwrap();
    assert!(escape.blocked);
    assert_eq!(escape.kind, EntryKind::File, "a blocked folder link is not offered as a folder");
    assert!(rows.iter().find(|r| r.name == "leak.txt").unwrap().blocked);
    assert!(matches!(list_in(roots, &s(&root.join("escape"))), Err(FilesError::Outside(_))));
    assert!(matches!(read_in(roots, &s(&root.join("leak.txt"))), Err(FilesError::Outside(_))));
}

#[cfg(unix)]
#[test]
fn a_symlink_inside_the_sandbox_is_fine() {
    let (_t, root, _o) = world();
    std::os::unix::fs::symlink(root.join("note.md"), root.join("link.md")).unwrap();
    let roots = std::slice::from_ref(&root);
    let rows = list_in(roots, &s(&root)).unwrap();
    assert!(!rows.iter().find(|r| r.name == "link.md").unwrap().blocked);
    assert_eq!(read_in(roots, &s(&root.join("link.md"))).unwrap().content, "# hi\n");
}

#[test]
fn reads_text_images_and_binary() {
    let (_t, root, _o) = world();
    let roots = std::slice::from_ref(&root);
    let text = read_in(roots, &s(&root.join("note.md"))).unwrap();
    assert_eq!((text.kind, text.content.as_str(), text.size), (ContentKind::Text, "# hi\n", 5));

    fs::write(root.join("p.png"), [137, 80, 78, 71]).unwrap();
    let img = read_in(roots, &s(&root.join("p.png"))).unwrap();
    assert_eq!((img.kind, img.mime.as_str(), img.content.as_str()), (ContentKind::Image, "image/png", "iVBORw=="));

    fs::write(root.join("blob.bin"), [0u8, 159, 146, 150]).unwrap();
    let bin = read_in(roots, &s(&root.join("blob.bin"))).unwrap();
    assert_eq!((bin.kind, bin.content.as_str(), bin.size), (ContentKind::Binary, "", 4));
}

#[test]
fn a_big_text_file_is_binary_with_its_size() {
    let (_t, root, _o) = world();
    let big = vec![b'a'; usize::try_from(MAX_TEXT).unwrap() + 1];
    fs::write(root.join("big.log"), &big).unwrap();
    let d = read_in(std::slice::from_ref(&root), &s(&root.join("big.log"))).unwrap();
    assert_eq!(d.kind, ContentKind::Binary);
    assert_eq!(d.size, MAX_TEXT + 1);
    assert!(d.content.is_empty());
}

#[test]
fn list_and_read_check_the_kind() {
    let (_t, root, _o) = world();
    let roots = std::slice::from_ref(&root);
    assert!(matches!(list_in(roots, &s(&root.join("note.md"))), Err(FilesError::NotDir(_))));
    assert!(matches!(read_in(roots, &s(&root.join("A-dir"))), Err(FilesError::NotFile(_))));
    assert!(matches!(read_in(roots, &s(&root.join("missing"))), Err(FilesError::NotFound(_))));
}
