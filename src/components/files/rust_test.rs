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

// ----------------------------------------------------------------------------- @ path tags

fn home_tree() -> (tempfile::TempDir, PathBuf) {
    let tmp = tempfile::tempdir().unwrap();
    let home = fs::canonicalize(tmp.path()).unwrap().join("home");
    for d in ["machine/src/components", "machine/node_modules", "machine/target", "machine/.git", "machine/.next", "machine/.hidden", "dir with space", "مجلد", "Mac-notes", "other/mac"] {
        fs::create_dir_all(home.join(d)).unwrap();
    }
    for f in ["machine/README.md", "machine/readme-two.md", "machine/macro.rs", "machine/.env", "dir with space/a b.txt", "مجلد/ملف.md"] {
        fs::write(home.join(f), "x").unwrap();
    }
    (tmp, home)
}

fn shown(rows: &[PathMatch]) -> Vec<&str> {
    rows.iter().map(|r| r.shown.as_str()).collect()
}

#[test]
fn a_home_query_lists_the_folder_part_and_filters_by_the_last() {
    let (_t, home) = home_tree();
    let rows = complete_in(&home, None, "~/");
    assert!(rows.iter().all(|r| r.dir) && rows.iter().all(|r| r.shown.ends_with('/')));
    let names = shown(&rows);
    assert_eq!(names.len(), 5);
    assert!(names.contains(&"~/machine/") && names.contains(&"~/مجلد/") && names.contains(&"~/dir with space/"));
    assert!(rows.iter().all(|r| Path::new(&r.path).is_absolute() && Path::new(&r.path).starts_with(&home)));
    assert_eq!(complete_in(&home, None, "~"), rows, "a bare ~ is ~/");
    // The last part filters: prefix before contains, case-insensitive, folders first.
    let mac = complete_in(&home, None, "~/MAC");
    assert_eq!(shown(&mac), ["~/Mac-notes/", "~/machine/"]);
    let contains = complete_in(&home, None, "~/note");
    assert_eq!(shown(&contains), ["~/Mac-notes/"]);
    let m = complete_in(&home, None, "~/machine/");
    assert_eq!(shown(&m)[0], "~/machine/src/", "folders first");
    assert!(shown(&m).contains(&"~/machine/README.md") && !m.iter().find(|r| r.shown.ends_with("README.md")).unwrap().dir);
    let ordered = complete_in(&home, None, "~/machine/rea");
    assert_eq!(shown(&ordered), ["~/machine/readme-two.md", "~/machine/README.md"]);
    let mixed = complete_in(&home, None, "~/machine/ma");
    assert_eq!(shown(&mixed), ["~/machine/macro.rs"], "no folder here starts with or holds `ma` but the file");
    assert_eq!(shown(&complete_in(&home, None, "~/machine/-two")), ["~/machine/readme-two.md"]);
    // Prefix matches come before contains, even across kinds.
    let both = complete_in(&home, None, "~/other/");
    assert_eq!(shown(&both), ["~/other/mac/"]);
}

#[test]
fn hidden_and_build_folders_appear_only_when_asked_for() {
    let (_t, home) = home_tree();
    let plain = complete_in(&home, None, "~/machine/");
    let names = shown(&plain);
    for hidden in [".git", ".next", ".hidden", ".env", "node_modules", "target"] {
        assert!(!names.iter().any(|n| n.contains(hidden)), "{hidden}");
    }
    assert!(shown(&complete_in(&home, None, "~/machine/.")).contains(&"~/machine/.hidden/"));
    assert!(shown(&complete_in(&home, None, "~/machine/.")).contains(&"~/machine/.env"));
    assert!(shown(&complete_in(&home, None, "~/machine/.gi")).is_empty(), "a prefix of a skipped name is not the name");
    assert_eq!(shown(&complete_in(&home, None, "~/machine/.git")), ["~/machine/.git/"]);
    assert_eq!(shown(&complete_in(&home, None, "~/machine/node_modules")), ["~/machine/node_modules/"]);
    assert_eq!(shown(&complete_in(&home, None, "~/machine/target")), ["~/machine/target/"]);
}

#[test]
fn absolute_relative_and_parent_queries_start_where_they_should() {
    let (_t, home) = home_tree();
    let abs = format!("{}/machine/sr", home.display());
    let rows = complete_in(&home, None, &abs);
    assert_eq!(shown(&rows), [format!("{}/machine/src/", home.display())]);
    assert_eq!(rows[0].path, format!("{}/machine/src", home.display()));
    // Bare and ./ queries start at the base, else at home.
    let base = home.join("machine");
    assert_eq!(shown(&complete_in(&home, Some(&base), "sr")), ["src/"]);
    assert_eq!(shown(&complete_in(&home, Some(&base), "src/comp")), ["src/components/"]);
    assert_eq!(shown(&complete_in(&home, Some(&base), "./src/")), ["./src/components/"]);
    assert_eq!(complete_in(&home, Some(&base), "./src/")[0].path, home.join("machine/src/components").display().to_string(), "the path is tidy");
    assert_eq!(shown(&complete_in(&home, None, "dir w")), ["dir with space/"], "no base: home");
    // `../` goes up from the base.
    let up = complete_in(&home, Some(&base), "../other/");
    assert_eq!(shown(&up), ["../other/mac/"]);
    assert_eq!(up[0].path, home.join("other/mac").display().to_string());
    let top = complete_in(&home, Some(&base), "../");
    assert!(shown(&top).contains(&"../machine/") && top.iter().all(|r| !r.path.contains("..")));
}

