use super::*;
use crate::driver::DriverKind;
use crate::profile::MachineProfile;
use std::fs;

#[test]
fn defaults_when_missing() {
    let d = tempfile::tempdir().unwrap();
    assert_eq!(load_in(d.path()).unwrap(), Settings::default());
}

#[test]
fn round_trips_and_trims() {
    let d = tempfile::tempdir().unwrap();
    let saved = save_in(
        d.path(),
        Settings {
            person: "  هويدا ".into(),
            department: "video".into(),
            driver: DriverKind::Opencode,
            login: " moed ".into(),
            auto_run: true,
            ..Settings::default()
        },
    )
    .unwrap();
    assert_eq!(saved.person, "هويدا");
    assert_eq!(saved.login, "moed");
    assert_eq!(load_in(d.path()).unwrap(), saved);
}

#[test]
fn rejects_bad_fields() {
    let d = tempfile::tempdir().unwrap();
    let base = Settings::default();
    assert!(matches!(
        save_in(
            d.path(),
            Settings {
                person: "x".repeat(81),
                ..base.clone()
            }
        ),
        Err(SettingsError::BadPerson)
    ));
    assert!(matches!(
        save_in(
            d.path(),
            Settings {
                person: "a\nb".into(),
                ..base.clone()
            }
        ),
        Err(SettingsError::BadPerson)
    ));
    assert!(matches!(
        save_in(
            d.path(),
            Settings {
                department: "../x".into(),
                ..base
            }
        ),
        Err(SettingsError::BadDepartment)
    ));
    for login in ["Moed", "a b", "../x", "moed_1"] {
        assert!(
            matches!(
                save_in(
                    d.path(),
                    Settings {
                        login: login.into(),
                        ..Settings::default()
                    }
                ),
                Err(SettingsError::BadLogin)
            ),
            "{login}"
        );
    }
    assert!(!d.path().join("settings.json").exists());
}

