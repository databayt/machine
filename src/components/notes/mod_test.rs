#![allow(clippy::unused_async_trait_impl)] // the fakes implement async trait methods, so `async` is forced and nothing awaits

use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::Path,
    sync::Mutex,
};

use serde_json::json;

use super::{
    model::{NoteMeta, SyncIndex, SyncReport},
    store::{self, FrontMatter},
    sync::{self, encode},
};
use crate::network::api::{Api, ApiError};

const NOW: &str = "2026-12-02T10:30:00Z";

// ---- paths -------------------------------------------------------------------------------------

#[test]
fn good_paths_pass_arabic_included() {
    for p in [
        "a.md",
        "2026-12-02 Plan.md",
        "اجتماع الفريق.md",
        "عمل/ملاحظات 2.md",
        "deep/er/note_1-b.md",
        "v1.2 notes.md",
        "_x_.md",
    ] {
        assert!(store::valid_path(p), "{p}");
    }
}

#[test]
fn bad_paths_fail() {
    let long = format!("{}.md", "a".repeat(198));
    for p in [
        "",
        ".md",
        "../a.md",
        "a/../b.md",
        "a..b.md",
        ".hidden.md",
        "dir/.hidden.md",
        ".sync.json",
        "a.txt",
        "/abs.md",
        "a//b.md",
        "a/.md",
        "a/ b.md",
        "a /b.md",
        "a./b.md",
        "x\\y.md",
        "c:x.md",
        "a*b.md",
        "a?b.md",
        "a\"b.md",
        "a<b>.md",
        "a|b.md",
        "(c).md",
        "tab\tx.md",
        "mark\u{064B}.md\u{064B}",
        long.as_str(),
    ] {
        assert!(!store::valid_path(p), "{p:?}");
    }
    // 200 characters is the edge.
    assert!(store::valid_path(&format!("{}.md", "a".repeat(197))));
}

#[test]
fn a_trailing_dot_or_space_is_refused_before_the_extension_is_added() {
    // The segment must end in a letter, digit, `_` or `-`; `.md` guarantees `d`, so the rule bites
    // on the folder segments.
    assert!(!store::valid_path("name./x.md"));
    assert!(!store::valid_path("name /x.md"));
}

#[test]
fn slug_keeps_arabic_and_cleans_the_rest() {
    assert_eq!(store::slug("Weekly sync"), "Weekly sync");
    assert_eq!(store::slug("اجتماع الفريق"), "اجتماع الفريق");
    assert_eq!(store::slug("  a:b*c?  "), "a-b-c");
    assert_eq!(store::slug("a / b \\ c"), "a-b-c");
    assert_eq!(store::slug("***"), "note");
    assert_eq!(store::slug(""), "note");
    assert_eq!(store::slug("a   b"), "a b");
    assert_eq!(store::slug("v1.2"), "v1-2");
    assert_eq!(store::slug("مَرحبا"), "مرحبا");
    assert_eq!(store::slug(&"x".repeat(300)).chars().count(), 80);
}

#[test]
fn every_slug_makes_a_valid_path() {
    for t in ["Q&A: plan?", "اجتماع: الأحد", "   ", "..", "a.b", "\"quoted\"", "a|b\\c"] {
        let p = format!("2026-12-02 {}.md", store::slug(t));
        assert!(store::valid_path(&p), "{t:?} -> {p:?}");
    }
}

// ---- front matter ------------------------------------------------------------------------------

#[test]
fn front_matter_reads_title_mail_and_event() {
    let text = "---\ntitle: \"Plan \\\"X\\\"\"\nmail: <abc@mx>\nevent: 'uid-9'\nother: 1\n---\n# Heading\nbody\n";
    let (fm, rest) = store::split_front_matter(text);
    assert_eq!(
        fm,
        FrontMatter {
            title: Some("Plan \"X\"".into()),
            mail: Some("<abc@mx>".into()),
            event: Some("uid-9".into()),
        }
    );
    assert_eq!(rest, "# Heading\nbody\n");
}

#[test]
fn text_without_a_closed_block_is_whole_body() {
    for t in ["# Hi\n", "---\ntitle: x\n# never closed\n", "x\n---\ntitle: a\n---\n", ""] {
        let (fm, rest) = store::split_front_matter(t);
        assert_eq!(fm, FrontMatter::default(), "{t:?}");
        assert_eq!(rest, t);
    }
}

