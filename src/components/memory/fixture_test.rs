//! Shared by the memory tests: a temp tree with the three kinds of folder and an open store.

use std::{fs, path::{Path, PathBuf}, time::{Duration, SystemTime}};

use tempfile::TempDir;

use super::{sources::Sources, store::Store, types::Candidate};

pub(super) struct Fx {
    pub(super) _tmp: TempDir,
    pub(super) root: PathBuf,
    pub(super) src: Sources,
    pub(super) store: Store,
}

impl Fx {
    pub(super) fn new() -> Self {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().join("memory");
        let src = Sources { me: root.join("me"), team: Some(tmp.path().join("notes/memory")), org: Some(tmp.path().join("kun/facts")), imports: vec![tmp.path().join("claude/p1/memory")], ..Sources::default() };
        fs::create_dir_all(&src.me).unwrap();
        fs::create_dir_all(src.org.as_ref().unwrap()).unwrap();
        fs::create_dir_all(&src.imports[0]).unwrap();
        let store = Store::open(&root).unwrap();
        Self { _tmp: tmp, root, src, store }
    }

    pub(super) fn me(&self, name: &str, text: &str) -> PathBuf {
        put(&self.src.me, name, text)
    }

    pub(super) fn team(&self, name: &str, text: &str) -> PathBuf {
        fs::create_dir_all(self.src.team.as_ref().unwrap()).unwrap();
        put(self.src.team.as_ref().unwrap(), name, text)
    }

    pub(super) fn org(&self, name: &str, text: &str) -> PathBuf {
        put(self.src.org.as_ref().unwrap(), name, text)
    }

    pub(super) fn import(&self, name: &str, text: &str) -> PathBuf {
        put(&self.src.imports[0], name, text)
    }

    pub(super) fn reindex(&mut self) -> usize {
        self.store.reindex(&self.src).unwrap()
    }

    /// The id of the open row with this slug (any scope).
    pub(super) fn id(&self, slug: &str) -> i64 {
        self.store.list(None, false).unwrap().into_iter().find(|r| r.slug == slug).unwrap_or_else(|| panic!("no row {slug}")).id
    }
}

fn put(dir: &Path, name: &str, text: &str) -> PathBuf {
    let p = dir.join(name);
    fs::write(&p, text).unwrap();
    p
}

/// A file in the Claude Code / kun frontmatter format.
pub(super) fn fact(name: &str, description: &str, kind: &str, body: &str) -> String {
    format!("---\nname: {name}\ndescription: {description}\nmetadata:\n  type: {kind}\n---\n\n{body}\n")
}

/// Makes a file look `days` old.
pub(super) fn age(path: &Path, days: u64) {
    let when = SystemTime::now() - Duration::from_secs(days * 86_400);
    fs::OpenOptions::new().write(true).open(path).unwrap().set_modified(when).unwrap();
}

pub(super) fn cand(slug: &str, title: &str, body: &str) -> Candidate {
    Candidate { title: title.into(), slug: slug.into(), kind: "project".into(), body: body.into(), ..Candidate::default() }
}
