use serde_json::{Value, json};

use super::{LaneTable, apply_route, eligible};
use crate::{
    gate::testkit::{LANES, gate_of, gate_pack, json as parse},
    pack::parse_lanes,
    settings::{LaneEffort, LaneModel, LaneModelName, LaneModels},
};

const CASES: &str = include_str!("lanes.cases.json");

fn table(clear: (usize, usize), lanes: &Value) -> LaneTable {
    LaneTable::parse(&json!({ "clear": { "score": clear.0, "margin": clear.1 }, "lanes": lanes }), &parse_lanes("{}"))
}

fn named<'a>(t: &'a LaneTable, text: &str, dept: &str) -> Option<&'a str> {
    t.classify(text, dept).map(|l| l.id.as_str())
}

/// The labelled cases were written from the lanes' meanings, before the table's triggers were read. The numbers are what the
/// shipped table gives them, pinned so that a change to the table or the scoring is seen; they are not a target.
#[test]
fn the_labelled_cases_against_the_shipped_table() {
    let cases = parse(CASES);
    let tally = |dept: &str, say: bool| {
        let (mut right, mut unsure, mut wrong) = (0, 0, 0);
        for c in cases.as_array().unwrap() {
            let (text, want) = (c["text"].as_str().unwrap(), c["lane"].as_str());
            let got = if text.starts_with('/') { None } else { named(&LANES, text, dept) };
            match got {
                g if g == want => right += 1,
                None => unsure += 1,
                Some(_) => wrong += 1,
            }
            if say && got != want {
                println!("want {want:?} got {got:?}: {text}");
            }
        }
        (right, unsure, wrong)
    };
    let (none, tech) = (tally("", false), tally("tech", true));
    println!("right, unsure, wrong of {}: no department {none:?}, tech selected {tech:?}", cases.as_array().unwrap().len());
    assert_eq!(none, (48, 27, 0));
    assert_eq!(tech, (49, 26, 0));
}

/// 30 Dec 2026: "create" alone made the first one a feature to plan, and no account was opened.
#[test]
fn an_account_with_a_service_is_not_a_feature() {
    for dept in ["", "video", "tech"] {
        for text in ["create official elevenlabs account using hi@databayt.org", "please create an account on resend", "sign us up for groq", "انشئ حساب في الخدمة", "افتح حسابا رسميا لنا"] {
            assert_eq!(named(&LANES, text, dept), Some("account"), "{dept}: {text}");
        }
        for text in ["create account page for parents", "add a sign up form to the site", "fix the login of my account"] {
            assert_ne!(named(&LANES, text, dept), Some("account"), "{dept}: {text}");
        }
    }
}

#[test]
fn the_scores_are_the_numbers_the_lane_is_decided_by() {
    let cases = parse(CASES);
    let (mut clear, mut unsure) = (0, 0);
    for dept in ["", "tech", "sales"] {
        for c in cases.as_array().unwrap() {
            let text = c["text"].as_str().unwrap();
            let scores = LANES.scores(text, dept);
            assert_eq!(scores.len(), LANES.lanes.len());
            let mut sorted: Vec<_> = scores.iter().collect();
            sorted.sort_by_key(|s| std::cmp::Reverse(s.score));
            let decided = sorted[0].score >= LANES.clear_score && sorted[0].score - sorted[1].score >= LANES.clear_margin;
            assert_eq!(named(&LANES, text, dept), decided.then_some(sorted[0].id.as_str()), "{text}: {scores:?}");
            if decided { clear += 1 } else { unsure += 1 }
        }
    }
    assert!(clear > 0 && unsure > 0, "both kinds are among the cases: {clear} clear, {unsure} unsure");
}

