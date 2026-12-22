#![allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right; the lint's `assert_eq!(x, [] as [T; 0])` needs Debug + PartialEq on every element type

use super::*;
use std::{collections::BTreeMap, fs, time::Duration};

use serde_json::Value;

use super::super::{
    config::SCRIPTS_DIR,
    health,
    paths::kun_dir,
    station_film::{object_of, settings_args_plain},
    station_types::ReadItem,
    station_log::{log_event_in, log_event_slots_in, log_line_at, Slots},
    station_run::run_station_in,
    types::PackError,
};

fn nofocus() -> StationFocus {
    StationFocus::default()
}

fn focus(sub: &str, block: &str, issue: &str, title: &str, labels: &str) -> StationFocus {
    let opt = |s: &str| Some(s.to_owned());
    StationFocus { sub: opt(sub), block: opt(block), issue: opt(issue), issue_title: opt(title), issue_labels: opt(labels) }
}

fn set(pairs: &[(&str, &str)]) -> BTreeMap<String, String> {
    pairs.iter().map(|(k, v)| ((*k).to_owned(), (*v).to_owned())).collect()
}

#[test]
fn board_args_are_built_and_validated() {
    let a = board_args("video", Some("hogwarts"), "abdout", Some("red"), &nofocus()).unwrap();
    assert_eq!(
        a,
        ["board", "--dept", "video", "--repo", "hogwarts", "--login", "abdout", "--health", "red", "--json"]
    );
    // No repo, no login, an unknown health level: only what is valid goes.
    let a = board_args("video", Some(""), "", Some("purple"), &nofocus()).unwrap();
    assert_eq!(a, ["board", "--dept", "video", "--json"]);
    // A login that is not a login is dropped, a bad name is refused.
    assert!(!board_args("video", None, "A B", None, &nofocus()).unwrap().contains(&"--login".to_owned()));
    assert!(matches!(board_args("../x", None, "", None, &nofocus()), Err(PackError::BadName)));
    assert!(matches!(board_args("video", Some("a b"), "", None, &nofocus()), Err(PackError::BadRepo(_))));
}

#[test]
fn fill_args_carry_each_slot_as_one_argument() {
    let a = fill_args("video", "video.film.plan", Some("mkan"), "sedon", &set(&[("market", "sd"), ("scene", "a b -- c")]), &nofocus()).unwrap();
    assert_eq!(
        a,
        [
            "fill", "video.film.plan", "--dept", "video", "--repo", "mkan", "--login", "sedon",
            "--set", "market=sd", "--set", "scene=a b -- c", "--json"
        ]
    );
    assert!(fill_args("video", "../x", None, "", &set(&[]), &nofocus()).is_err());
    assert!(fill_args("video", "VIDEO", None, "", &set(&[]), &nofocus()).is_err());
    assert!(fill_args("video", "a.b", None, "", &set(&[("bad key", "x")]), &nofocus()).is_err());
    assert!(fill_args("video", "a.b", None, "", &set(&[("k", "line\nbreak")]), &nofocus()).is_err());
    assert!(fill_args("video", "a.b", None, "", &set(&[("k", &"x".repeat(301))]), &nofocus()).is_err());
}

#[test]
fn typed_text_never_reads_as_a_flag() {
    assert_eq!(clean_text("  --dept sales  ").as_deref(), Some("dept sales"));
    assert_eq!(clean_text("-x").as_deref(), Some("x"));
    assert_eq!(clean_text("فيديو تعريفي").as_deref(), Some("فيديو تعريفي"));
    assert_eq!(clean_text("new video\nI want one").as_deref(), Some("new video I want one"));
    assert_eq!(clean_text(" - ").as_deref(), None);
    assert_eq!(clean_text(&"x".repeat(900)).unwrap().chars().count(), 500);
    assert_eq!(match_args("video", "  ", None, &nofocus()).unwrap(), None);
    let a = match_args("video", "intro film", Some("hogwarts"), &nofocus()).unwrap().unwrap();
    assert_eq!(a, ["match", "intro film", "--dept", "video", "--repo", "hogwarts", "--json"]);
}

const BOARD: &str = r#"{
  "department": "video", "repo": "hogwarts",
  "options": [
    {"role":"next","id":"video.film.continue","label_en":"Continue production","label_ar":"متابعة الإنتاج","icon":"Play","route":"do","record":"none","score":4.8,
     "why":["continue: open project","drive 0.9"],"set":{"project":"p-v001","n":3,"deep":{"x":1}}},
    {"role":"start","id":"video.film.plan","label_en":"New film","label_ar":"فيلم جديد","icon":"Film","route":"plan","record":"issue","score":2,"why":[],"set":{}},
    {"role":"start","id":"BAD ID","label_en":"x"},
    "not an object",
    {"role":"start","id":"video.script.only","label_en":"Video script","label_ar":"سكربت","route":"do","record":"none","score":1,"why":[],"set":{}},
    {"role":"start","id":"video.tools.check","label_en":"Tools","label_ar":"أدوات","record":"none","score":0.5,"why":[],"set":{}}
  ],
  "ms": 84
}"#;

