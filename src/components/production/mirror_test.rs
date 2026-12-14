use serde_json::json;

use super::*;

fn list() -> Value {
    json!([
        { "id": "intro", "title": "Intro", "brand": "hogwarts", "category": "intro", "subject": "long", "status": "in-production",
          "createdAt": "2026-12-01T00:00:00Z", "updatedAt": "2026-12-13T18:00:00Z", "next": "edit", "dir": "/Users/x/media/intro",
          "versions": [{ "id": "v1", "shipped": true, "url": "https://cdn.databayt.org/v/intro.mp4" }, { "id": "v2", "url": "https://evil.example/x.mp4" }] },
        { "id": "old", "title": "Old", "brand": "mkan", "category": "tutorial", "status": "shipped", "createdAt": "2026-11-01T00:00:00Z" },
        { "id": "nodate", "title": "No date" },
        { "title": "no id", "createdAt": "2026-12-01T00:00:00Z" }
    ])
}

fn gates() -> Value {
    json!({ "gates": [
        { "id": "intro", "gate": "look", "since": "2026-12-11T09:00:00Z", "days": 3, "command": "node x" },
        { "id": "intro", "gate": "nonsense", "since": "2026-12-11T09:00:00Z" },
        { "id": "old", "gate": "publish", "since": "not a date" }
    ] })
}

#[test]
fn the_summary_is_kuns_shape() {
    let f = films(&list(), Some(&gates()));
    assert_eq!(f.len(), 2);
    assert_eq!(
        f[0],
        json!({ "id": "intro", "brand": "hogwarts", "type": "intro", "subject": "long", "title": "Intro", "status": "in-production", "stage": "edit",
                "gates": [{ "gate": "look", "since": "2026-12-11T09:00:00Z" }],
                "versions": [{ "id": "v1", "shipped": true, "url": "https://cdn.databayt.org/v/intro.mp4" }, { "id": "v2", "shipped": false }],
                "updatedAt": "2026-12-13T18:00:00Z" })
    );
    assert_eq!(f[1]["stage"], Value::Null);
    assert_eq!(f[1]["gates"], json!([]));
    assert!(!serde_json::to_string(&f).unwrap().contains("/Users"));
}

#[test]
fn newest_fifty_under_the_limit() {
    let many: Vec<Value> = (0..80).map(|i| json!({ "id": format!("f{i:02}"), "createdAt": format!("2026-10-{:02}T00:00:00Z", 1 + i % 28), "title": "x".repeat(150) })).collect();
    let f = films(&Value::Array(many), None);
    assert_eq!(f.len(), FILMS_MAX);
    assert!(serde_json::to_string(&f).unwrap().len() <= BODY_MAX_BYTES);
}

#[test]
fn no_films_send_nothing_and_the_hash_ignores_the_time() {
    assert!(body(&json!([]), None, "2026-12-14T10:00:00Z").is_none());
    let a = body(&list(), Some(&gates()), "2026-12-14T10:00:00Z").unwrap();
    let b = body(&list(), Some(&gates()), "2026-12-14T10:30:00Z").unwrap();
    assert_eq!(a.0, b.0);
    assert_ne!(a.1, b.1);
    let c = body(&list(), None, "2026-12-14T10:00:00Z").unwrap();
    assert_ne!(a.0, c.0);
    assert!(a.1.starts_with(r#"{"at":"2026-12-14T10:00:00Z","films":["#));
}

#[test]
fn only_a_404_holds_for_an_hour() {
    use super::super::mirror_push::hold_after;
    use crate::network::api::ApiError;
    let st = |status| ApiError::Status { status, body: String::new() };
    assert_eq!(hold_after(&st(404)), Some(std::time::Duration::from_hours(1)));
    for s in [401, 413, 400, 500] {
        assert_eq!(hold_after(&st(s)), None);
    }
    assert_eq!(hold_after(&ApiError::Transport("x".into())), None);
}

/// The real ledger on this computer: prints the note and the JSON the mirror would send. Posts nothing.
#[test]
#[ignore = "needs a kun checkout and node"]
fn live_note_and_mirror() {
    let kun = std::path::PathBuf::from(std::env::var("KUN_DIR").unwrap_or_else(|_| format!("{}/kun", std::env::var("HOME").unwrap_or_default())));
    let run = |args: &[&str]| {
        let out = std::process::Command::new("node").args(args).current_dir(&kun).output().expect("node runs");
        serde_json::from_slice::<Value>(&out.stdout).expect("JSON")
    };
    let raw = run(&[".claude/skills/produce/scripts/produce.mjs", "list", "--json"]);
    let gates = run(&[".claude/scripts/video-jobs.mjs", "gates", "--json"]);
    let films = super::super::list::parse_list(&raw);
    let rows = super::super::queue::queue_rows(Some(&gates), &films, "", "abdout", None);
    let note = super::super::now::note(&films, &rows).expect("a note");
    println!("NOTE ({} bytes) {note}", note.len());
    assert!(note.len() <= 600);
    let (hash, body) = body(&raw, Some(&gates), "2026-12-14T10:00:00Z").expect("a body");
    println!("MIRROR hash {hash}\n{}", serde_json::to_string_pretty(&serde_json::from_str::<Value>(&body).unwrap()).unwrap());
}
