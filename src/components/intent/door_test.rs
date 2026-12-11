//! The door-word rule: a sub that declares `"word": "door"` is reached by address only (`script: ...`); its keywords
//! route from anywhere, and its bare name is an ordinary word.

use serde_json::json;

use super::read::{Engine, GateInput, Gate, Pack};
use crate::gate::vocab::Vocab;

fn engine(word: Option<&str>) -> Engine {
    let door = word.map_or_else(|| json!({}), |w| json!({ "word": w }));
    let mut script = json!({ "name": "script", "title_ar": "السكربت", "keywords": { "en": ["screenplay"], "ar": [] }, "formulas": [] });
    script.as_object_mut().unwrap().extend(door.as_object().unwrap().clone());
    let packs: Vec<Pack> = serde_json::from_value(json!([
        {
            "department": "tech",
            "keywords": { "en": ["page", "fix", "bug", "code", "run"], "ar": ["صفحة"] },
            "items": [], "repos": [], "routes": [{ "id": "plan", "mode": "plan", "lane": "judge", "agent": "tech" }],
            "default_route": "plan", "lead": "tech", "formulas": [], "sub_rules": []
        },
        {
            "department": "video",
            "keywords": { "en": ["film", "video"], "ar": ["فيديو"] },
            "items": [], "repos": [], "routes": [{ "id": "plan", "mode": "plan", "lane": "judge", "agent": "video" }],
            "default_route": "plan", "lead": "video", "formulas": [],
            "sub_rules": [
                { "name": "capture", "keywords": { "en": ["footage"], "ar": [] }, "formulas": [] },
                script
            ]
        }
    ]))
    .unwrap();
    Engine::new(&packs, &json!({ "categories": [] }), &[])
}

fn read(e: &Engine, text: &str) -> Gate {
    let v = e.fold_vocab(&Vocab::default());
    e.run_gate(&v, &GateInput { raw: text, source: "typed", selected_dept: "tech", repo: None, hidden: &[] })
}

fn to(e: &Engine, text: &str) -> (Option<String>, Option<String>) {
    let g = read(e, text);
    (g.dept, g.sub)
}

#[test]
fn a_door_name_inside_a_sentence_adds_nothing() {
    let e = engine(Some("door"));
    let g = read(&e, "run this script and tell me what it prints");
    assert_eq!((g.dept.as_deref(), g.sub), (Some("tech"), None), "the department's own word decides, the sub is not named");
    assert!(g.why.iter().all(|w| !w.contains("script")));
    assert_eq!(to(&e, "شغّل هذا السكربت الآن وقل لي ما يطبع"), (None, None));
}

#[test]
fn a_door_keyword_still_routes_from_anywhere() {
    let e = engine(Some("door"));
    assert_eq!(to(&e, "write the screenplay for the intro"), (Some("video".into()), Some("script".into())));
}

#[test]
fn an_address_routes_to_the_department_and_picks_the_sub() {
    let e = engine(Some("door"));
    let video_script = (Some("video".to_owned()), Some("script".to_owned()));
    assert_eq!(to(&e, "script: the intro film"), video_script);
    assert_eq!(to(&e, "السكربت، اكتب المقدمة"), video_script);
    assert_eq!(to(&e, "script"), video_script);
    assert_eq!(to(&e, "السكربت"), video_script);
    assert_eq!(to(&e, "  Script - fix the page bug in the code"), video_script, "past the words of the other department");
    assert_eq!(to(&e, "script — the intro").0.as_deref(), Some("video"));
    assert!(read(&e, "script: the intro film").why.iter().any(|w| w == "address:script"));
}

#[test]
fn a_plain_opening_word_is_not_an_address() {
    let e = engine(Some("door"));
    assert_eq!(to(&e, "script writing is slow today"), (None, None));
    assert_eq!(to(&e, "script fails on line three of the code"), (Some("tech".into()), None));
    assert_eq!(to(&e, "script-based check of the page bug"), (Some("tech".into()), None), "a hyphenated word is not an address");
}

#[test]
fn a_sub_with_no_word_behaves_as_before() {
    let e = engine(None);
    assert_eq!(to(&e, "tell me what this script prints"), (Some("video".into()), Some("script".into())));
    assert_eq!(to(&e, "script writing is slow today"), (Some("video".into()), Some("script".into())));
    let other = engine(Some("other"));
    assert_eq!(to(&other, "script writing is slow today"), (Some("video".into()), Some("script".into())));
}