#[test]
fn a_board_parses_in_order_with_at_most_three_options() {
    let b = parse_board(BOARD, "video", Some("hogwarts"));
    assert_eq!(b.error, None);
    assert_eq!(b.repo.as_deref(), Some("hogwarts"));
    let ids: Vec<_> = b.options.iter().map(|o| o.id.as_str()).collect();
    assert_eq!(ids, ["video.film.continue", "video.film.plan", "video.script.only"]);
    let first = &b.options[0];
    assert_eq!((first.role.as_str(), first.icon.as_deref(), first.route.as_deref()), ("next", Some("Play"), Some("do")));
    assert!((first.score - 4.8).abs() < f64::EPSILON);
    // Strings and numbers become facet values; an object is dropped.
    assert_eq!(first.set, set(&[("project", "p-v001"), ("n", "3")]));
    assert_eq!(b.options[1].record, "issue");
}

#[test]
fn a_board_that_is_not_a_board_is_empty_with_a_reason() {
    for bad in ["", "node: command not found", "[1,2]", r#"{"department":"video"}"#] {
        let b = parse_board(bad, "video", None);
        assert!(b.options.is_empty(), "{bad}");
    }
    assert!(parse_board("", "video", None).error.is_some());
    let b = parse_board(r#"{"error":"boom","department":"video","options":[]}"#, "video", None);
    assert_eq!((b.options.len(), b.error.as_deref()), (0, Some("boom")));
    // Noise before the JSON is tolerated.
    let b = parse_board(&format!("warning: x\n{BOARD}"), "video", None);
    assert_eq!(b.options.len(), 3);
}

#[test]
fn a_fill_keeps_unfilled_slots_and_lists_uploads() {
    let out = r###"{"id":"video.order.blender","prompt":"## Task\nBuild {{scene}} for {{to}}","route":"do","record":"issue",
        "missing":["scene"],"redirected_from":"video.film.plan",
        "uploads":[{"local":"/a/b.png","key":"work/f/ref/b.png","url":"https://cdn.databayt.org/work/f/ref/b.png"}]}"###;
    let f = parse_fill(out).unwrap();
    assert_eq!(f.id, "video.order.blender");
    assert!(f.prompt.contains("{{scene}}"));
    assert_eq!((f.route.as_deref(), f.record.as_str()), (Some("do"), "issue"));
    assert_eq!(f.missing, ["scene"]);
    assert_eq!(f.redirected_from.as_deref(), Some("video.film.plan"));
    assert_eq!(f.uploads[0].url, "https://cdn.databayt.org/work/f/ref/b.png");
    // The absent fields are tolerated.
    let f = parse_fill(r#"{"id":"a.b","prompt":"p"}"#).unwrap();
    assert!(f.missing.is_empty() && f.uploads.is_empty() && f.route.is_none());
}

#[test]
fn a_fill_carries_only_a_claude_model_and_a_known_effort() {
    let f = parse_fill(r#"{"id":"a.b","prompt":"p","model":"sonnet","effort":"medium"}"#).unwrap();
    assert_eq!((f.model.as_deref(), f.effort.as_deref()), (Some("sonnet"), Some("medium")));
    let f = parse_fill(r#"{"id":"a.b","prompt":"p","model":"fable","effort":"ludicrous"}"#).unwrap();
    assert_eq!((f.model, f.effort), (None, None));
}

#[test]
fn questions_args_carry_the_set_and_no_login() {
    let a = questions_args("video", "video.film.plan", Some("hogwarts"), &set(&[("market", "sa")])).unwrap();
    assert_eq!(
        a,
        ["questions", "video.film.plan", "--dept", "video", "--repo", "hogwarts", "--set", "market=sa", "--json"]
    );
    assert!(questions_args("video", "../x", None, &set(&[])).is_err());
    assert!(questions_args("video", "a.b", None, &set(&[("k", "a\nb")])).is_err());
}

#[test]
fn questions_parse_with_options_defaults_and_current_values() {
    let out = r#"{"id":"video.film.plan","questions":[
      {"slot":"market","kind":"market","q":{"en":"Which market?","ar":"أي سوق؟"},
       "options":[{"value":"sd","label":{"en":"Sudan · Arabic · 6.4 USD","ar":"السودان"}},{"value":"sa","label":{"en":"Saudi · Arabic · 24 SAR","ar":"السعودية"}}],
       "default":"sd","current":"sd"},
      {"slot":"length","kind":"choice","q":{"en":"How long?","ar":"كم المدة؟"},"options":[{"value":60,"label":{"en":"60 s","ar":"٦٠ ث"}}],"default":60,"current":null},
      {"slot":"note","kind":"ask","q":{"en":"Anything else?","ar":"شيء آخر؟"},"options":[],"default":null,"current":null},
      {"slot":"bad slot","kind":"ask"},
      "not an object"
    ]}"#;
    let q = parse_questions(out).unwrap();
    assert_eq!(q.id, "video.film.plan");
    assert_eq!(q.questions.len(), 3);
    assert_eq!(q.questions[0].options[1].value, "sa");
    assert_eq!(q.questions[0].current.as_deref(), Some("sd"));
    assert_eq!(q.questions[1].options[0].value, "60");
    assert_eq!(q.questions[1].default.as_deref(), Some("60"));
    assert_eq!((q.questions[2].kind.as_str(), q.questions[2].options.len()), ("ask", 0));
    // Nothing left to ask is an empty list, not an error.
    assert!(parse_questions(r#"{"id":"a.b","questions":[]}"#).unwrap().questions.is_empty());
    assert!(matches!(parse_questions(r#"{"error":"no such formula"}"#), Err(PackError::Station(m)) if m == "no such formula"));
    assert!(parse_questions("garbage").is_err());
}

#[test]
fn questions_carry_the_intro_and_option_sets() {
    let out = r#"{"id":"video.film.plan","intro":{"en":"Three quick questions.","ar":"ثلاثة أسئلة."},"questions":[
      {"slot":"cut","kind":"choice","q":{"en":"Cut?","ar":"نسخة؟"},"options":[
        {"value":"film","label":{"en":"2-minute film","ar":"فيلم"},"sets":{"platform":"Facebook","length":120,"skip":[1]}},
        {"value":"reel","label":{"en":"Reel","ar":"ريل"}}]}]}"#;
    let q = parse_questions(out).unwrap();
    assert_eq!(q.intro.as_ref().map(|w| w.en.as_str()), Some("Three quick questions."));
    let sets = q.questions[0].options[0].sets.as_ref().unwrap();
    assert_eq!((sets["platform"].as_str(), sets["length"].as_str(), sets.len()), ("Facebook", "120", 2));
    assert!(q.questions[0].options[1].sets.is_none());
    // A null or missing intro is none; a missing one never fails the parse.
    assert!(parse_questions(r#"{"id":"a.b","intro":null,"questions":[]}"#).unwrap().intro.is_none());
    assert!(parse_questions(r#"{"id":"a.b","questions":[]}"#).unwrap().intro.is_none());
}

#[test]
fn a_failed_fill_is_an_error_value() {
    assert!(matches!(parse_fill("garbage"), Err(PackError::Station(_))));
    assert!(matches!(parse_fill(r#"{"error":"no such formula"}"#), Err(PackError::Station(m)) if m == "no such formula"));
    assert!(parse_fill(r#"{"prompt":"x"}"#).is_err());
    assert!(parse_fill(r#"{"id":5}"#).is_err());
}

#[test]
fn a_match_parses_and_a_failure_is_no_match() {
    let m = parse_match(r#"{"id":"video.film.plan","confidence":0.92,"dept":null}"#);
    assert_eq!((m.id.as_deref(), m.dept), (Some("video.film.plan"), None));
    assert!((m.confidence - 0.92).abs() < f64::EPSILON);
    let m = parse_match(r#"{"id":null,"confidence":0,"dept":"sales"}"#);
    assert_eq!((m.id, m.dept.as_deref()), (None, Some("sales")));
    for bad in ["", "oops", r#"{"id":7}"#, r#"{"id":"../x","confidence":1}"#] {
        let m = parse_match(bad);
        assert_eq!(m.id, None, "{bad}");
    }
}

#[test]
fn the_reader_list_is_lenient_like_set() {
    let read = |json: &str| parse_match(json).read;
    // An older station sends no key; a null, a non-array and an object are all empty, and the match survives.
    assert!(read(r#"{"id":"a.b","confidence":0.9}"#).is_empty());
    assert!(read(r#"{"read":null}"#).is_empty());
    for bad in [r#""x""#, "7", r#"{"id":"a.b","score":0.5}"#, "true"] {
        let m = parse_match(&format!(r#"{{"id":"a.b","confidence":0.9,"read":{bad}}}"#));
        assert!(m.read.is_empty(), "{bad}");
        assert_eq!(m.id.as_deref(), Some("a.b"), "{bad}");
    }
    // One bad row among good ones is skipped, the order of the rest is kept.
    let rows = read(
        r#"{"read":[{"id":"a.b","score":0.8},{"id":7,"score":0.5},{"id":"c.d"},{"id":"e.f","score":"x"},null,"s",{"id":"","score":1},{"id":"g.h","score":0.4,"extra":1}]}"#,
    );
    assert_eq!(
        rows,
        vec![ReadItem { id: "a.b".into(), score: 0.8 }, ReadItem { id: "g.h".into(), score: 0.4 }]
    );
}

#[test]
fn an_impression_line_carries_ids_and_a_pick_its_slot() {
    let ids = vec!["a.b".to_owned(), "c.d".to_owned(), "e.f".to_owned()];
    let at = Slots { ids: &ids, pos: Some(1) };
    let shown: Value = serde_json::from_str(&log_line_at("t", "abdout", "video", None, "", LogEvent::Shown, &at)).unwrap();
    assert_eq!((shown["event"].as_str(), shown["id"].as_str()), (Some("shown"), Some("")));
    assert_eq!(shown["ids"], serde_json::json!(["a.b", "c.d", "e.f"]));
    assert!(shown.get("pos").is_none());
    let pick: Value = serde_json::from_str(&log_line_at("t", "", "video", None, "c.d", LogEvent::Pick, &at)).unwrap();
    assert_eq!((pick["pos"].as_u64(), pick.get("ids").is_none()), (Some(1), true));
    // Unknown slot: the key is absent, as in an old line.
    let old: Value = serde_json::from_str(&log_line("t", "", "video", None, "c.d", LogEvent::Pick)).unwrap();
    assert!(old.get("pos").is_none() && old.get("ids").is_none());

    let machine = tempfile::tempdir().unwrap();
    log_event_slots_in(machine.path(), "abdout", "video", None, "", LogEvent::Shown, &at, 1_795_339_800).unwrap();
    assert_eq!(fs::read_to_string(log_path(machine.path())).unwrap().lines().count(), 1);
    // Bad impressions write nothing: no ids, a bad id, an id on the line, too many.
    let bad = ["BAD".to_owned()];
    let many = vec!["a.b".to_owned(); 9];
    let blank = vec![String::new(); 3];
    for (id, ids) in [("", &[][..]), ("", &bad[..]), ("a.b", &ids[..]), ("", &many[..]), ("", &blank[..])] {
        let r = log_event_slots_in(machine.path(), "", "video", None, id, LogEvent::Shown, &Slots { ids, pos: None }, 0);
        assert!(r.is_err());
    }
    assert_eq!(fs::read_to_string(log_path(machine.path())).unwrap().lines().count(), 1);
}

#[test]
fn the_script_must_live_under_kun_scripts() {
    let kun = tempfile::tempdir().unwrap();
    let home = tempfile::tempdir().unwrap();
    fs::create_dir_all(kun.path().join(".claude/scripts")).unwrap();
    fs::create_dir_all(kun.path().join(".claude/skills/s")).unwrap();
    fs::write(kun.path().join(SCRIPT), "").unwrap();
    fs::write(kun.path().join(".claude/skills/s/x.mjs"), "").unwrap();
    let roots = [kun.path().join(SCRIPTS_DIR)];
    let script = kun.path().join(SCRIPT).display().to_string();
    let ok = health::safe_argv_under(&["node".into(), script, "board".into()], home.path(), &roots).unwrap();
    assert_eq!(ok[0], "node");
    assert_eq!(ok[2], "board");
    let other = kun.path().join(".claude/skills/s/x.mjs").display().to_string();
    assert!(health::safe_argv_under(&["node".into(), other], home.path(), &roots).is_err());
    assert!(health::safe_argv_under(&["sh".into(), "-c".into(), "id".into()], home.path(), &roots).is_err());
}

#[tokio::test]
async fn a_missing_script_is_an_error_not_a_crash() {
    let kun = tempfile::tempdir().unwrap();
    let home = tempfile::tempdir().unwrap();
    let r = run_station_in(kun.path(), home.path(), vec!["board".into()], Duration::from_secs(1)).await;
    assert!(r.is_err());
    let b = parse_board(&r.unwrap_err(), "video", None);
    assert!(b.options.is_empty());
}

#[test]
fn the_log_line_is_one_json_object() {
    let line = log_line("2026-11-22T09:30:00Z", "abdout", "video", Some("hogwarts"), "video.film.plan", LogEvent::Pick);
    assert_eq!(
        line,
        r#"{"ts":"2026-11-22T09:30:00Z","login":"abdout","dept":"video","repo":"hogwarts","id":"video.film.plan","event":"pick"}"#
    );
    let v: Value = serde_json::from_str(&log_line("t", "", "video", None, "a.b", LogEvent::Dismiss)).unwrap();
    assert_eq!((v["repo"].is_null(), v["event"].as_str()), (true, Some("dismiss")));
    assert!(!line.contains('\n'));
}

#[test]
fn times_are_written_in_utc() {
    assert_eq!(iso_utc(0), "1970-01-01T00:00:00Z");
    assert_eq!(iso_utc(951_782_400), "2000-02-29T00:00:00Z");
    assert_eq!(iso_utc(1_795_339_800), "2026-11-22T09:30:00Z");
}

#[test]
fn events_are_appended_one_line_each() {
    let machine = tempfile::tempdir().unwrap();
    log_event_in(machine.path(), "abdout", "video", Some("hogwarts"), "video.film.plan", LogEvent::Pick, 1_795_339_800).unwrap();
    log_event_in(machine.path(), "abdout", "video", None, "video.film.plan", LogEvent::Dismiss, 1_795_339_900).unwrap();
    let text = fs::read_to_string(log_path(machine.path())).unwrap();
    let lines: Vec<&str> = text.lines().collect();
    assert_eq!(lines.len(), 2);
    let first: Value = serde_json::from_str(lines[0]).unwrap();
    assert_eq!(first["ts"], "2026-11-22T09:30:00Z");
    assert_eq!(first["event"], "pick");
    let second: Value = serde_json::from_str(lines[1]).unwrap();
    assert_eq!((second["event"].as_str(), second["repo"].is_null()), (Some("dismiss"), true));
    // Bad input writes nothing.
    assert!(log_event_in(machine.path(), "", "../x", None, "a.b", LogEvent::Pick, 0).is_err());
    assert!(log_event_in(machine.path(), "", "video", Some("a b"), "a.b", LogEvent::Pick, 0).is_err());
    assert!(log_event_in(machine.path(), "", "video", None, "BAD", LogEvent::Pick, 0).is_err());
    assert_eq!(fs::read_to_string(log_path(machine.path())).unwrap().lines().count(), 2);
}

#[tokio::test]
async fn the_real_station_answers_board_fill_and_match() {
    let Ok(kun) = kun_dir() else { return };
    let Some(home) = dirs::home_dir() else { return };
    if !kun.join(SCRIPT).is_file() {
        eprintln!("skipped: no station script at {}", kun.display());
        return;
    }
    let run = |args: Vec<String>, t: Duration| run_station_in(&kun, &home, args, t);
    let out = match run(board_args("video", Some("hogwarts"), "", None, &nofocus()).unwrap(), BOARD_TIMEOUT).await {
        Ok(o) => o,
        Err(e) if e.contains("node was not found") => return,
        Err(e) => panic!("{e}"),
    };
    let board = parse_board(&out, "video", Some("hogwarts"));
    assert!(board.error.is_none(), "{:?}", board.error);
    assert!(!board.options.is_empty() && board.options.len() <= MAX_OPTIONS);
    let first = &board.options[0];
    // A tap: fill the option with its own slots.
    let args = fill_args("video", &first.id, Some("hogwarts"), "", &first.set, &nofocus()).unwrap();
    let filled = parse_fill(&run(args, FILL_TIMEOUT).await.unwrap()).unwrap();
    assert!(filled.prompt.contains("## Task"), "{}", filled.prompt);
    // Typed text: the switch.
    let args = match_args("video", "plan an intro film", Some("hogwarts"), &nofocus()).unwrap().unwrap();
    let m = parse_match(&run(args, MATCH_TIMEOUT).await.unwrap());
    assert!(m.confidence.is_finite());
}

#[test]
fn run_line_carries_the_clock_as_iso_times() {
    let c = RunClock {
        tap: Some(1_763_800_000_000),
        send: Some(1_763_800_002_500),
        ask: Some(1_763_800_002_520),
        setup: Some(1_763_800_002_700),
        spawn: Some(1_763_800_002_710),
        first_event: Some(1_763_800_006_000),
        first_word: Some(1_763_800_007_500),
        done: Some(1_763_800_031_999),
    };
    let line = run_line("abdout", "video", Some("hogwarts"), Some("video.film.plan"), true, &c);
    let v: serde_json::Value = serde_json::from_str(&line).unwrap();
    assert_eq!(v["event"], "run");
    assert_eq!(v["id"], "video.film.plan");
    assert_eq!(v["t_tap"], "2025-11-22T08:26:40.000Z");
    assert_eq!(v["t_send"], "2025-11-22T08:26:42.500Z");
    assert_eq!(v["t_first_word"], "2025-11-22T08:26:47.500Z");
    assert_eq!(v["t_done"], "2025-11-22T08:27:11.999Z");
    assert_eq!(v["ts"], v["t_done"]);
    assert_eq!(v["ok"], true);
    // A run typed by hand has no tap; the point is null, never made up.
    let hand = run_line("", "video", None, None, false, &RunClock { send: Some(1), done: Some(2), ..RunClock::default() });
    let h: serde_json::Value = serde_json::from_str(&hand).unwrap();
    assert!(h["t_tap"].is_null() && h["id"].is_null() && h["repo"].is_null());
    assert_eq!(h["ok"], false);
}

#[test]
fn iso_with_milliseconds_pads_them() {
    assert_eq!(iso_utc_ms(0), "1970-01-01T00:00:00.000Z");
    assert_eq!(iso_utc_ms(1_005), "1970-01-01T00:00:01.005Z");
}

#[test]
fn settings_compose_stage_args_are_exact() {
    assert_eq!(settings_args("video", None, None).unwrap(), ["settings", "--dept", "video", "--all", "--sources", "video-queue,video-tools,team-jobs", "--json"]);
    assert_eq!(
        settings_args("video", Some("hogwarts"), Some("f-1")).unwrap(),
        ["settings", "--dept", "video", "--repo", "hogwarts", "--project", "f-1", "--all", "--sources", "video-queue,video-tools,team-jobs", "--json"]
    );
    // An empty project is no project.
    assert_eq!(settings_args("video", Some(""), Some("")).unwrap(), ["settings", "--dept", "video", "--all", "--sources", "video-queue,video-tools,team-jobs", "--json"]);
    assert_eq!(settings_args_plain("video", None, None).unwrap(), ["settings", "--dept", "video", "--json"]);
    assert_eq!(
        compose_args("video", Some("mkan"), Some("f-1"), None, &set(&[("ratio", "9:16"), ("captions", "burned in"), ("length", "2:00 + b")])).unwrap(),
        [
            "compose", "--dept", "video", "--repo", "mkan", "--project", "f-1", "--set", "captions=burned in",
            "--set", "length=2:00 + b", "--set", "ratio=9:16", "--json"
        ]
    );
    assert_eq!(
        stage_args("video", "f-1", "visual").unwrap(),
        ["stage", "visual", "--dept", "video", "--project", "f-1", "--json"]
    );
}

#[test]
fn settings_compose_stage_args_refuse_bad_input() {
    let none = BTreeMap::new();
    assert!(matches!(settings_args("../x", None, None), Err(PackError::BadName)));
    assert!(matches!(compose_args("a b", None, None, None, &none), Err(PackError::BadName)));
    assert!(matches!(stage_args("../x", "f-1", "edit"), Err(PackError::BadName)));
    assert!(settings_args("video", None, Some("../x")).is_err());
    assert!(compose_args("video", None, Some("-rf"), None, &none).is_err());
    assert!(stage_args("video", "a b", "edit").is_err());
    assert!(stage_args("video", "", "edit").is_err());
    assert!(stage_args("video", "f-1", "publishing").is_err());
    assert!(stage_args("video", "f-1", "--json").is_err());
    assert!(compose_args("video", None, None, None, &set(&[("Bad Key", "x")])).is_err());
    assert!(compose_args("video", None, None, None, &set(&[("ratio", "a\nb")])).is_err());
    assert_eq!(STAGE_KEYS.len(), 14);
}

#[test]
fn a_station_error_object_becomes_an_error() {
    assert!(matches!(object_of(r#"{"error":"no settings"}"#), Err(PackError::Station(m)) if m == "no settings"));
    assert_eq!(object_of("noise\n{\"dept\":\"video\"}").unwrap()["dept"], "video");
    assert!(object_of("[1]").is_err());
    assert!(object_of("nothing").is_err());
}

const SPRINT_BOARD: &str = r#"{
  "department": "sales", "repo": null,
  "sprint": {"number": 3, "title": "Sprint 3", "start": "2026-12-06", "end": "2026-12-19",
    "goal": {"en": "Money in", "ar": "دخل"},
    "tasks": [
      {"id": "s3-sales-1", "title": "Follow up", "formula": "sales.followup.today", "issue": null, "owner": null, "points": 2, "due": null, "state": null},
      {"id": "s3-sales-2", "title": "Quote", "formula": "BAD ID", "issue": "databayt/kun#9", "owner": "ali", "points": 3.0, "due": "2026-12-08", "state": "in-progress"},
      {"id": "s3-sales-3", "points": "x"},
      "not an object",
      {"id": "s3-sales-4", "title": "Odd points", "points": "x"}
    ]},
  "options": [
    {"role":"next","id":"sales.followup.today","label_en":"Who","label_ar":"من","data":"private","route":"plan","record":"none","score":7,"why":[],"set":{}},
    {"role":"start","id":"sales.quote.school","label_en":"Quote","label_ar":"عرض","data":"cloud","route":"do","record":"none","score":5,"why":[],"set":{}},
    {"role":"start","id":"sales.leads.find","label_en":"Leads","label_ar":"عملاء","data":"own","record":"none","score":4,"why":[],"set":{}}
  ]
}"#;

#[test]
fn a_board_carries_its_sprint_and_the_data_class() {
    let b = parse_board(SPRINT_BOARD, "sales", None);
    let s = b.sprint.expect("sprint");
    assert_eq!((s.number, s.title.as_str(), s.start.as_str(), s.end.as_str()), (3, "Sprint 3", "2026-12-06", "2026-12-19"));
    assert_eq!((s.goal.en.as_str(), s.goal.ar.as_str()), ("Money in", "دخل"));
    // The task without a title and the non-object are skipped; the odd points become none.
    let ids: Vec<_> = s.tasks.iter().map(|t| t.id.as_str()).collect();
    assert_eq!(ids, ["s3-sales-1", "s3-sales-2", "s3-sales-4"]);
    assert_eq!(s.tasks[0].formula.as_deref(), Some("sales.followup.today"));
    assert_eq!(s.tasks[0].points, Some(2));
    let second = &s.tasks[1];
    assert_eq!((second.formula.as_deref(), second.points), (None, Some(3)));
    assert_eq!((second.issue.as_deref(), second.owner.as_deref()), (Some("databayt/kun#9"), Some("ali")));
    assert_eq!((second.due.as_deref(), second.state.as_deref()), (Some("2026-12-08"), Some("in-progress")));
    assert_eq!(s.tasks[2].points, None);
    // Only "private" and "own" survive as a data class.
    let data: Vec<_> = b.options.iter().map(|o| o.data.as_deref()).collect();
    assert_eq!(data, [Some("private"), None, Some("own")]);
}

#[test]
fn a_board_without_sprint_or_data_parses_as_before() {
    let b = parse_board(BOARD, "video", Some("hogwarts"));
    assert_eq!((b.options.len(), b.sprint), (3, None));
    assert!(b.options.iter().all(|o| o.data.is_none()));
}

#[test]
fn a_malformed_sprint_is_none_and_never_an_error() {
    for bad in [
        r#""sprint": 3"#,
        r#""sprint": null"#,
        r#""sprint": []"#,
        r#""sprint": {"title": "S", "tasks": []}"#,
        r#""sprint": {"number": "three", "title": "S"}"#,
        r#""sprint": {"number": 3}"#,
    ] {
        let b = parse_board(&format!(r#"{{"options":[{{"id":"a.b"}}],{bad}}}"#), "sales", None);
        assert_eq!((b.sprint, b.error, b.options.len()), (None, None, 1), "{bad}");
    }
    // A sprint with no tasks array is still a sprint.
    let b = parse_board(r#"{"options":[],"sprint":{"number":4,"title":"S4"}}"#, "sales", None);
    assert_eq!(b.sprint.map(|s| (s.number, s.tasks.len())), Some((4, 0)));
}

#[test]
fn a_fill_keeps_a_known_data_class_only() {
    let f = parse_fill(r#"{"id":"sales.quote.school","prompt":"p","data":"private"}"#).unwrap();
    assert_eq!(f.data.as_deref(), Some("private"));
    let f = parse_fill(r#"{"id":"a.b","prompt":"p","data":"own"}"#).unwrap();
    assert_eq!(f.data.as_deref(), Some("own"));
    for bad in [r#","data":"cloud""#, r#","data":3"#, r#","data":null"#, ""] {
        let f = parse_fill(&format!(r#"{{"id":"a.b","prompt":"p"{bad}}}"#)).unwrap();
        assert_eq!(f.data, None, "{bad}");
    }
}

#[test]
fn plan_args_are_exact_and_refuse_bad_input() {
    assert_eq!(plan_args("sales", "sales.quote.school", None).unwrap(), ["plan", "sales.quote.school", "--dept", "sales", "--json"]);
    assert_eq!(
        plan_args("sales", "sales.quote.school", Some("hogwarts")).unwrap(),
        ["plan", "sales.quote.school", "--dept", "sales", "--repo", "hogwarts", "--json"]
    );
    assert_eq!(plan_args("sales", "a.b", Some("")).unwrap(), ["plan", "a.b", "--dept", "sales", "--json"]);
    assert!(plan_args("sales", "../x", None).is_err());
    assert!(plan_args("sales", "--json", None).is_err());
    assert!(plan_args("sales", "", None).is_err());
    assert!(matches!(plan_args("../x", "a.b", None), Err(PackError::BadName)));
    assert!(matches!(plan_args("sales", "a.b", Some("a b")), Err(PackError::BadRepo(_))));
}

#[test]
fn focus_flags_go_per_verb_and_only_when_valid() {
    let f = focus("web", "admission", "databayt/hogwarts#485", "Fix the \n admission  form", "bug, p1");
    let board = board_args("tech", Some("hogwarts"), "", None, &f).unwrap();
    assert_eq!(
        board,
        [
            "board", "--dept", "tech", "--repo", "hogwarts", "--sub", "web", "--block", "admission", "--issue",
            "databayt/hogwarts#485", "--issue-title", "Fix the admission form", "--issue-labels", "bug, p1", "--json"
        ]
    );
    let m = match_args("tech", "fix it", Some("hogwarts"), &f).unwrap().unwrap();
    assert_eq!(m, ["match", "fix it", "--dept", "tech", "--repo", "hogwarts", "--sub", "web", "--block", "admission", "--json"]);
    let fill = fill_args("tech", "tech.fix.bug", Some("hogwarts"), "", &set(&[]), &f).unwrap();
    assert_eq!(
        fill,
        ["fill", "tech.fix.bug", "--dept", "tech", "--repo", "hogwarts", "--sub", "web", "--block", "admission", "--issue", "databayt/hogwarts#485", "--json"]
    );
    // Empty or invalid parts are left out; the issue's title and labels need a valid issue; no flag can be read from text.
    let bad = focus("", "a b", "hogwarts#485", "--title", "x");
    assert_eq!(board_args("tech", None, "", None, &bad).unwrap(), ["board", "--dept", "tech", "--json"]);
    let dashed = focus("", "", "databayt/kun#7", "--force go", "-x");
    let a = board_args("tech", None, "", None, &dashed).unwrap();
    assert!(a.windows(2).any(|w| w == ["--issue-title", "force go"]) && a.windows(2).any(|w| w == ["--issue-labels", "x"]));
    assert!(valid_issue_ref("databayt/kun#7") && !valid_issue_ref("databayt/kun#") && !valid_issue_ref("other/kun#7") && !valid_issue_ref("databayt/../x#1"));
    let long = focus("", "", "databayt/kun#7", &"t".repeat(900), "");
    let a = board_args("tech", None, "", None, &long).unwrap();
    assert_eq!(a[a.iter().position(|x| x == "--issue-title").unwrap() + 1].chars().count(), 200);
}

#[test]
fn board_options_carry_their_kind_and_quick_prompt() {
    let b = parse_board(
        r#"{"options":[
          {"id":"tech.fix.bug","kind":"formula","prompt":"ignored","label_en":"Fix"},
          {"id":"tech.quick.audit","kind":"quick","prompt":"  Audit the block  ","label_en":"Audit"},
          {"id":"tech.quick.empty","kind":"quick","prompt":" ","label_en":"Empty"},
          {"id":"tech.old","label_en":"Old kun"}
        ]}"#,
        "tech",
        None,
    );
    let got: Vec<_> = b.options.iter().map(|o| (o.id.as_str(), o.kind.as_str(), o.prompt.as_deref())).collect();
    assert_eq!(
        got,
        [("tech.fix.bug", "formula", None), ("tech.quick.audit", "quick", Some("Audit the block")), ("tech.old", "formula", None)]
    );
}

#[test]
fn a_task_with_no_private_flag_reads_as_private() {
    let b = parse_board(
        r#"{"options":[],"sprint":{"number":4,"title":"S4","tasks":[
          {"id":"a","title":"old kun"},
          {"id":"b","title":"open","private":false},
          {"id":"c","title":"closed","private":true},
          {"id":"d","title":"odd","private":"false"}
        ]}}"#,
        "sales",
        None,
    );
    let flags: Vec<_> = b.sprint.expect("sprint").tasks.iter().map(|t| t.private).collect();
    assert_eq!(flags, [true, false, true, true]);
    // The typed struct fails safe too, wherever it is read from JSON.
    let t: SprintTask = serde_json::from_str(r#"{"id":"a","title":"t","formula":null,"issue":null,"owner":null,"points":null,"due":null,"state":null}"#).unwrap();
    assert!(t.private);
}

#[test]
fn compose_sends_the_sub_on_screen_and_nothing_for_all() {
    let none = BTreeMap::new();
    let a = compose_args("marketing", Some("hogwarts"), None, Some("social"), &none).unwrap();
    assert!(a.windows(2).any(|w| w == ["--sub", "social"]));
    assert!(!compose_args("marketing", None, None, Some(""), &none).unwrap().contains(&"--sub".to_owned()));
    assert!(compose_args("marketing", None, None, Some("bad sub"), &none).is_err());
}

/// The sentence that was met with "how many students?", through this computer's own kun.
#[tokio::test]
#[ignore = "runs kun's station from the checkout on this computer"]
async fn the_real_station_gets_the_details_the_sentence_gave() {
    let m = match_text("tech", "quote a price for a school with 300 students, one line, change nothing", None, &StationFocus::default()).await;
    assert_eq!((m.id.as_deref(), m.dept.as_deref(), m.set.get("students").map(String::as_str)), (Some("sales.quote.school"), Some("sales"), Some("300")), "{m:?}");
}
