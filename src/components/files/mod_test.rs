#![allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right; the lint's `assert_eq!(x, [] as [T; 0])` needs Debug + PartialEq on every element type

use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
};

use super::{
    archive::{Archive, archive_remote, archive_rest, detect_archive, has_archive_remote},
    cloud::{Tag, cloud_complete, cloud_tag, split_source, synced_rest},
    complete::{complete_in, lexical, name_rank, offer, offer_with, tags_in, tags_with},
    config::MAX_TEXT,
    queries::{list_in, read_in},
    synced::{sources_in, synced_in},
    *,
};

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

/// The path as the app sends it: one kind of separator, no `\\?\` prefix.
fn tidy(p: &Path) -> String {
    lexical(&plain(p)).display().to_string()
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
    let home = plain(&fs::canonicalize(tmp.path()).unwrap()).join("home");
    for d in ["machine/src/components", "machine/node_modules", "machine/target", "machine/.git", "machine/.next", "machine/.hidden", "dir with space", "مجلد", "Mac-notes", "other/mac"] {
        fs::create_dir_all(home.join(d)).unwrap();
    }
    for f in ["machine/README.md", "machine/readme-two.md", "machine/macro.rs", "machine/.env", "dir with space/a b.txt", "مجلد/ملف.md"] {
        fs::write(home.join(f), "x").unwrap();
    }
    (tmp, home)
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
    assert_eq!(rows[0].path, tidy(&home.join("machine/src")));
    // Bare and ./ queries start at the base, else at home.
    let base = home.join("machine");
    assert_eq!(shown(&complete_in(&home, Some(&base), "sr")), ["src/"]);
    assert_eq!(shown(&complete_in(&home, Some(&base), "src/comp")), ["src/components/"]);
    assert_eq!(shown(&complete_in(&home, Some(&base), "./src/")), ["./src/components/"]);
    assert_eq!(complete_in(&home, Some(&base), "./src/")[0].path, tidy(&home.join("machine/src/components")), "the path is tidy");
    assert_eq!(shown(&complete_in(&home, None, "dir w")), ["dir with space/"], "no base: home");
    // `../` goes up from the base.
    let up = complete_in(&home, Some(&base), "../other/");
    assert_eq!(shown(&up), ["../other/mac/"]);
    assert_eq!(up[0].path, tidy(&home.join("other/mac")));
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
    assert_eq!(by("~/link-to-dir").path, tidy(&home.join("link-to-dir")));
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
    assert_eq!(got[0], Some(PathMatch { path: tidy(&home.join("machine/README.md")), shown: "~/machine/README.md".into(), dir: false }));
    assert!(got[1].is_none() && got[4].is_none() && got[6].is_none());
    assert_eq!((got[2].as_ref().unwrap().dir, got[2].as_ref().unwrap().shown.as_str()), (true, "src/"));
    assert_eq!(got[3].as_ref().unwrap().path, tidy(&home.join("مجلد")));
    assert_eq!(got[5].as_ref().unwrap().path, tidy(&home.join("machine/macro.rs")));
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

// ----------------------------------------------------------------------------- @ sources

/// A home with `Library/CloudStorage/<name>/My Drive/...` folders.
fn cloud_home(services: &[&str]) -> (tempfile::TempDir, PathBuf) {
    let tmp = tempfile::tempdir().unwrap();
    let home = plain(&fs::canonicalize(tmp.path()).unwrap()).join("home");
    for svc in services {
        let drive = home.join("Library/CloudStorage").join(svc).join("My Drive");
        fs::create_dir_all(drive.join("Contracts")).unwrap();
        fs::create_dir_all(drive.join("عقود العملاء")).unwrap();
        fs::create_dir_all(drive.join("with space")).unwrap();
        fs::write(drive.join("Contracts/deal one.pdf"), "x").unwrap();
        fs::write(drive.join("notes.md"), "x").unwrap();
        fs::write(drive.join(".hidden"), "x").unwrap();
    }
    (tmp, home)
}

fn no_archive() -> Option<Archive> {
    None
}

fn shown(rows: &[PathMatch]) -> Vec<&str> {
    rows.iter().map(|r| r.shown.as_str()).collect()
}

#[test]
fn sources_are_only_what_exists_and_never_show_an_account() {
    let tmp = tempfile::tempdir().unwrap();
    let bare = fs::canonicalize(tmp.path()).unwrap();
    let ids: Vec<_> = sources_in(&bare).into_iter().map(|s| s.id).collect();
    assert_eq!(ids, ["home", "disk"]);

    let (_t, home) = cloud_home(&["GoogleDrive-owner@gmail.com", "GoogleDrive-second@example.org", "OneDrive-Personal", "Dropbox"]);
    fs::create_dir_all(home.join("Library/Mobile Documents/com~apple~CloudDocs")).unwrap();
    let all = sources_in(&home);
    let ids: Vec<_> = all.iter().map(|s| s.id.as_str()).collect();
    assert_eq!(ids, ["home", "disk", "dropbox", "drive", "drive-2", "onedrive", "icloud"]);
    assert_eq!(all[3].name, "Google Drive");
    assert_eq!(all[3].kind, SourceKind::Cloud);
    assert_eq!(all[0].kind, SourceKind::Disk);
    let json = serde_json::to_string(&all).unwrap();
    for leak in ["@", "gmail", "owner", "second", "example", "Personal"] {
        assert!(!json.contains(leak), "{leak} leaked into {json}");
    }
    assert!(json.contains(r#""kind":"cloud""#) && json.contains(r#""kind":"disk""#));
}

#[test]
fn a_folder_of_the_clients_in_home_and_a_symlink_to_it_are_one_source() {
    let (_t, home) = cloud_home(&["Dropbox"]);
    fs::create_dir_all(home.join("OneDrive")).unwrap();
    let ids: Vec<_> = synced_in(&home).into_iter().map(|s| s.id).collect();
    assert_eq!(ids, ["dropbox", "onedrive"]);
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(home.join("Library/CloudStorage/Dropbox"), home.join("Dropbox")).unwrap();
        assert_eq!(synced_in(&home).len(), 2, "the link points at the same folder");
    }
}

#[test]
fn a_synced_folder_lists_by_word_with_spaces_and_arabic_names() {
    let (_t, home) = cloud_home(&["GoogleDrive-owner@gmail.com"]);
    let root = fs::canonicalize(home.join("Library/CloudStorage/GoogleDrive-owner@gmail.com")).unwrap();
    let rows = offer_with(&home, None, "drive:My Drive/con", &no_archive);
    assert_eq!(shown(&rows), ["drive:My Drive/Contracts/"]);
    assert_eq!(rows[0].path, tidy(&root.join("My Drive/Contracts")));
    assert!(rows[0].dir);

    let rows = offer_with(&home, None, "drive:My Drive/", &no_archive);
    assert_eq!(shown(&rows), ["drive:My Drive/Contracts/", "drive:My Drive/with space/", "drive:My Drive/عقود العملاء/", "drive:My Drive/notes.md"]);
    assert!(!shown(&rows).iter().any(|r| r.contains(".hidden")));

    let rows = offer_with(&home, None, "drive:My Drive/عق", &no_archive);
    assert_eq!(shown(&rows), ["drive:My Drive/عقود العملاء/"]);
    let rows = offer_with(&home, None, "drive:My Drive/with sp", &no_archive);
    assert_eq!(shown(&rows), ["drive:My Drive/with space/"]);
    let rows = offer_with(&home, None, "drive:My Drive/Contracts/deal", &no_archive);
    assert_eq!(shown(&rows), ["drive:My Drive/Contracts/deal one.pdf"]);
    assert!(!rows[0].dir);

    // A word is the one folder only: no recursion into My Drive.
    assert!(offer_with(&home, None, "drive:deal", &no_archive).is_empty());
    assert_eq!(shown(&offer_with(&home, None, "drive:My", &no_archive)), ["drive:My Drive/"]);
}

#[test]
fn synced_tags_resolve_to_the_real_path_and_keep_their_form() {
    let (_t, home) = cloud_home(&["GoogleDrive-owner@gmail.com"]);
    let root = fs::canonicalize(home.join("Library/CloudStorage/GoogleDrive-owner@gmail.com")).unwrap();
    let tags: Vec<String> = ["drive:My Drive/Contracts/", "drive:My Drive/عقود العملاء", "drive:My Drive/with space/", "drive:My Drive/notes.md", "drive:My Drive/missing", "drive:", "drive:/My Drive/"]
        .map(str::to_owned)
        .to_vec();
    let got = tags_with(&home, None, &tags, &no_archive);
    assert_eq!(got[0], Some(PathMatch { path: tidy(&root.join("My Drive/Contracts")), shown: "drive:My Drive/Contracts/".into(), dir: true }));
    assert_eq!(got[1].as_ref().map(|m| m.path.clone()), Some(tidy(&root.join("My Drive/عقود العملاء"))));
    assert!(got[2].as_ref().is_some_and(|m| m.dir));
    assert!(got[3].as_ref().is_some_and(|m| !m.dir));
    assert!(got[4].is_none());
    assert_eq!(got[5].as_ref().map(|m| (m.path.clone(), m.dir)), Some((tidy(&root), true)));
    assert!(got[6].is_some(), "a leading slash is dropped, not an escape");
}

#[test]
fn a_synced_folder_is_never_left_through_dotdot() {
    let (t, home) = cloud_home(&["GoogleDrive-owner@gmail.com"]);
    fs::write(t.path().join("secret.txt"), "s").unwrap();
    for q in ["drive:..", "drive:../", "drive:../x", "drive:My Drive/../../", "drive:My Drive/Contracts/../../../", "drive:My Drive/..", "drive:./../"] {
        assert!(offer_with(&home, None, q, &no_archive).is_empty(), "{q}");
    }
    let tags: Vec<String> = ["drive:..", "drive:../secret.txt", "drive:My Drive/../..", "drive:My Drive/Contracts/../../.."].map(str::to_owned).to_vec();
    assert!(tags_with(&home, None, &tags, &no_archive).iter().all(Option::is_none));
    assert!(synced_rest(Path::new("/root"), "a\0b").is_none());
    assert!(synced_rest(Path::new("/root"), "a/../b").is_none());
    assert_eq!(synced_rest(Path::new("/root"), "//a/b"), Some(PathBuf::from("/root/a/b")));
}

#[test]
fn an_unknown_prefix_is_an_ordinary_query_and_a_drive_letter_keeps_working() {
    let (_t, home) = cloud_home(&["GoogleDrive-owner@gmail.com"]);
    let base = home.join("proj");
    fs::create_dir_all(&base).unwrap();
    // Windows allows no `:` in a name.
    #[cfg(unix)]
    {
        fs::write(base.join("weird:name.txt"), "x").unwrap();
        fs::write(base.join("archive:notes.txt"), "x").unwrap();
        fs::write(base.join("dropbox:file.txt"), "x").unwrap();
        // `weird` is not a source; `archive` is not set up here (no rclone); `dropbox` is not on this computer.
        for (q, want) in [("weird:na", "weird:name.txt"), ("archive:no", "archive:notes.txt"), ("dropbox:fi", "dropbox:file.txt")] {
            let rows = offer_with(&home, Some(&base), q, &no_archive);
            assert_eq!(shown(&rows), [want], "{q}");
        }
        let tags = ["weird:name.txt".to_owned(), "archive:notes.txt".to_owned()];
        assert!(tags_with(&home, Some(&base), &tags, &no_archive).iter().all(Option::is_some));
    }

    for text in ["C:\\Users", "C:/Users", "c:\\x", "D:"] {
        assert!(split_source(text).is_none(), "{text}");
        assert!(cloud_complete(&home, text, &no_archive).is_none(), "{text}");
        assert!(matches!(cloud_tag(&home, text, &no_archive), Tag::Ordinary), "{text}");
    }
    assert_eq!(split_source("drive:My Drive"), Some(("drive", "My Drive")));
    assert!(split_source("Drive:x").is_none() && split_source("a b:x").is_none() && split_source("no colon").is_none());
}

#[test]
fn the_existing_complete_still_filters_hidden_and_skipped_names() {
    assert_eq!(name_rank(".git", "g"), None);
    assert_eq!(name_rank(".git", ".git"), Some(0));
    assert_eq!(name_rank("node_modules", "n"), None);
    assert_eq!(name_rank("node_modules", "node_modules"), Some(0));
    assert_eq!(name_rank("Contracts", "tra"), Some(1));
    assert_eq!(name_rank("Contracts", "con"), Some(0));
    assert_eq!(name_rank("a", "b"), None);
}

// --- the company archive, through a fake rclone

#[cfg(unix)]
mod archive {
    use std::os::unix::fs::PermissionsExt as _;

    use super::*;

    /// A script that stands for rclone: it logs its arguments next to itself and answers from a table.
    fn fake(dir: &Path, remotes: &str) -> Archive {
        let bin = dir.join("rclone");
        let script = format!(
            r#"#!/bin/sh
echo "$@" >> "$0.log"
case "$1" in
  listremotes) printf '{remotes}' ;;
  lsf)
    for last; do :; done
    case "$last" in
      hidrive:archive) printf 'hogwarts/\nreadme.md\n\n.secret\nnode_modules/\n' ;;
      hidrive:archive/hogwarts) printf 'عقد العميل.pdf\nsub dir/\r\n.hidden\n' ;;
      hidrive:archive/slow) exec sleep 20 ;;
      hidrive:archive/broken) echo oops >&2; exit 3 ;;
      *) exit 3 ;;
    esac ;;
