use super::*;

#[test]
fn only_a_sentence_and_two_department_names_make_a_correction() {
    assert_eq!(moved("  follow up \n the schools ", "tech", "sales").unwrap(), Move { text: "follow up the schools".into(), from: "tech".into(), to: "sales".into() });
    assert!(moved("hello", "tech", "sales").is_err());
    assert!(moved(&"word ".repeat(100), "tech", "sales").is_err());
    assert!(moved("follow up", "tech", "../x").is_err() && moved("follow up", "", "sales").is_err());
}

#[test]
fn the_last_word_on_a_sentence_stands_and_moving_it_back_forgets_it() {
    let dir = std::env::temp_dir().join(format!("kun-moves-{}", std::process::id()));
    let path = path_in(&dir);
    let say = |from: &str, to: &str| keep(&path, moved("follow up the schools", from, to).unwrap()).unwrap();
    say("tech", "sales");
    say("sales", "marketing");
    assert_eq!(taught(&path), Taught::from([(words_of("follow up the schools"), "marketing".to_owned())]));
    assert_eq!(read(&path)[0].from, "tech", "where it was first read is what moving it back means");
    say("marketing", "tech");
    assert!(taught(&path).is_empty());
    for i in 0..(KEEP + 5) {
        keep(&path, moved(&format!("sentence number {i}"), "tech", "sales").unwrap()).unwrap();
    }
    assert_eq!(read(&path).len(), KEEP);
    fs::write(&path, "half a li").unwrap();
    assert!(taught(&path).is_empty(), "a damaged file teaches nothing");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn a_corrected_sentence_is_read_where_the_person_put_it() {
    use crate::intent::read::{Engine, GateInput};
    let packs: Vec<crate::intent::read::Pack> = serde_json::from_value(serde_json::json!([
        { "department": "tech", "keywords": { "en": ["fix", "page", "bug"], "ar": [] }, "items": [], "repos": [], "routes": [], "default_route": null, "lead": "tech", "formulas": [], "sub_rules": [] },
        { "department": "sales", "keywords": { "en": ["price"], "ar": [] }, "items": [], "repos": [], "routes": [], "default_route": null, "lead": "sales", "formulas": [], "sub_rules": [] }
    ]))
    .unwrap();
    let engine = Engine::new(&packs, &serde_json::json!({ "categories": [] }), &[]);
    let dir = std::env::temp_dir().join(format!("kun-moves-read-{}", std::process::id()));
    let path = path_in(&dir);
    let read = |text: &str| {
        let mut v = engine.fold_vocab(&crate::gate::vocab::Vocab::default());
        v.taught = taught(&path);
        engine.run_gate(&v, &GateInput { raw: text, source: "typed", selected_dept: "tech", repo: None, hidden: &[] })
    };
    assert_eq!(read("fix the bug on the page").used_dept, "tech");
    keep(&path, moved("fix the bug on the page", "tech", "sales").unwrap()).unwrap();
    let moved_gate = read("Fix the bug, on the page!");
    assert_eq!((moved_gate.used_dept.as_str(), moved_gate.why.as_slice()), ("sales", &["taught".to_owned()][..]), "and its words are not repeated in what is kept of a send");
    for other in ["fix the bug on the login page", "the login is broken, fix the bug on the page", "fix the bug"] {
        assert_eq!(read(other).used_dept, "tech", "{other}");
    }
    let _ = fs::remove_dir_all(&dir);
}