#[test]
fn spaces_arabic_names_missing_folders_and_the_cap() {
    let (_t, home) = home_tree();
    let spaced = complete_in(&home, None, "~/dir with space/");
    assert_eq!(shown(&spaced), ["~/dir with space/a b.txt"]);
    assert_eq!(shown(&complete_in(&home, None, "~/dir w")), ["~/dir with space/"]);
    assert_eq!(shown(&complete_in(&home, None, "~/مج")), ["~/مجلد/"]);
    assert_eq!(shown(&complete_in(&home, None, "~/مجلد/")), ["~/مجلد/ملف.md"]);
    assert!(complete_in(&home, None, "~/no-such-folder/x").is_empty(), "a missing folder is an empty list, not an error");
    assert!(complete_in(&home, None, "~/machine/README.md/x").is_empty(), "a file is not a folder");
    assert!(complete_in(&home, None, "~/zzz").is_empty());
    let big = home.join("big");
    fs::create_dir_all(&big).unwrap();
    for i in 0..80 {
        fs::write(big.join(format!("f{i:03}.txt")), "x").unwrap();
    }
    let rows = complete_in(&home, None, "~/big/");
    assert_eq!(rows.len(), 50);
    assert_eq!(rows[0].shown, "~/big/f000.txt");
}

#[cfg(unix)]
#[test]
fn a_link_is_listed_under_its_own_path_and_dir_follows_it() {
    let (_t, home) = home_tree();
    std::os::unix::fs::symlink(home.join("other"), home.join("link-to-dir")).unwrap();
    std::os::unix::fs::symlink(home.join("machine/README.md"), home.join("link-to-file")).unwrap();
    std::os::unix::fs::symlink(home.join("gone"), home.join("link-dangling")).unwrap();
    let rows = complete_in(&home, None, "~/link");
    let by = |s: &str| rows.iter().find(|r| r.shown.trim_end_matches('/') == s).unwrap().clone();
    assert!(by("~/link-to-dir").dir && by("~/link-to-dir").shown.ends_with('/'));
    assert_eq!(by("~/link-to-dir").path, home.join("link-to-dir").display().to_string());
    assert!(!by("~/link-to-file").dir);
    assert!(!by("~/link-dangling").dir);
}

#[test]
fn tags_resolve_in_order_with_nulls_and_at_most_twenty() {
    let (_t, home) = home_tree();
    let base = home.join("machine");
    let tags: Vec<String> = ["~/machine/README.md", "nope/x", "src/", "~/مجلد/", "/definitely/not/here", "./macro.rs", "", "~"].map(str::to_owned).to_vec();
    let got = tags_in(&home, Some(&base), &tags);
    assert_eq!(got.len(), tags.len());
    assert_eq!(got[0], Some(PathMatch { path: home.join("machine/README.md").display().to_string(), shown: "~/machine/README.md".into(), dir: false }));
    assert!(got[1].is_none() && got[4].is_none() && got[6].is_none());
    assert_eq!((got[2].as_ref().unwrap().dir, got[2].as_ref().unwrap().shown.as_str()), (true, "src/"));
    assert_eq!(got[3].as_ref().unwrap().path, home.join("مجلد").display().to_string());
    assert_eq!(got[5].as_ref().unwrap().path, home.join("machine/macro.rs").display().to_string());
    assert_eq!(got[7].as_ref().unwrap().path, home.display().to_string());
    let twenty_one: Vec<String> = (0..21).map(|_| "~/machine/".to_owned()).collect();
    let many = tags_in(&home, None, &twenty_one);
    assert_eq!(many.len(), 21);
    assert!(many[..20].iter().all(Option::is_some) && many[20].is_none(), "the twenty-first is not read");
    assert!(tags_in(&home, None, &["a b".to_owned()])[0].is_none());
}

#[test]
fn a_word_searches_the_whole_repo_and_a_path_walks_it() {
    let t = tempfile::tempdir().unwrap();
    let (home, repo) = (t.path().join("home"), t.path().join("repo"));
    fs::create_dir_all(&home).unwrap();
    for f in ["src/chat/composer.tsx", "src/chat/compose.md", "docs/about.md", "node_modules/composer/x.js", "ملف تجريبي.txt"] {
        let p = repo.join(f);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, "x").unwrap();
    }
    fs::write(repo.join(".gitignore"), "node_modules\n").unwrap();
    assert!(Command::new("git").arg("-C").arg(&repo).args(["init", "-q"]).status().unwrap().success());
    let shown = |q: &str| offer(&home, Some(&repo), q).into_iter().map(|m| m.shown).collect::<Vec<_>>();
    // Deep files are found by name, exact name first, and what git ignores is not there.
    assert_eq!(shown("composer"), ["src/chat/composer.tsx"]);
    assert_eq!(shown("compose"), ["src/chat/compose.md", "src/chat/composer.tsx"]);
    // A folder is found too, and ends with a slash; letters in order are enough.
    assert_eq!(shown("chat")[0], "src/chat/");
    assert!(shown("sccomposer").contains(&"src/chat/composer.tsx".to_owned()));
    assert_eq!(shown("ملف"), ["ملف تجريبي.txt"]);
    // A path walks the folder; a path that lists nothing is searched.
    assert_eq!(shown("src/"), ["src/chat/"]);
    assert_eq!(shown("chat/composer"), ["src/chat/composer.tsx"]);
    // Each one resolves as a tag from the same repo.
    let tag = tags_in(&home, Some(&repo), &["src/chat/composer.tsx".to_owned()]);
    assert!(tag[0].as_ref().is_some_and(|m| !m.dir));
    // Without a repo a word filters the home folder only.
    assert!(offer(&home, None, "composer").is_empty());
}
