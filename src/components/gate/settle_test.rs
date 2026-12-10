use super::{
    settle::{category_of, plain_gate, plain_task, settle_task},
    testkit::{self, CATEGORIES, gate_of, json, parity_task, same, task_of},
};

#[test]
fn a_settled_task_is_the_page_task_for_every_recorded_case() {
    let cases = json(include_str!("settle.fixture.json"));
    let cases = cases.as_array().unwrap();
    assert!(cases.len() > 100);
    let mut bless = testkit::Bless::new("settle");
    for c in cases {
        let g = &c["gate"];
        let task = settle_task(task_of(&parity_task(&c["task"])), g["raw"].as_str().unwrap(), g["corrected"].as_str().unwrap(), g["dept"].as_str(), g["usedDept"].as_str().unwrap());
        let got = serde_json::to_value(&task).unwrap();
        if bless.keep(got.clone(), same(&got, &c["out"])) {
            continue;
        }
        assert!(same(&got, &c["out"]), "{c}");
    }
    bless.write();
}

#[test]
fn a_category_is_found_by_its_id_and_a_missing_one_is_none() {
    let mut task = task_of(&json(r#"{"category":{"id":"debugging","version":2}}"#));
    let found = category_of(&task, &CATEGORIES).expect("debugging is in the file");
    assert!(!found.deliverable.is_empty() || !found.acceptance.is_empty());
    task.category = None;
    assert!(category_of(&task, &CATEGORIES).is_none());
    assert!(category_of(&task_of(&json(r#"{"category":{"id":"nope","version":1}}"#)), &CATEGORIES).is_none());
    assert!(category_of(&task_of(&json(r#"{"category":{"id":"debugging","version":1}}"#)), &json(r#"{"categories":"x"}"#)).is_none());
}

#[test]
fn an_unread_text_is_the_plain_words_with_the_selected_department() {
    let g = plain_gate("raw words", "corrected", "voice", "tech", Some(""));
    assert_eq!((g.dept.as_deref(), g.used_dept.as_str(), g.work_repo.as_deref(), g.repo.as_deref(), g.loose, g.act), (None, "tech", None, Some(""), false, false));
    let t = plain_task(&g, "id-1", &["a.png".to_owned()]);
    assert_eq!(t.sources.len(), 3);
    assert_eq!((t.department.by, t.formula.by, t.category.is_none(), t.missing.len()), ("selected", "pack", true, 0));
    // the same shape as the recorded gate of a text no department scored
    assert_eq!(gate_of(&json(r#"{"usedDept":"tech"}"#)).used_dept, "tech");
}

#[test]
fn a_task_settled_with_the_gate_it_was_read_with_is_left_as_the_reader_made_it() {
    for c in testkit::PARITY["cases"].as_array().unwrap() {
        let g = &c["gate"];
        let want = serde_json::to_value(task_of(&c["task"])).unwrap();
        let task = settle_task(task_of(&c["task"]), g["raw"].as_str().unwrap(), g["corrected"].as_str().unwrap(), g["dept"].as_str(), g["usedDept"].as_str().unwrap());
        assert!(same(&serde_json::to_value(&task).unwrap(), &want), "{}", g["raw"]);
    }
}

#[test]
fn the_gates_own_department_replaces_a_hand_picked_one_and_back_again() {
    let open = testkit::PARITY["cases"].as_array().unwrap().iter().find(|c| c["gate"]["dept"].is_null() && c["task"]["assumptions"].as_array().unwrap().iter().any(|a| a.as_str().unwrap().contains("picked by hand"))).unwrap();
    let (g, read) = (&open["gate"], task_of(&open["task"]));
    let (raw, corrected) = (g["raw"].as_str().unwrap(), g["corrected"].as_str().unwrap());
    let placed = settle_task(read.clone(), raw, corrected, Some("sales"), "sales");
    assert_eq!((placed.department.id.as_str(), placed.department.by), ("sales", "words"));
    assert!(!placed.assumptions.iter().any(|a| a.contains("picked by hand")));
    let dept = placed.sources.iter().find(|s| s.kind == "department").unwrap();
    assert_eq!((dept.value.as_deref(), dept.authority), (Some("sales"), "inferred"));
    let back = settle_task(placed, raw, corrected, None, g["usedDept"].as_str().unwrap());
    assert!(same(&serde_json::to_value(&back).unwrap(), &serde_json::to_value(&read).unwrap()), "and back again");
    let whole = settle_task(read, &format!("{raw}\n\nReferences"), corrected, None, g["usedDept"].as_str().unwrap());
    assert_eq!((whole.original.as_str(), whole.corrected.as_str()), (format!("{raw}\n\nReferences").as_str(), corrected));
}
