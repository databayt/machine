//! glob and grep.

use std::time::{Duration, SystemTime};

use serde_json::{Value, json};
use tokio::sync::watch;

use super::{args::text_of, glob::Glob, grep::Grep};
use crate::agent::tool::{Tool, ToolCtx};

fn ctx(dir: &std::path::Path) -> ToolCtx {
    ToolCtx::new(dir.to_path_buf(), watch::channel(false).1)
}

async fn run(t: &dyn Tool, c: &ToolCtx, input: Value) -> (String, bool) {
    let o = t.run(c, input).await;
    (text_of(&o), o.is_error)
}

fn tree(dir: &std::path::Path) {
    let w = |p: &str, body: &str| {
        let f = dir.join(p);
        std::fs::create_dir_all(f.parent().unwrap()).unwrap();
        std::fs::write(f, body).unwrap();
    };
    w(".gitignore", "target/\n*.log\n");
    w("src/main.rs", "fn main() {\n    println!(\"Hello\");\n}\n");
    w("src/lib.rs", "pub fn hello() {}\npub fn other() {}\n");
    w("src/deep/mod.rs", "// hello again\n");
    w("target/out.rs", "fn hello() {}\n");
    w("notes.log", "hello log\n");
    w("README.md", "hello readme\n");
    std::fs::create_dir_all(dir.join(".git")).unwrap();
    w(".git/config", "hello git\n");
}

fn set_mtime(path: &std::path::Path, secs_ago: u64) {
    let f = std::fs::OpenOptions::new().write(true).open(path).unwrap();
    f.set_modified(SystemTime::now() - Duration::from_secs(secs_ago)).unwrap();
}

#[tokio::test]
async fn glob_matches_respects_gitignore_and_sorts_newest_first() {
    let dir = tempfile::tempdir().unwrap();
    tree(dir.path());
    set_mtime(&dir.path().join("src/main.rs"), 300);
    set_mtime(&dir.path().join("src/lib.rs"), 100);
    set_mtime(&dir.path().join("src/deep/mod.rs"), 200);
    let c = ctx(dir.path());
    let (out, err) = run(&Glob, &c, json!({"pattern": "**/*.rs"})).await;
    assert!(!err);
    assert_eq!(out, "src/lib.rs\nsrc/deep/mod.rs\nsrc/main.rs", "target/ is ignored and order is by age");
    let (top, _) = run(&Glob, &c, json!({"pattern": "*.md"})).await;
    assert_eq!(top, "README.md");
    let (sub, _) = run(&Glob, &c, json!({"pattern": "*.rs", "path": "src"})).await;
    assert_eq!(sub.lines().count(), 2, "{sub}");
    assert!(!run(&Glob, &c, json!({"pattern": "**/*"})).await.0.contains("notes.log"));
    assert!(!run(&Glob, &c, json!({"pattern": "**/*"})).await.0.contains(".git/config"));
    assert_eq!(run(&Glob, &c, json!({"pattern": "*.zzz"})).await.0, "No files matched.");
    assert!(run(&Glob, &c, json!({"pattern": "[bad"})).await.1);
    assert!(run(&Glob, &c, json!({"pattern": "*", "path": "missing"})).await.1);
    assert!(Glob.read_only());
}

#[tokio::test]
async fn glob_caps_at_a_thousand() {
    let dir = tempfile::tempdir().unwrap();
    for i in 0..1010 {
        std::fs::write(dir.path().join(format!("f{i}.txt")), "").unwrap();
    }
    let (out, _) = run(&Glob, &ctx(dir.path()), json!({"pattern": "*.txt"})).await;
    assert_eq!(out.lines().count(), 1001);
    assert!(out.ends_with("(showing 1000 of 1010 files; narrow the pattern or the folder)"));
}