#[test]
fn title_falls_back_to_heading_then_file_name() {
    let (fm, rest) = store::split_front_matter("---\ntitle: T\n---\n# H\n");
    assert_eq!(store::title_of(&fm, rest, "a/b.md"), "T");
    let (fm, rest) = store::split_front_matter("intro\n# The heading \n");
    assert_eq!(store::title_of(&fm, rest, "a/b.md"), "The heading");
    let (fm, rest) = store::split_front_matter("no heading\n## sub\n");
    assert_eq!(store::title_of(&fm, rest, "folder/My note.md"), "My note");
}

#[test]
fn preview_is_the_first_line_after_the_title() {
    let pv = |t: &str| store::preview_of(store::split_front_matter(t).1);
    assert_eq!(pv("---\ntitle: T\n---\n# T\n\n  Body   of\tit \nmore\n"), "Body of it");
    assert_eq!(pv("# T\n\n"), "");
    assert_eq!(pv(""), "");
    assert_eq!(pv("plain first line\nsecond"), "plain first line");
    assert_eq!(pv("## sub\ntext"), "## sub");
    assert_eq!(pv(&format!("# T\n{}", "ع".repeat(300))).chars().count(), 120);
}

#[test]
fn create_makes_a_unique_linked_note() {
    let tmp = tempfile::tempdir().unwrap();
    let a = store::create_in(tmp.path(), "Plan: Q1?", Some("<m@x>".into()), Some("uid-1".into()), NOW).unwrap();
    assert_eq!(a.path, "2026-12-02 Plan-Q1.md");
    assert!(store::valid_path(&a.path));
    assert_eq!(a.title, "Plan: Q1?");
    assert_eq!(a.preview, "");
    assert_eq!(a.mail.as_deref(), Some("<m@x>"));
    assert_eq!(a.event.as_deref(), Some("uid-1"));
    assert!(!a.conflict);
    let text = fs::read_to_string(tmp.path().join(&a.path)).unwrap();
    assert!(text.starts_with("---\ntitle: \"Plan: Q1?\"\nmail: \"<m@x>\"\nevent: \"uid-1\"\n---\n# Plan: Q1?\n\n"));
    let b = store::create_in(tmp.path(), "Plan: Q1?", None, None, NOW).unwrap();
    assert_eq!(b.path, "2026-12-02 Plan-Q1 2.md");
    let c = store::create_in(tmp.path(), "", None, None, NOW).unwrap();
    assert_eq!(c.path, "2026-12-02 note.md");
    assert_eq!(c.title, "Untitled");
    let linked = store::linked_in(tmp.path(), Some("<m@x>"), None);
    assert_eq!(linked.len(), 1);
    assert_eq!(store::linked_in(tmp.path(), None, Some("uid-1")).len(), 1);
    assert_eq!(store::linked_in(tmp.path(), None, None), []);
}

#[test]
fn list_skips_dot_files_and_invalid_names_and_recurses() {
    let tmp = tempfile::tempdir().unwrap();
    let d = tmp.path();
    fs::create_dir_all(d.join("sub")).unwrap();
    fs::create_dir_all(d.join(".hidden")).unwrap();
    fs::write(d.join("a.md"), "# A\n").unwrap();
    fs::write(d.join("sub/b.md"), "---\ntitle: Bee\n---\n").unwrap();
    fs::write(d.join(".sync.json"), "{}").unwrap();
    fs::write(d.join(".hidden/c.md"), "x").unwrap();
    fs::write(d.join("bad:name.md"), "x").unwrap();
    fs::write(d.join("note.txt"), "x").unwrap();
    let paths: Vec<_> = store::list_in(d).into_iter().map(|n| n.path).collect();
    assert_eq!(paths, ["a.md", "sub/b.md"]);
}

#[test]
fn conflict_names_are_recognised_and_valid() {
    let tmp = tempfile::tempdir().unwrap();
    let p = store::conflict_path(tmp.path(), "sub/Plan.md", "abdout", NOW);
    assert_eq!(p, "sub/Plan conflict abdout 2026-12-02 1030.md");
    assert!(store::valid_path(&p));
    assert!(store::is_conflict(&p));
    fs::create_dir_all(tmp.path().join("sub")).unwrap();
    fs::write(tmp.path().join(&p), "x").unwrap();
    let p2 = store::conflict_path(tmp.path(), "sub/Plan.md", "abdout", NOW);
    assert_eq!(p2, "sub/Plan conflict abdout 2026-12-02 1030 2.md");
    assert!(store::is_conflict(&p2));
    assert!(!store::is_conflict("Plan.md"));
    assert!(!store::is_conflict("a conflict of interest.md"));
    assert!(store::conflict_path(tmp.path(), "x.md", "Bad Login!", NOW).contains("conflict local "));
}