#[test]
fn partial_file_fills_defaults_and_bad_driver_is_corrupt() {
    let d = tempfile::tempdir().unwrap();
    fs::write(d.path().join("settings.json"), r#"{"person":"Ali"}"#).unwrap();
    let s = load_in(d.path()).unwrap();
    assert_eq!((s.person.as_str(), s.driver), ("Ali", DriverKind::Claude));
    fs::write(d.path().join("settings.json"), r#"{"driver":"gpt"}"#).unwrap();
    assert!(matches!(load_in(d.path()), Err(SettingsError::Corrupt(_))));
}

fn profile_of(names: &[&str]) -> MachineProfile {
    use crate::profile::{Access, Department};
    MachineProfile {
        login: "moed".into(),
        github: String::new(),
        name: String::new(),
        os: "macos".into(),
        driver: DriverKind::Claude,
        departments: names
            .iter()
            .map(|n| Department {
                name: (*n).into(),
                title: (*n).into(),
                title_ar: None,
                quick_actions: Vec::new(),
                subs: Vec::new(),
                skills: Vec::new(),
                cards: Vec::new(),
                repos: Vec::new(),
                home: None,
            })
            .collect(),
        department: names.first().map(|n| (*n).to_owned()).unwrap_or_default(),
        repos: Vec::new(),
        access: Access::FULL,
        hidden: Vec::new(),
        repo_departments: Vec::new(),
    }
}

#[test]
fn an_unauthorized_department_is_refused_and_a_stale_one_falls_back() {
    let p = profile_of(&["tech", "sales"]);
    let pick = |d: &str| Settings {
        department: d.into(),
        ..Settings::default()
    };
    assert!(pick("sales").authorized_for(&p).is_ok());
    assert!(pick("").authorized_for(&p).is_ok());
    assert!(matches!(
        pick("video").authorized_for(&p),
        Err(SettingsError::Unauthorized)
    ));
    // What is acted on: an authorized pick, else the registry default.
    assert_eq!(pick("sales").effective(&p).department, "sales");
    assert_eq!(pick("video").effective(&p).department, "tech");
    assert_eq!(pick("").effective(&p).department, "tech");
    // Choosing the default stores nothing; another department is stored.
    assert_eq!(pick("tech").normalized(&p).department, "");
    assert_eq!(pick("sales").normalized(&p).department, "sales");
}

#[test]
fn repo_memory_is_per_department_and_validated() {
    let d = tempfile::tempdir().unwrap();
    let mut s = Settings::default();
    s.repo_by_department.insert("tech".into(), "kun".into());
    let saved = save_in(d.path(), s.clone()).unwrap();
    assert_eq!(load_in(d.path()).unwrap(), saved);
    s.repo_by_department.insert("tech".into(), "../x".into());
    assert!(matches!(
        save_in(d.path(), s),
        Err(SettingsError::BadRepo)
    ));
}

#[test]
fn old_files_load_with_sharing_off_and_share_is_validated() {
    let old = r#"{"person":"x","department":"","repo_by_department":{},"driver":"claude","login":"","autoRun":false,"brain":"claude"}"#;
    let s: Settings = serde_json::from_str(old).unwrap();
    assert_eq!(s.share, ShareSettings { enabled: false, kinds: Vec::new(), idle_minutes: 10 });
    let d = tempfile::tempdir().unwrap();
    std::fs::write(d.path().join("settings.json"), old).unwrap();
    assert!(!load_in(d.path()).unwrap().share.enabled);
    // The saved shape is the heartbeat's `share`: camelCase.
    let on = Settings { share: ShareSettings { enabled: true, kinds: vec!["encode".into(), "encode".into(), "render".into()], idle_minutes: 5 }, ..Settings::default() };
    let saved = save_in(d.path(), on).unwrap();
    assert_eq!(saved.share.kinds, ["encode", "render"], "duplicates fold");
    assert!(std::fs::read_to_string(d.path().join("settings.json")).unwrap().contains("\"idleMinutes\": 5"));
    for bad in [
        ShareSettings { enabled: true, kinds: vec!["claude".into()], idle_minutes: 10 },
        ShareSettings { enabled: true, kinds: vec![], idle_minutes: 0 },
        ShareSettings { enabled: true, kinds: vec![], idle_minutes: 1441 },
    ] {
        assert!(matches!(save_in(d.path(), Settings { share: bad, ..Settings::default() }), Err(SettingsError::BadShare)));
    }
}

#[test]
fn old_files_read_server_mode_as_off_and_a_stray_time_as_ten() {
    let old = r#"{"person":"x","autoRun":false}"#;
    let s: Settings = serde_json::from_str(old).unwrap();
    assert_eq!(s.server, ServerSettings { enabled: false, minutes: 10, message: false, take_tasks: false });
    for stray in ["0", "7", "181", "-5", "1.5", "\"15\"", "null"] {
        let text = format!(r#"{{"server":{{"enabled":true,"minutes":{stray}}}}}"#);
        let read: Settings = serde_json::from_str(&text).unwrap();
        assert_eq!((read.server.enabled, read.server.minutes), (true, 10), "{stray}");
    }
    for ok in SERVER_MINUTES {
        let read: Settings = serde_json::from_str(&format!(r#"{{"server":{{"minutes":{ok}}}}}"#)).unwrap();
        assert_eq!(read.server.minutes, ok);
    }
    // A page that sends a stray time is not refused: the saved file holds the default.
    let d = tempfile::tempdir().unwrap();
    let mut bad = Settings::default();
    bad.server.minutes = 99;
    assert_eq!(save_in(d.path(), bad).unwrap().server.minutes, 10);
}

#[test]
fn the_saved_file_holds_exactly_the_keys_the_macos_script_reads() {
    // keepawake-admin.sh reads `.server.minutes` and `.server.message` from this file.
    let d = tempfile::tempdir().unwrap();
    let on = Settings { server: ServerSettings { enabled: true, minutes: 15, message: false, take_tasks: true }, ..Settings::default() };
    save_in(d.path(), on).unwrap();
    let text = std::fs::read_to_string(d.path().join("settings.json")).unwrap();
    let json: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(json["server"]["minutes"], 15);
    assert_eq!(json["server"]["message"], false);
    assert_eq!(json["server"], serde_json::json!({"enabled": true, "minutes": 15, "message": false, "takeTasks": true}));
    // The file is pretty-printed; with the spaces taken out it is the compact form the script's jq reads.
    let compact: String = text.split_whitespace().collect();
    assert!(compact.contains(r#""server":{"enabled":true,"minutes":15,"message":false,"takeTasks":true}"#), "{compact}");
    assert_eq!(load_in(d.path()).unwrap().server.minutes, 15);
}

#[test]
fn old_files_read_model_policy_and_fallback_as_automatic_and_both_round_trip() {
    let old = r#"{"person":"x","department":"","repo_by_department":{},"driver":"claude","login":"","autoRun":false,"brain":"claude"}"#;
    let s: Settings = serde_json::from_str(old).unwrap();
    assert_eq!((s.model_policy, s.fallback), (ModelPolicy::Auto, FallbackPolicy::Auto));
    assert_eq!(s.permission, crate::driver::PermissionMode::Bypass, "a file from before the setting runs in bypass");
    assert_eq!(ModelPolicy::Auto.pinned(), None);
    assert_eq!(ModelPolicy::Opus.pinned(), Some("opus"));
    assert_eq!(ModelPolicy::Sonnet.pinned(), Some("sonnet"));
    let d = tempfile::tempdir().unwrap();
    let on = Settings { model_policy: ModelPolicy::Sonnet, fallback: FallbackPolicy::Ask, ..Settings::default() };
    let saved = save_in(d.path(), on).unwrap();
    let text = std::fs::read_to_string(d.path().join("settings.json")).unwrap();
    assert!(text.contains("\"model_policy\": \"sonnet\"") && text.contains("\"fallback\": \"ask\""));
    assert_eq!(load_in(d.path()).unwrap(), saved);
}

#[test]
fn the_front_layer_is_on_by_default_and_older_files_read_as_on() {
    assert_eq!(Settings::default().front, FrontMode::Haiku);
    let d = tempfile::tempdir().unwrap();
    fs::write(d.path().join("settings.json"), r#"{"person":"هويدا","department":"video"}"#).unwrap();
    let old = load_in(d.path()).unwrap();
    assert_eq!(old.front, FrontMode::Haiku, "a file written before the field existed");
    assert_eq!(old.person, "هويدا");
}

#[test]
fn the_front_layer_switch_round_trips_in_lowercase() {
    let d = tempfile::tempdir().unwrap();
    let saved = save_in(d.path(), Settings { front: FrontMode::Off, ..Settings::default() }).unwrap();
    assert_eq!(saved.front, FrontMode::Off);
    assert_eq!(load_in(d.path()).unwrap().front, FrontMode::Off);
    let text = fs::read_to_string(d.path().join("settings.json")).unwrap();
    assert!(text.contains(r#""front": "off""#), "{text}");
    assert_eq!(serde_json::to_value(Settings::default()).unwrap()["front"], "haiku");
    for (mode, word) in [(FrontMode::Haiku, "haiku"), (FrontMode::Local, "local"), (FrontMode::Both, "both"), (FrontMode::Off, "off")] {
        fs::write(d.path().join("settings.json"), format!(r#"{{"front":"{word}"}}"#)).unwrap();
        assert_eq!(load_in(d.path()).unwrap().front, mode, "{word}");
        assert_eq!(serde_json::to_value(mode).unwrap(), word);
    }
    // An unknown value is a damaged file, not a silent default: the person is told.
    fs::write(d.path().join("settings.json"), r#"{"front":"gpt"}"#).unwrap();
    assert!(matches!(load_in(d.path()), Err(SettingsError::Corrupt(_))));
}

#[test]
fn the_awareness_switches_are_on_by_default_and_older_files_read_as_on() {
    let d = Settings::default();
    assert!(d.aware && d.ask_first && d.auto_start);
    let t = tempfile::tempdir().unwrap();
    fs::write(t.path().join("settings.json"), r#"{"person":"هويدا","front":"off"}"#).unwrap();
    let old = load_in(t.path()).unwrap();
    assert!(old.aware && old.ask_first && old.auto_start, "a file written before the fields existed");
    // On the wire they are camelCase where the style says so, and they round-trip off.
    let v = serde_json::to_value(&d).unwrap();
    assert_eq!((v["aware"].as_bool(), v["askFirst"].as_bool(), v["autoStart"].as_bool()), (Some(true), Some(true), Some(true)));
    fs::write(t.path().join("settings.json"), r#"{"aware":false,"askFirst":false,"autoStart":false}"#).unwrap();
    let off = load_in(t.path()).unwrap();
    assert!(!off.aware && !off.ask_first && !off.auto_start);
    let saved = save_in(t.path(), off).unwrap();
    assert_eq!(load_in(t.path()).unwrap(), saved);
}

#[test]
fn the_local_model_downloads_by_default_and_older_files_read_as_on() {
    assert!(Settings::default().local_auto);
    let t = tempfile::tempdir().unwrap();
    fs::write(t.path().join("settings.json"), r#"{"person":"هويدا","front":"off"}"#).unwrap();
    assert!(load_in(t.path()).unwrap().local_auto, "a file written before the field existed");
    assert_eq!(serde_json::to_value(Settings::default()).unwrap()["local_auto"], true);
    fs::write(t.path().join("settings.json"), r#"{"local_auto":false}"#).unwrap();
    let off = load_in(t.path()).unwrap();
    assert!(!off.local_auto);
    let saved = save_in(t.path(), off).unwrap();
    assert!(!load_in(t.path()).unwrap().local_auto && !saved.local_auto);
}

#[test]
fn a_lane_takes_the_three_models_and_never_fable() {
    let t = tempfile::tempdir().unwrap();
    fs::write(t.path().join("settings.json"), r#"{"person":"هويدا"}"#).unwrap();
    assert!(load_in(t.path()).unwrap().lane_models.is_empty(), "a file written before the field existed");
    // What this build does not know is left out, and the rest of the file still reads.
    let raw = r#"{"person":"x","lane_models":{"fix":{"model":"sonnet","effort":"low"},"ask":{"effort":"high"},"build":{"model":"fable"},"plan":{"model":"opus","effort":"max"},"../x":{"model":"opus"},"make":{},"write":7}}"#;
    fs::write(t.path().join("settings.json"), raw).unwrap();
    let s = load_in(t.path()).unwrap();
    assert_eq!(s.person, "x");
    assert_eq!(s.lane_models.keys().collect::<Vec<_>>(), ["ask", "fix"]);
    assert_eq!(s.lane_models["fix"], LaneModel { model: Some(LaneModelName::Sonnet), effort: Some(LaneEffort::Low) });
    assert_eq!(s.lane_models["ask"], LaneModel { model: None, effort: Some(LaneEffort::High) });
    let saved = save_in(t.path(), s).unwrap();
    assert_eq!(load_in(t.path()).unwrap(), saved);
    // The page's save is read the same way.
    let sent: Settings = serde_json::from_value(serde_json::json!({ "lane_models": { "fix": { "model": "fable", "effort": null } } })).unwrap();
    assert!(sent.lane_models.is_empty());
    fs::write(t.path().join("settings.json"), r#"{"lane_models":null}"#).unwrap();
    assert!(load_in(t.path()).unwrap().lane_models.is_empty());
}

#[test]
fn every_model_and_effort_a_lane_can_hold_reaches_the_run() {
    for model in [LaneModelName::Opus, LaneModelName::Sonnet, LaneModelName::Haiku] {
        for effort in [LaneEffort::Low, LaneEffort::Medium, LaneEffort::High] {
            // The route's own flags, as a pack gives them, with the lane's laid over.
            let route = ["--model", "opus", "--effort", "high"].map(str::to_owned).to_vec();
            let flags = crate::pack::with_override(route, false, Some(model.alias()), Some(effort.alias()));
            assert_eq!(flags, ["--model", model.alias(), "--effort", effort.alias()]);
        }
    }
}