#[test]
fn a_longer_phrase_weighs_more_and_no_word_counts_twice() {
    let t = table((2, 1), &json!([
        { "id": "operate", "triggers": { "en": ["ship", "ship it"] } },
        { "id": "check", "triggers": { "en": ["check", "is it ready"] } },
    ]));
    assert_eq!(named(&t, "ship it", ""), Some("operate"));
    // Two words against three: the longer phrase is ahead.
    assert_eq!(named(&t, "today ship it, is it ready", ""), Some("check"));
    assert_eq!(named(&t, "ship", ""), None, "one word is under the clear score");
    assert_eq!(named(&t, "today ship ship", ""), None, "a phrase counts once");
}

#[test]
fn a_department_adds_one_only_to_a_lane_that_already_scored() {
    let t = table((2, 1), &json!([
        { "id": "fix", "departments": ["tech"], "triggers": { "en": ["bug"], "ar": ["خطا"] } },
        { "id": "build", "departments": ["tech"], "triggers": { "en": ["build"] } },
    ]));
    assert_eq!(named(&t, "a bug here", "tech"), Some("fix"));
    assert_eq!(named(&t, "a bug here", "sales"), None);
    assert_eq!(named(&t, "في خطأ", "tech"), Some("fix"), "the gate's folding");
    assert_eq!(named(&t, "hello there", "tech"), None, "the department alone names nothing");
    assert_eq!(named(&t, "today build the bug", "tech"), None, "a tie is unsure");
}

#[test]
fn the_word_that_opens_a_request_says_what_it_is() {
    let t = table((2, 1), &json!([
        { "id": "explain", "triggers": { "en": ["explain"], "ar": ["اشرح"] } },
        { "id": "build", "triggers": { "en": ["build"], "ar": ["ابن"] } },
        { "id": "research", "triggers": { "ar": ["ابحث"] } },
    ]));
    assert_eq!(named(&t, "explain how we build the table", ""), Some("explain"));
    assert_eq!(named(&t, "hey, can you please explain the build", ""), Some("explain"));
    assert_eq!(named(&t, "the build is on the page they explain", ""), None, "neither opens it");
    assert_eq!(named(&t, "explain", ""), None, "one word alone is no request yet");
    assert_eq!(named(&t, "لو سمحت اشرح لي الجدول", ""), Some("explain"));
    assert_eq!(named(&t, "ابحثوا عن مدارس جديدة", ""), Some("research"), "an order to several people");
}

#[test]
fn a_missing_or_bad_table_has_no_lanes() {
    for raw in [Value::Null, json!({}), json!({ "lanes": "x" }), json!({ "lanes": [{ "name": {} }] })] {
        let t = LaneTable::parse(&raw, &parse_lanes("{}"));
        assert!(t.is_empty(), "{raw}");
        assert!(t.classify("fix this bug", "tech").is_none());
    }
    let dir = tempfile::tempdir().unwrap();
    assert!(crate::gate::queries::lanes_in(dir.path()).is_empty());
    std::fs::create_dir_all(dir.path().join("departments/_shared")).unwrap();
    std::fs::write(dir.path().join("departments/_shared/intents.json"), "{ not json").unwrap();
    assert!(crate::gate::queries::lanes_in(dir.path()).is_empty());
}

#[test]
fn a_choice_carries_the_engine_lane_and_only_a_route_the_pack_has() {
    let pack = gate_pack("tech");
    let choices = LANES.choices(Some(&pack), &LaneModels::new(), false);
    let of = |id: &str| choices.iter().find(|c| c.id == id).unwrap().clone();
    assert_eq!(choices.len(), 12);
    assert_eq!((of("research").model.as_deref(), of("research").effort.as_deref()), (Some("sonnet"), Some("low")));
    assert_eq!((of("fix").route.as_deref(), of("fix").mode.as_deref()), (Some("do"), Some("auto")));
    assert_eq!((of("fix").en.as_str(), of("fix").ar.as_str()), ("Fix", "إصلاح"));
    assert!(LANES.choices(None, &LaneModels::new(), false).iter().all(|c| c.route.is_none() && c.mode.is_none()));
}

