use serde_json::{Value, json};

use super::{
    list::{FilmSummary, parse_list},
    queue::{gate_rows, queue_rows},
    ready::parse_readiness,
};

fn film(id: &str, next: Option<&str>) -> FilmSummary {
    FilmSummary {
        id: id.to_owned(),
        title: format!("Title of {id}"),
        brand: "hogwarts".to_owned(),
        slug: id.to_owned(),
        version: "V001".to_owned(),
        status: "in-production".to_owned(),
        updated: "2026-12-05T00:00:00.000Z".to_owned(),
        next: next.map(str::to_owned),
        focus: Vec::new(),
    }
}

fn gates() -> Value {
    json!({ "gates": [
        { "id": "hogwarts-b", "gate": "look", "since": "2026-12-04T08:31:03.145Z", "days": 9, "issue": "databayt/kun#248",
          "command": "node .claude/skills/produce/scripts/produce.mjs approve hogwarts-b --gate look --by <login>" },
        { "id": "hogwarts-a", "gate": "script", "since": "2026-11-22T20:08:25.583Z", "days": 21, "issue": "databayt/kun#188",
          "command": "node .claude/skills/produce/scripts/produce.mjs approve hogwarts-a --gate script --by <login>" },
        { "id": "mkan-x", "gate": "script", "since": "2026-12-01T00:00:00.000Z", "days": 12 },
        { "gate": "no id" }
    ] })
}

#[test]
fn gates_come_oldest_first_with_a_command_to_copy() {
    let rows = gate_rows(&gates(), &[film("hogwarts-a", None)], "hogwarts", "abdout", Some("/Users/me/kun"));
    assert_eq!(rows.iter().map(|r| r.film.as_str()).collect::<Vec<_>>(), ["hogwarts-a", "hogwarts-b"]);
    let a = &rows[0];
    assert_eq!((a.kind.as_str(), a.stage.as_str(), a.days), ("gate", "script", Some(21)));
    assert_eq!(a.title, "Title of hogwarts-a");
    assert_eq!(rows[1].title, "hogwarts-b", "a film the list does not know keeps its id");
    assert_eq!(a.issue_url.as_deref(), Some("https://github.com/databayt/kun/issues/188"));
    assert_eq!(
        a.command.as_deref(),
        Some("cd /Users/me/kun && node .claude/skills/produce/scripts/produce.mjs approve hogwarts-a --gate script --by abdout")
    );
}

#[test]
fn the_command_keeps_the_login_slot_when_it_is_unknown_and_quotes_a_spaced_folder() {
    let rows = gate_rows(&gates(), &[], "hogwarts", "", Some("/Users/a b/kun"));
    assert!(rows[0].command.as_deref().is_some_and(|c| c.starts_with("cd '/Users/a b/kun' && node .claude") && c.ends_with("--by <login>")));
    let bare = gate_rows(&gates(), &[], "hogwarts", "x", None);
    assert!(bare[0].command.as_deref().is_some_and(|c| c.starts_with("node .claude")));
}

#[test]
fn a_repo_narrows_the_gates_and_none_shows_all() {
    assert_eq!(gate_rows(&gates(), &[], "mkan", "", None).len(), 1);
    assert_eq!(gate_rows(&gates(), &[], "", "", None).len(), 3);
    assert_eq!(gate_rows(&json!({ "error": "x" }), &[], "", "", None), Vec::new());
    assert_eq!(gate_rows(&json!([{ "id": "a", "gate": "look" }]), &[], "", "", None).len(), 1);
}

#[test]
fn films_with_a_next_stage_follow_the_gates_once() {
    let films = [film("hogwarts-a", Some("script")), film("hogwarts-c", Some("storyboard")), film("hogwarts-d", None)];
    let rows = queue_rows(Some(&gates()), &films, "hogwarts", "", None);
    let ids: Vec<_> = rows.iter().map(|r| (r.film.as_str(), r.kind.as_str())).collect();
    assert_eq!(ids, [("hogwarts-a", "gate"), ("hogwarts-b", "gate"), ("hogwarts-c", "next")]);
    let next = &rows[2];
    assert_eq!((next.stage.as_str(), next.days, next.command.as_deref()), ("storyboard", None, None));
    assert_eq!(next.since, "2026-12-05T00:00:00.000Z");
    // An older kun has no gates: the films alone.
    assert_eq!(queue_rows(None, &films, "hogwarts", "", None).len(), 2);
    assert_eq!(queue_rows(None, &[], "", "", None), Vec::new());
}

