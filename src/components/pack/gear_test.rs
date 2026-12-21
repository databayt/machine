use serde_json::{Value, json};

use super::{GEAR, bundled, settle};
use crate::pack::{station_film::settings_in, types::PackError};

fn live() -> Value {
    json!({ "dept": "sales", "tabs": [{ "id": "live", "label": { "en": "Live", "ar": "Live" }, "source": null }], "plus": [] })
}

fn block_on<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(f)
}

#[test]
fn the_copy_holds_every_menu_with_tabs_and_nothing_personal() {
    let all: Value = serde_json::from_str(GEAR).unwrap();
    let depts: Vec<&String> = all.as_object().unwrap().keys().collect();
    for d in ["business", "image", "marketing", "rnd", "sales", "support", "tech", "video"] {
        assert!(depts.iter().any(|k| *k == d), "{d} is bundled");
        let doc = bundled(GEAR, d).unwrap_or_else(|| panic!("{d} has tabs"));
        assert!(doc["plus"].is_array() && doc["jobs"].is_array() && doc["project"].is_null(), "{d}: plus, jobs and no film");
        assert!(doc["tabs"].as_array().unwrap().iter().all(|t| t.get("when").is_some()), "{d}: every tab keeps its `when`, as --all gives it");
    }
    for needle in ["/Users/", "/home/", "\\Users\\", "/private/"] {
        assert!(!GEAR.contains(needle), "the copy holds {needle:?}");
    }
    assert!(all["video"]["plus"].as_array().is_some_and(|p| !p.is_empty()), "the plus rows are in the copy");
}

#[test]
fn a_live_menu_always_wins() {
    let out = settle(Ok(live()), "sales", None, GEAR).unwrap();
    assert_eq!(out, live());
    assert!(out.get("bundled").is_none());
}

#[test]
fn a_failed_live_ask_is_answered_by_the_copy_with_the_reason() {
    for why in ["node was not found on this computer", "the check failed: SyntaxError: Unexpected token", "script not found: /x/.claude/scripts/station.mjs"] {
        let out = settle(Err(PackError::Station(why.to_owned())), "sales", None, GEAR).unwrap();
        assert_eq!((out["bundled"].as_bool(), out["why"].as_str()), (Some(true), Some(why)));
        assert!(out["tabs"].as_array().is_some_and(|t| !t.is_empty()));
    }
    assert_eq!(settle(Err(PackError::NoHome), "video", Some(""), GEAR).unwrap()["bundled"], true, "an empty film id is no film");
}

#[test]
fn a_menu_with_no_tabs_is_an_old_node_and_falls_to_the_copy() {
    let empty = json!({ "dept": "sales", "tabs": [], "plus": [] });
    let out = settle(Ok(empty), "sales", None, GEAR).unwrap();
    assert_eq!(out["bundled"], true);
    assert!(out["why"].as_str().unwrap().contains("Node"));
    assert_eq!(settle(Ok(json!({})), "tech", None, GEAR).unwrap()["bundled"], true);
}

#[test]
fn no_settings_a_film_and_an_unknown_department_stay_what_they_are() {
    let none = || Err(PackError::Station("no settings".to_owned()));
    assert!(matches!(settle(none(), "sales", None, GEAR), Err(PackError::Station(m)) if m == "no settings"));
    let down = || Err(PackError::Station("node was not found on this computer".to_owned()));
    assert!(settle(down(), "video", Some("film-1"), GEAR).is_err(), "a film's current choices are not in the copy");
    assert!(settle(down(), "nobody", None, GEAR).is_err(), "a department the copy does not know");
    let empty = json!({ "tabs": [] });
    assert_eq!(settle(Ok(empty.clone()), "nobody", None, GEAR).unwrap(), empty, "nothing to put in its place");
    assert_eq!(settle(Ok(empty.clone()), "video", Some("film-1"), GEAR).unwrap(), empty);
    assert!(settle(down(), "sales", None, "not json").is_err(), "a damaged copy is no answer");
}

#[test]
fn an_empty_kun_folder_still_opens_the_menu() {
    let (kun, home) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
    let out = block_on(settings_in(kun.path(), home.path(), "sales", None, None, GEAR)).unwrap();
    assert_eq!(out["bundled"], true);
    assert!(out["why"].as_str().unwrap().contains("script not found"));
}

#[test]
fn an_old_kun_script_that_prints_nothing_falls_to_the_copy() {
    // The shape of kun#503: the script exits with nothing on stdout.
    let (kun, home) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
    let scripts = kun.path().join(".claude/scripts");
    std::fs::create_dir_all(&scripts).unwrap();
    std::fs::write(scripts.join("station.mjs"), "process.exit(0)\n").unwrap();
    let out = block_on(settings_in(kun.path(), home.path(), "tech", None, None, GEAR));
    // Without Node on this computer the ask fails before the script; either way the copy answers.
    assert_eq!(out.unwrap()["bundled"], true);
    assert!(block_on(settings_in(kun.path(), home.path(), "../x", None, None, GEAR)).is_err(), "a bad department is refused, not answered");
    assert!(block_on(settings_in(kun.path(), home.path(), "video", None, Some("../x"), GEAR)).is_err());
}
