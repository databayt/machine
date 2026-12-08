use serde_json::{Value, json};

use super::*;

fn golden() -> Value {
    serde_json::from_str(include_str!("golden.json")).unwrap()
}

#[test]
fn the_departments_are_kuns_in_the_benchs_order() {
    let g = golden();
    let want: Vec<(&str, &str, Vec<&str>)> = g["depts"]
        .as_array()
        .unwrap()
        .iter()
        .map(|d| (d["name"].as_str().unwrap(), d["description"].as_str().unwrap(), d["keywords"].as_array().unwrap().iter().map(|k| k.as_str().unwrap()).collect()))
        .collect();
    let have: Vec<(&str, &str, Vec<&str>)> = DEPTS.iter().map(|d| (d.name, d.description, d.words.to_vec())).collect();
    assert_eq!(have, want);
    for d in &DEPTS {
        assert!(crate::front::DEPARTMENTS.contains(&d.name), "{} is one of the eight", d.name);
    }
}

#[test]
fn the_decide_prompt_and_schema_are_kuns_byte_for_byte() {
    let g = golden();
    let cases = g["decide"].as_array().unwrap();
    assert_eq!(cases.len(), 10);
    for c in cases {
        let text = c["text"].as_str().unwrap();
        let dept = c["dept"].as_str();
        assert_eq!(Value::Array(decide_messages(text, dept)), c["messages"], "messages for {dept:?}");
        assert_eq!(decide_schema(dept), c["schema"], "schema for {dept:?}");
    }
}

#[test]
fn the_decision_check_is_kuns() {
    let g = golden();
    let cases = g["decision"].as_array().unwrap();
    assert_eq!(cases.len(), 15);
    for c in cases {
        let got = check_decision(&c["value"], c["dept"].as_str());
        match (&got, &c["want"]) {
            (None, Value::Null) => {}
            (Some(d), want) => assert_eq!(&json!({ "kind": d.kind, "dept": d.dept, "route": d.route, "reply": d.reply }), want, "for {}", c["value"]),
            (None, want) => panic!("{} should be {want}", c["value"]),
        }
    }
}

#[test]
fn text_is_cut_in_utf16_units_and_never_inside_a_pair() {
    assert_eq!(slice16(&"x".repeat(7000), 6000).len(), 6000);
    let s = format!("{}😀", "x".repeat(5999));
    assert_eq!(slice16(&s, 6000), "x".repeat(5999), "the pair would be cut in two");
    assert_eq!(slice16(&format!("{}😀", "x".repeat(5998)), 6000).chars().count(), 5999);
    assert_eq!(slice16("مرحبا", 6000), "مرحبا");
}