#[test]
fn readiness_puts_what_is_wrong_first() {
    let raw = json!({ "ok": false, "rows": [
        { "name": "ffmpeg", "level": "ok", "critical": true, "detail": "9.1" },
        { "name": "disk", "level": "warn", "critical": true, "detail": "9 GB", "fix": "bash disk.sh clean" },
        { "name": "browsers", "level": "fail", "critical": true, "detail": "missing", "fix": "produce readiness --fix" },
        { "name": "app", "level": "warn", "critical": false, "detail": "old" },
        { "detail": "no name" }
    ] });
    let rows = parse_readiness(&raw);
    assert_eq!(rows.iter().map(|r| r.name.as_str()).collect::<Vec<_>>(), ["browsers", "disk", "app", "ffmpeg"]);
    assert_eq!(rows[0].fix.as_deref(), Some("produce readiness --fix"));
    assert_eq!(rows[3].fix, None);
    assert_eq!(parse_readiness(&json!({ "usage": "x" })), Vec::new());
}

/// The real kun on this computer: `cargo test --lib live_ -- --ignored --nocapture`. Prints what both commands return.
#[test]
#[ignore = "needs a kun checkout and node"]
fn live_queue_and_readiness() {
    let kun = std::path::PathBuf::from(std::env::var("KUN_DIR").unwrap_or_else(|_| format!("{}/kun", std::env::var("HOME").unwrap_or_default())));
    let run = |args: &[&str]| {
        let out = std::process::Command::new("node").args(args).current_dir(&kun).output().expect("node runs");
        serde_json::from_slice::<Value>(&out.stdout).expect("JSON")
    };
    let films = parse_list(&run(&[".claude/skills/produce/scripts/produce.mjs", "list", "--json", "--repo", "hogwarts"]));
    let gates = run(&[".claude/scripts/video-jobs.mjs", "gates", "--json"]);
    let rows = queue_rows(Some(&gates), &films, "hogwarts", "abdout", kun.to_str());
    println!("QUEUE {}", serde_json::to_string_pretty(&rows).expect("rows"));
    let ready = parse_readiness(&run(&[".claude/skills/produce/scripts/produce.mjs", "readiness", "--json"]));
    println!("READY {}", serde_json::to_string_pretty(&ready).expect("ready"));
    assert!(rows.iter().any(|r| r.film == "hogwarts-intro-long-sd-v001" && r.stage == "script" && r.kind == "gate"));
    assert!(rows.iter().any(|r| r.film == "hogwarts-tutorial-finance-v001" && r.stage == "look"));
}

/// The row kun's `video-jobs.mjs gates --json` prints for a daily series (databayt/kun#460): one row for every film that
/// waits on the same standing approval.
#[test]
fn a_series_waiting_on_its_standing_approval_is_one_row_that_opens_no_film() {
    let raw = json!({ "gates": [
        { "id": "mkan-listing", "series": true, "gate": "script", "since": "2026-12-10T08:00:00.000Z", "days": 4, "hours": 96, "issue": null, "films": 7,
          "text": "mkan listing series: script not signed for template card-v4 (7 films wait)",
          "command": "node .claude/skills/produce/scripts/produce.mjs series sign mkan listing --gate script --template card-v4 --by <login>" },
        { "id": "mkan-listing-k7397-v001", "gate": "version", "since": "2026-12-12T08:00:00.000Z", "days": 2,
          "command": "node .claude/skills/produce/scripts/produce.mjs approve mkan-listing-k7397-v001 --gate version --version V001 --by <login>" }
    ] });
    let rows = gate_rows(&raw, &[], "mkan", "abdout", Some("/Users/me/kun"));
    assert_eq!(rows.len(), 2);
    let s = &rows[0];
    assert_eq!((s.kind.as_str(), s.film.as_str(), s.stage.as_str(), s.days), ("series", "mkan-listing", "script", Some(4)));
    assert_eq!(s.title, "mkan listing series: script not signed for template card-v4 (7 films wait)");
    assert_eq!(s.command.as_deref(), Some("cd /Users/me/kun && node .claude/skills/produce/scripts/produce.mjs series sign mkan listing --gate script --template card-v4 --by abdout"));
    // the film at its own version gate stays a film row
    assert_eq!((rows[1].kind.as_str(), rows[1].film.as_str()), ("gate", "mkan-listing-k7397-v001"));
    // another repo's menu does not show it
    assert!(gate_rows(&raw, &[], "hogwarts", "abdout", None).is_empty());
}