// ---- the sync, against a mock server -----------------------------------------------------------

#[derive(Clone)]
struct Rec {
    body: String,
    deleted: bool,
    updated: u32,
}

/// A tiny kun: notes by path, a clock, and a list of POSTs seen.
#[derive(Default)]
struct Server {
    notes: Mutex<BTreeMap<String, Rec>>,
    clock: Mutex<u32>,
    posts: Mutex<Vec<serde_json::Value>>,
    /// Paths the listing leaves out (a change that lands after the pull).
    unlisted: Mutex<BTreeSet<String>>,
}

impl Server {
    fn tick(&self) -> u32 {
        let mut c = self.clock.lock().unwrap();
        *c += 1;
        *c
    }

    fn set(&self, path: &str, body: &str, deleted: bool) {
        let updated = self.tick();
        self.notes.lock().unwrap().insert(path.to_owned(), Rec { body: body.to_owned(), deleted, updated });
    }

    fn meta(path: &str, r: &Rec) -> NoteMeta {
        NoteMeta {
            path: path.to_owned(),
            hash: store::hash_hex(r.body.as_bytes()),
            author: "other".into(),
            department: None,
            updated_at: format!("2026-12-02T10:00:{:02}Z", r.updated),
            deleted: r.deleted,
        }
    }

    fn body_of(&self, path: &str) -> String {
        self.notes.lock().unwrap()[path].body.clone()
    }

    fn post_count(&self) -> usize {
        self.posts.lock().unwrap().len()
    }
}

impl Api for Server {
    async fn get(&self, path: &str) -> Result<String, ApiError> {
        let notes = self.notes.lock().unwrap();
        if let Some(q) = path.strip_prefix("/api/machine/notes?path=") {
            return match notes.iter().find(|(p, _)| encode(p) == q) {
                Some((p, r)) => Ok(json!({ "note": {
                    "path": p, "hash": Self::meta(p, r).hash, "author": "other", "department": null,
                    "updatedAt": Self::meta(p, r).updated_at, "deleted": r.deleted, "body": r.body,
                }})
                .to_string()),
                None => Err(ApiError::Status { status: 404, body: "{}".into() }),
            };
        }
        let unlisted = self.unlisted.lock().unwrap();
        let metas: Vec<NoteMeta> = notes
            .iter()
            .filter(|(p, _)| !unlisted.contains(*p))
            .map(|(p, r)| Self::meta(p, r))
            .collect();
        Ok(json!({ "notes": metas, "now": "2026-12-02T10:29:00Z", "more": false }).to_string())
    }

    async fn post(&self, _path: &str, body: String) -> Result<String, ApiError> {
        let v: serde_json::Value = serde_json::from_str(&body).unwrap();
        self.posts.lock().unwrap().push(v.clone());
        let path = v["path"].as_str().unwrap().to_owned();
        let base = v["baseHash"].as_str();
        let current = self.notes.lock().unwrap().get(&path).cloned();
        let ok = match &current {
            None => base.is_none(),
            Some(r) => base == Some(store::hash_hex(r.body.as_bytes()).as_str()),
        };
        if !ok {
            return Err(ApiError::Status { status: 409, body: "{\"error\":\"conflict\"}".into() });
        }
        let deleted = v["deleted"].as_bool().unwrap_or(false);
        self.set(&path, v["body"].as_str().unwrap(), deleted);
        let r = self.notes.lock().unwrap()[&path].clone();
        Ok(json!({ "ok": true, "note": Self::meta(&path, &r) }).to_string())
    }
}