#[test]
fn the_route_never_widens_and_the_persons_pick_stands() {
    let pack = gate_pack("tech");
    let lane = |id: &str| LANES.lanes.iter().find(|l| l.id == id).unwrap();
    let gate = |mode: &str, act: bool| gate_of(&json!({ "raw": "x", "corrected": "x", "usedDept": "tech", "route": mode, "mode": mode, "act": act }));
    let moved = |mut g: crate::intent::read::Gate, id: &str, picked: bool| {
        apply_route(&mut g, lane(id), Some(&pack), picked);
        (g.route.unwrap(), g.mode.unwrap())
    };
    let plan = || ("plan".to_owned(), "plan".to_owned());
    // fix runs in `do` (auto): a plan-mode run is not opened up by it.
    assert_eq!(moved(gate("plan", false), "fix", false), plan());
    // check runs in `plan`: narrowing an auto run is fine, unless the person picked the route or said to act.
    let auto = || {
        let mut g = gate("auto", false);
        g.route = Some("do".to_owned());
        g
    };
    assert_eq!(moved(auto(), "check", false), plan());
    assert_eq!(moved(auto(), "check", true), ("do".to_owned(), "auto".to_owned()));
    let mut acting = auto();
    acting.act = true;
    assert_eq!(moved(acting, "check", false), ("do".to_owned(), "auto".to_owned()));
    // Between two auto routes the lane's one stands.
    assert_eq!(moved(auto(), "ask", false), ("quick".to_owned(), "auto".to_owned()));
}

#[test]
fn a_formula_a_filled_one_and_a_command_have_no_lane() {
    let gate = gate_of(&json!({ "raw": "fix it", "corrected": "fix it" }));
    assert!(eligible("fix it", &gate));
    assert!(!eligible("/fix it", &gate));
    assert!(!eligible("## Task\nfix it\n\n## Context\n- x", &gate));
    let mut formula = gate.clone();
    formula.formula = Some("tech.fix".to_owned());
    assert!(!eligible("fix it", &formula));
}

#[test]
fn a_good_table_is_read_with_the_engine_lanes_beside_it() {
    let kun = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(kun.path().join("departments/_shared")).unwrap();
    std::fs::create_dir_all(kun.path().join(".claude")).unwrap();
    std::fs::write(kun.path().join("departments/_shared/intents.json"), include_str!("intents.fixture.json")).unwrap();
    std::fs::write(kun.path().join(".claude/engine.json"), r#"{"lanes":{"research":{"model":"sonnet","effort":"low"}}}"#).unwrap();
    let t = crate::gate::queries::lanes_in(kun.path());
    let ask = t.choices(None, &LaneModels::new(), false).into_iter().find(|c| c.id == "ask").unwrap();
    assert_eq!((t.lanes.len(), ask.model.as_deref(), ask.effort.as_deref()), (12, Some("sonnet"), Some("low")));
}

#[test]
fn what_the_person_chose_for_a_lane_stands_over_kuns_and_only_there() {
    let plain = LANES.choices(None, &LaneModels::new(), false);
    let own = LaneModels::from([
        ("fix".to_owned(), LaneModel { model: Some(LaneModelName::Sonnet), effort: Some(LaneEffort::Low) }),
        ("ask".to_owned(), LaneModel { model: None, effort: Some(LaneEffort::High) }),
        ("no-such-lane".to_owned(), LaneModel { model: Some(LaneModelName::Haiku), effort: None }),
    ]);
    let mine = LANES.choices(None, &own, false);
    assert_eq!(mine.len(), plain.len());
    for (a, b) in plain.iter().zip(&mine) {
        match b.id.as_str() {
            "fix" => assert_eq!((b.model.as_deref(), b.effort.as_deref()), (Some("sonnet"), Some("low"))),
            "ask" => assert_eq!((b.model.as_deref(), b.effort.as_deref()), (a.model.as_deref(), Some("high"))),
            _ => assert_eq!(a, b),
        }
    }
}