#[tokio::test]
async fn grep_files_content_and_count_modes() {
    let dir = tempfile::tempdir().unwrap();
    tree(dir.path());
    set_mtime(&dir.path().join("src/main.rs"), 500);
    let c = ctx(dir.path());
    // default: files, gitignored ones left out, newest first
    let (files, err) = run(&Grep, &c, json!({"pattern": "hello"})).await;
    assert!(!err);
    let set: Vec<&str> = files.lines().collect();
    assert!(set.contains(&"README.md") && set.contains(&"src/lib.rs") && set.contains(&"src/deep/mod.rs"), "{files}");
    assert!(!files.contains("target") && !files.contains("notes.log") && !files.contains(".git/"), "{files}");
    // case sensitivity
    let (cs, _) = run(&Grep, &c, json!({"pattern": "Hello", "output_mode": "files_with_matches"})).await;
    assert_eq!(cs, "src/main.rs");
    let (ci, _) = run(&Grep, &c, json!({"pattern": "HELLO", "-i": true, "glob": "*.rs"})).await;
    assert!(ci.contains("src/main.rs") && ci.contains("src/lib.rs") && !ci.contains("README"), "{ci}");
    // count
    let (cnt, _) = run(&Grep, &c, json!({"pattern": "pub fn", "output_mode": "count"})).await;
    assert_eq!(cnt, "src/lib.rs:2");
    // content with line numbers
    let (content, _) = run(&Grep, &c, json!({"pattern": "pub fn", "output_mode": "content"})).await;
    assert_eq!(content, "src/lib.rs:1:pub fn hello() {}\nsrc/lib.rs:2:pub fn other() {}");
    let (plain, _) = run(&Grep, &c, json!({"pattern": "pub fn other", "output_mode": "content", "-n": false})).await;
    assert_eq!(plain, "src/lib.rs:pub fn other() {}");
    assert_eq!(run(&Grep, &c, json!({"pattern": "zzzz"})).await.0, "No matches found.");
    assert!(run(&Grep, &c, json!({"pattern": "("})).await.1);
    assert!(run(&Grep, &c, json!({"pattern": "a", "output_mode": "everything"})).await.1);
    assert!(run(&Grep, &c, json!({"pattern": "a", "type": "nonsensetype"})).await.1);
    assert!(Grep.read_only());
}

#[tokio::test]
async fn grep_context_type_single_file_and_head_limit() {
    let dir = tempfile::tempdir().unwrap();
    tree(dir.path());
    let c = ctx(dir.path());
    let (ctxt, _) = run(&Grep, &c, json!({"pattern": "println", "output_mode": "content", "path": "src/main.rs", "-C": 1})).await;
    assert_eq!(ctxt, "src/main.rs-1-fn main() {\nsrc/main.rs:2:    println!(\"Hello\");\nsrc/main.rs-3-}");
    let (after, _) = run(&Grep, &c, json!({"pattern": "fn main", "output_mode": "content", "path": "src", "-A": 1})).await;
    assert_eq!(after, "src/main.rs:1:fn main() {\nsrc/main.rs-2-    println!(\"Hello\");");
    let (typed, _) = run(&Grep, &c, json!({"pattern": "hello", "type": "md"})).await;
    assert_eq!(typed, "README.md");
    let (limited, _) = run(&Grep, &c, json!({"pattern": "fn", "output_mode": "content", "head_limit": 2})).await;
    assert!(limited.lines().count() == 3 && limited.contains("showing the first 2"), "{limited}");
}

#[tokio::test]
async fn grep_multiline_spans_lines() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("a.txt"), "start\nmiddle\nend\n").unwrap();
    let c = ctx(dir.path());
    assert_eq!(run(&Grep, &c, json!({"pattern": "start.*end"})).await.0, "No matches found.");
    assert_eq!(run(&Grep, &c, json!({"pattern": "start.*end", "multiline": true})).await.0, "a.txt");
    let (content, _) = run(&Grep, &c, json!({"pattern": "start.*end", "multiline": true, "output_mode": "content"})).await;
    assert_eq!(content, "a.txt:1:start\na.txt:2:middle\na.txt:3:end");
}

#[tokio::test]
async fn grep_skips_binary_files() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("b.bin"), b"hello\0world").unwrap();
    std::fs::write(dir.path().join("t.txt"), "hello").unwrap();
    assert_eq!(run(&Grep, &ctx(dir.path()), json!({"pattern": "hello"})).await.0, "t.txt");
}