/// A folder with `path` already in sync with the server at `body`.
fn synced(server: &Server, dir: &Path, path: &str, body: &str) {
    server.set(path, body, false);
    let file = dir.join(path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(&file, body).unwrap();
    let mut idx = store::load_index(dir);
    idx.files.insert(path.to_owned(), store::hash_hex(body.as_bytes()));
    store::save_index(dir, &idx).unwrap();
}

async fn go(server: &Server, dir: &Path) -> SyncReport {
    sync::run(server, dir, "abdout", NOW).await.unwrap()
}

fn read(dir: &Path, path: &str) -> String {
    fs::read_to_string(dir.join(path)).unwrap()
}

fn conflict_files(dir: &Path) -> Vec<String> {
    store::scan(dir).into_iter().map(|l| l.path).filter(|p| store::is_conflict(p)).collect()
}

#[tokio::test]
async fn a_new_local_note_is_pushed_with_a_null_base() {
    let (s, tmp) = (Server::default(), tempfile::tempdir().unwrap());
    fs::write(tmp.path().join("new.md"), "hello").unwrap();
    let r = go(&s, tmp.path()).await;
    assert_eq!((r.pushed, r.pulled, r.deleted), (1, 0, 0));
    assert_eq!(s.body_of("new.md"), "hello");
    assert_eq!(s.posts.lock().unwrap()[0]["baseHash"], serde_json::Value::Null);
    let idx = store::load_index(tmp.path());
    assert_eq!(idx.files["new.md"], store::hash_hex(b"hello"));
    assert_eq!(idx.cursor.as_deref(), Some("2026-12-02T10:29:00Z"));
    // Nothing changed: nothing is sent.
    let before = s.post_count();
    let r = go(&s, tmp.path()).await;
    assert_eq!((r.pushed, r.pulled, r.deleted), (0, 0, 0));
    assert_eq!(s.post_count(), before);
}

#[tokio::test]
async fn a_local_edit_only_is_pushed_on_the_old_hash() {
    let (s, tmp) = (Server::default(), tempfile::tempdir().unwrap());
    synced(&s, tmp.path(), "a.md", "v1");
    fs::write(tmp.path().join("a.md"), "v2").unwrap();
    let r = go(&s, tmp.path()).await;
    assert_eq!((r.pushed, r.pulled), (1, 0));
    assert_eq!(s.body_of("a.md"), "v2");
    assert_eq!(s.posts.lock().unwrap()[0]["baseHash"], store::hash_hex(b"v1"));
    assert_eq!(conflict_files(tmp.path()), Vec::<String>::new());
}

#[tokio::test]
async fn a_remote_edit_only_is_pulled() {
    let (s, tmp) = (Server::default(), tempfile::tempdir().unwrap());
    synced(&s, tmp.path(), "sub/a.md", "v1");
    s.set("sub/a.md", "v2 from kun", false);
    s.set("fresh.md", "brand new", false);
    let r = go(&s, tmp.path()).await;
    assert_eq!((r.pulled, r.pushed), (2, 0));
    assert_eq!(read(tmp.path(), "sub/a.md"), "v2 from kun");
    assert_eq!(read(tmp.path(), "fresh.md"), "brand new");
    assert_eq!(s.post_count(), 0);
    let idx = store::load_index(tmp.path());
    assert_eq!(idx.files["sub/a.md"], store::hash_hex(b"v2 from kun"));
}

#[tokio::test]
async fn both_edited_keeps_the_local_text_in_a_conflict_copy() {
    let (s, tmp) = (Server::default(), tempfile::tempdir().unwrap());
    synced(&s, tmp.path(), "a.md", "v1");
    fs::write(tmp.path().join("a.md"), "mine").unwrap();
    s.set("a.md", "theirs", false);
    let r = go(&s, tmp.path()).await;
    assert_eq!(r.conflicts, ["a conflict abdout 2026-12-02 1030.md"]);
    assert_eq!(read(tmp.path(), "a.md"), "theirs");
    assert_eq!(read(tmp.path(), &r.conflicts[0]), "mine");
    // The conflict copy is a new note and goes up in the same run; the original stays the server's.
    assert_eq!(s.body_of(&r.conflicts[0]), "mine");
    assert_eq!(s.body_of("a.md"), "theirs");
    assert!(r.changed_here());
}

#[tokio::test]
async fn an_untouched_local_note_follows_a_remote_tombstone() {
    let (s, tmp) = (Server::default(), tempfile::tempdir().unwrap());
    synced(&s, tmp.path(), "dir/a.md", "v1");
    s.set("dir/a.md", "", true);
    let r = go(&s, tmp.path()).await;
    assert_eq!((r.deleted, r.pushed), (1, 0));
    assert!(!tmp.path().join("dir/a.md").exists());
    assert!(!tmp.path().join("dir").exists(), "the empty folder goes too");
    assert!(!store::load_index(tmp.path()).files.contains_key("dir/a.md"));
    assert_eq!(s.post_count(), 0);
}

#[tokio::test]
async fn an_edited_local_note_survives_a_remote_tombstone_and_is_pushed() {
    let (s, tmp) = (Server::default(), tempfile::tempdir().unwrap());
    synced(&s, tmp.path(), "a.md", "v1");
    s.set("a.md", "", true);
    fs::write(tmp.path().join("a.md"), "still mine").unwrap();
    let r = go(&s, tmp.path()).await;
    assert_eq!(r.deleted, 0);
    assert_eq!(read(tmp.path(), "a.md"), "still mine");
    assert_eq!(r.pushed, 1, "{r:?}");
    let rec = s.notes.lock().unwrap()["a.md"].clone();
    assert!(!rec.deleted);
    assert_eq!(rec.body, "still mine");
}

#[tokio::test]
async fn a_local_delete_becomes_a_tombstone() {
    let (s, tmp) = (Server::default(), tempfile::tempdir().unwrap());
    synced(&s, tmp.path(), "a.md", "v1");
    fs::remove_file(tmp.path().join("a.md")).unwrap();
    let r = go(&s, tmp.path()).await;
    assert_eq!(r.pushed, 1);
    let rec = s.notes.lock().unwrap()["a.md"].clone();
    assert!(rec.deleted);
    let post = s.posts.lock().unwrap()[0].clone();
    assert_eq!(post["deleted"], true);
    assert_eq!(post["body"], "");
    assert_eq!(post["baseHash"], store::hash_hex(b"v1"));
    assert!(!store::load_index(tmp.path()).files.contains_key("a.md"));
}

#[tokio::test]
async fn a_delete_loses_to_an_edit_made_after_the_last_pull() {
    let (s, tmp) = (Server::default(), tempfile::tempdir().unwrap());
    synced(&s, tmp.path(), "a.md", "v1");
    fs::remove_file(tmp.path().join("a.md")).unwrap();
    s.set("a.md", "edited on kun", false);
    s.unlisted.lock().unwrap().insert("a.md".into());
    let r = go(&s, tmp.path()).await;
    assert_eq!(r.pushed, 0);
    assert_eq!(read(tmp.path(), "a.md"), "edited on kun");
    assert!(!s.notes.lock().unwrap()["a.md"].deleted);
}

#[tokio::test]
async fn a_409_on_push_keeps_both_versions() {
    let (s, tmp) = (Server::default(), tempfile::tempdir().unwrap());
    synced(&s, tmp.path(), "a.md", "v1");
    fs::write(tmp.path().join("a.md"), "mine").unwrap();
    // kun changed it after our pull: the listing does not show it, the POST finds it.
    s.set("a.md", "theirs", false);
    s.unlisted.lock().unwrap().insert("a.md".into());
    let r = go(&s, tmp.path()).await;
    assert_eq!(r.conflicts, ["a conflict abdout 2026-12-02 1030.md"]);
    assert_eq!(read(tmp.path(), "a.md"), "theirs");
    assert_eq!(read(tmp.path(), &r.conflicts[0]), "mine");
    assert_eq!(store::load_index(tmp.path()).files["a.md"], store::hash_hex(b"theirs"));
    // Next run: the conflict copy goes up as its own note, nothing else moves.
    s.unlisted.lock().unwrap().clear();
    let r2 = go(&s, tmp.path()).await;
    assert_eq!((r2.pushed, r2.conflicts.len()), (1, 0));
    assert_eq!(s.body_of("a conflict abdout 2026-12-02 1030.md"), "mine");
}

#[tokio::test]
async fn an_identical_edit_on_both_sides_is_no_conflict() {
    let (s, tmp) = (Server::default(), tempfile::tempdir().unwrap());
    synced(&s, tmp.path(), "a.md", "v1");
    fs::write(tmp.path().join("a.md"), "same").unwrap();
    s.set("a.md", "same", false);
    let r = go(&s, tmp.path()).await;
    assert_eq!((r.pulled, r.pushed, r.conflicts.len()), (0, 0, 0));
    assert_eq!(store::load_index(tmp.path()).files["a.md"], store::hash_hex(b"same"));
}

#[tokio::test]
async fn paths_from_the_server_are_validated_before_touching_disk() {
    let (s, tmp) = (Server::default(), tempfile::tempdir().unwrap());
    let outside = tmp.path().join("outside");
    fs::create_dir_all(&outside).unwrap();
    let dir = tmp.path().join("notes");
    fs::create_dir_all(&dir).unwrap();
    for bad in ["../outside/x.md", "/etc/x.md", ".sync.json.md", "a:b.md", "a/../../x.md"] {
        s.set(bad, "pwned", false);
    }
    s.set("ok.md", "fine", false);
    let r = go(&s, &dir).await;
    assert_eq!(r.pulled, 1);
    assert_eq!(fs::read_dir(&outside).unwrap().count(), 0);
    assert_eq!(store::scan(&dir).len(), 1);
}

#[tokio::test]
async fn no_token_touches_nothing() {
    struct NoToken;
    impl Api for NoToken {
        async fn get(&self, _: &str) -> Result<String, ApiError> {
            Err(ApiError::NoToken)
        }
        async fn post(&self, _: &str, _: String) -> Result<String, ApiError> {
            Err(ApiError::NoToken)
        }
    }
    let tmp = tempfile::tempdir().unwrap();
    fs::write(tmp.path().join("a.md"), "x").unwrap();
    let e = sync::run(&NoToken, tmp.path(), "abdout", NOW).await.unwrap_err();
    assert!(e.to_string().contains("no machine token"), "{e}");
    assert_eq!(read(tmp.path(), "a.md"), "x");
    let idx: SyncIndex = store::load_index(tmp.path());
    assert!(idx.files.is_empty() && idx.cursor.is_none());
}

#[test]
fn the_query_encoding_keeps_arabic_and_slashes_safe() {
    assert_eq!(encode("a b/c.md"), "a%20b%2Fc.md");
    assert_eq!(encode("2026-12-02T10:29:00Z"), "2026-12-02T10%3A29%3A00Z");
    assert_eq!(encode("ب"), "%D8%A8");
}

// ---- live (manual) -------------------------------------------------------------------------------

/// Two folders sync through the real kun: an edit travels, a clash keeps both, a delete travels.
/// Manual: `KUN_API=https://kun.databayt.org cargo test notes_live -- --ignored` (uses this
/// machine's token; writes and then deletes `live-test/…` notes on the team server).
#[tokio::test]
#[ignore = "talks to the real kun"]
async fn notes_live_round_trip() {
    let api = crate::network::api::HttpApi::from_process().expect("client");
    let (a, b) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs();
    let path = format!("live-test/ملاحظة {stamp}.md");
    let now = "2026-12-02T12:00:00Z";

    fs::create_dir_all(a.path().join("live-test")).unwrap();
    fs::write(store::file_of(a.path(), &path), "one").unwrap();
    sync::run(&api, a.path(), "live", now).await.expect("a push");
    sync::run(&api, b.path(), "live", now).await.expect("b pull");
    assert_eq!(fs::read_to_string(store::file_of(b.path(), &path)).unwrap(), "one");

    // Both edit: b pushes first, a's next sync keeps its text beside the server's.
    fs::write(store::file_of(b.path(), &path), "from b").unwrap();
    fs::write(store::file_of(a.path(), &path), "from a").unwrap();
    sync::run(&api, b.path(), "live", now).await.expect("b push");
    let rep = sync::run(&api, a.path(), "live", now).await.expect("a clash");
    assert_eq!(rep.conflicts.len(), 1, "{rep:?}");
    assert_eq!(fs::read_to_string(store::file_of(a.path(), &path)).unwrap(), "from b");
    let copy = rep.conflicts[0].clone();
    assert_eq!(fs::read_to_string(store::file_of(a.path(), &copy)).unwrap(), "from a");

    // a deletes both; b sees the note go.
    fs::remove_file(store::file_of(a.path(), &path)).unwrap();
    fs::remove_file(store::file_of(a.path(), &copy)).unwrap();
    sync::run(&api, a.path(), "live", now).await.expect("a delete");
    sync::run(&api, b.path(), "live", now).await.expect("b pull delete");
    assert!(!store::file_of(b.path(), &path).exists());
}
