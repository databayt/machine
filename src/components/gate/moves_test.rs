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
    let v = with_moves(Vocab::default(), &path);
    assert_eq!((v.phrases.len(), v.phrases[0].dept.as_str(), v.misroutes[0].from.as_str()), (1, "marketing", "tech"));
    say("marketing", "tech");
    assert_eq!(with_moves(Vocab::default(), &path), Vocab::default());
    for i in 0..(KEEP + 5) {
        keep(&path, moved(&format!("sentence number {i}"), "tech", "sales").unwrap()).unwrap();
    }
    assert_eq!(read(&path).len(), KEEP);
    fs::write(&path, "half a li").unwrap();
    assert_eq!(with_moves(Vocab::default(), &path), Vocab::default(), "a damaged file teaches nothing");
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
    let read = |v: &Vocab, text: &str| engine.run_gate(&engine.fold_vocab(v), &GateInput { raw: text, source: "typed", selected_dept: "tech", repo: None, hidden: &[] }).used_dept;
    let dir = std::env::temp_dir().join(format!("kun-moves-read-{}", std::process::id()));
    let path = path_in(&dir);
    let words = "fix the bug on the page schools see";
    assert_eq!(read(&Vocab::default(), words), "tech");
    keep(&path, moved(words, "tech", "sales").unwrap()).unwrap();
    let taught = with_moves(Vocab::default(), &path);
    assert_eq!(read(&taught, "Fix the bug on the page schools see!"), "sales");
    assert_eq!(read(&taught, "fix the bug on the login page"), "tech", "other words are read as before");
    let _ = fs::remove_dir_all(&dir);
}