esac
"#
        );
        fs::write(&bin, script).unwrap();
        fs::set_permissions(&bin, fs::Permissions::from_mode(0o755)).unwrap();
        Archive { bin, limit: std::time::Duration::from_secs(5) }
    }

    fn calls(a: &Archive) -> Vec<String> {
        fs::read_to_string(format!("{}.log", a.bin.display())).unwrap_or_default().lines().map(str::to_owned).collect()
    }

    fn setup(remotes: &str) -> (tempfile::TempDir, Archive, PathBuf) {
        let tmp = tempfile::tempdir().unwrap();
        let dir = fs::canonicalize(tmp.path()).unwrap();
        let a = fake(&dir, remotes);
        (tmp, a, dir)
    }

    #[test]
    fn the_archive_needs_the_hidrive_remote() {
        assert!(has_archive_remote("gdrive:\nhidrive:\n"));
        assert!(has_archive_remote("hidrive:\r\n"));
        assert!(!has_archive_remote("hidrive2:\nxhidrive:\n"));
        assert!(!has_archive_remote(""));
        let (_t, a, _d) = setup("gdrive:\\nhidrive:\\n");
        assert!(detect_archive(&a.bin, a.limit).is_some());
        let (_t2, b, _d2) = setup("gdrive:\\n");
        assert!(detect_archive(&b.bin, b.limit).is_none());
        assert!(detect_archive(Path::new("/definitely/not/rclone"), a.limit).is_none());
    }

    #[test]
    fn archive_folders_list_through_rclone_after_dashdash() {
        let (_t, a, home) = setup("hidrive:\\n");
        let get = || Some(a.clone());
        let rows = offer_with(&home, None, "archive:", &get);
        assert_eq!(shown(&rows), ["archive:hogwarts/", "archive:readme.md"], "hidden and skipped names are not offered");
        assert_eq!(rows[0].path, "hidrive:archive/hogwarts");
        assert!(rows[0].dir && !rows[1].dir);

        let rows = offer_with(&home, None, "archive:hogwarts/", &get);
        assert_eq!(shown(&rows), ["archive:hogwarts/sub dir/", "archive:hogwarts/عقد العميل.pdf"]);
        assert_eq!(rows[1].path, "hidrive:archive/hogwarts/عقد العميل.pdf");
        assert_eq!(shown(&offer_with(&home, None, "archive:hogwarts/عق", &get)), ["archive:hogwarts/عقد العميل.pdf"]);
        assert_eq!(shown(&offer_with(&home, None, "archive:ho", &get)), ["archive:hogwarts/"]);

        let seen = calls(&a);
        assert!(seen.contains(&"lsf --max-depth 1 -- hidrive:archive".to_owned()), "{seen:?}");
        assert!(seen.contains(&"lsf --max-depth 1 -- hidrive:archive/hogwarts".to_owned()), "{seen:?}");
    }

    #[test]
    fn a_folder_is_listed_once_a_minute() {
        let (_t, a, home) = setup("hidrive:\\n");
        let get = || Some(a.clone());
        for q in ["archive:hogwarts/", "archive:hogwarts/s", "archive:hogwarts/عق"] {
            let _ = offer_with(&home, None, q, &get);
        }
        let _ = tags_with(&home, None, &["archive:hogwarts/sub dir".to_owned()], &get);
        let listed = calls(&a).iter().filter(|c| c.ends_with("hidrive:archive/hogwarts")).count();
        assert_eq!(listed, 1);
    }

    #[test]
    fn a_slow_or_failing_rclone_gives_nothing_and_is_killed() {
        let (_t, mut a, home) = setup("hidrive:\\n");
        a.limit = std::time::Duration::from_millis(300);
        let get = || Some(a.clone());
        let started = std::time::Instant::now();
        assert!(offer_with(&home, None, "archive:slow/", &get).is_empty());
        assert!(started.elapsed() < std::time::Duration::from_secs(5), "{:?}", started.elapsed());
        assert!(offer_with(&home, None, "archive:broken/", &get).is_empty());
        assert!(offer_with(&home, None, "archive:nope/", &get).is_empty());
        assert_eq!(tags_with(&home, None, &["archive:slow/x".to_owned()], &get), [None]);
    }

    #[test]
    fn archive_tags_name_what_the_listing_shows() {
        let (_t, a, home) = setup("hidrive:\\n");
        let get = || Some(a.clone());
        let tags: Vec<String> = ["archive:", "archive:hogwarts/", "archive:hogwarts/عقد العميل.pdf", "archive:hogwarts/sub dir", "archive:hogwarts/missing", "archive:readme.md"].map(str::to_owned).to_vec();
        let got = tags_with(&home, None, &tags, &get);
        assert_eq!(got[0], Some(PathMatch { path: "hidrive:archive".into(), shown: "archive:".into(), dir: true }));
        assert_eq!(got[1], Some(PathMatch { path: "hidrive:archive/hogwarts".into(), shown: "archive:hogwarts/".into(), dir: true }));
        assert_eq!(got[2].as_ref().map(|m| (m.path.as_str(), m.dir)), Some(("hidrive:archive/hogwarts/عقد العميل.pdf", false)));
        assert_eq!(got[3].as_ref().map(|m| m.dir), Some(true));
        assert!(got[4].is_none());
        assert_eq!(got[5].as_ref().map(|m| m.dir), Some(false));
    }

    #[test]
    fn unsafe_archive_names_never_reach_rclone() {
        let (_t, a, home) = setup("hidrive:\\n");
        let get = || Some(a.clone());
        for rest in ["../x", "..", "hogwarts/../..", "a/../b", "-x", "-", "/x", "//x", "a\u{7}b", "a\nb", "a\\b", "a/\0"] {
            assert!(archive_rest(rest).is_none(), "{rest:?}");
            assert!(offer_with(&home, None, &format!("archive:{rest}"), &get).is_empty(), "{rest:?}");
            assert_eq!(tags_with(&home, None, &[format!("archive:{rest}")], &get), [None], "{rest:?}");
        }
        assert!(calls(&a).is_empty(), "rclone was called: {:?}", calls(&a));
        assert!(archive_rest("").is_some() && archive_rest("hogwarts/عقد").is_some() && archive_rest("a b/c-d").is_some());
        assert_eq!(archive_remote(""), "hidrive:archive");
        assert_eq!(archive_remote("a/b"), "hidrive:archive/a/b");
    }
}

#[test]
fn a_canonical_windows_path_loses_its_prefix_and_others_stand() {
    let of = |p: &str| plain(Path::new(p)).to_string_lossy().into_owned();
    assert_eq!(of(r"\\?\C:\Users\Ali Ahmed\kun"), r"C:\Users\Ali Ahmed\kun");
    assert_eq!(of(r"\\?\UNC\server\share\x"), r"\\server\share\x");
    assert_eq!(of(r"\\?\Volume{b75e}\x"), r"\\?\Volume{b75e}\x");
    assert_eq!(of("/Users/ali/kun"), "/Users/ali/kun");
}
