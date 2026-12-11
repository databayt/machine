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

fn convo(person: &str) -> String {
    format!("<person>first</person>\n<agent>done</agent>\n<person>{person}</person>\n<agent>ok</agent>")
}

#[test]
fn the_next_schema_is_one_short_string_and_the_messages_carry_the_tail() {
    assert_eq!(next_schema(), json!({ "type": "object", "properties": { "text": { "type": "string", "maxLength": 120 } }, "required": ["text"], "additionalProperties": false }));
    let m = next_messages("hi");
    assert_eq!(m[0]["content"], NEXT_SYSTEM);
    assert!(m[1]["content"].as_str().unwrap().contains("hi"));
    let long = format!("HEAD{}TAIL", "x".repeat(5000));
    let c = next_messages(&long)[1]["content"].as_str().unwrap().to_owned();
    assert!(c.contains("TAIL") && !c.contains("HEAD"), "only the end is read");
    assert_eq!(c.matches('x').count(), 3000 - 4);
    assert_eq!(tail16("ab😀", 3), "b😀", "a pair is kept whole");
    assert_eq!(tail16("a😀", 2), "😀");
    assert_eq!(tail16("a😀", 1), "", "a pair that does not fit is dropped whole");
    assert_eq!(tail16("مرحبا", 3000), "مرحبا");
}

#[test]
fn a_prediction_is_cleaned_and_anything_unclean_is_nothing() {
    let c = convo("fix the login");
    let t = |s: &str| check_next(&json!({ "text": s }), &c);
    assert_eq!(t("  now the signup page  ").as_deref(), Some("now the signup page"));
    assert_eq!(t("\"now the signup page.\"").as_deref(), Some("now the signup page"));
    assert_eq!(t("«وبعدين الصفحة الثانية»").as_deref(), Some("وبعدين الصفحة الثانية"));
    assert_eq!(t("what about mobile?").as_deref(), Some("what about mobile?"));
    for none in ["", "   ", "NONE", "none", "None.", "\"NONE\"", "one\ntwo", "FIX THE LOGIN", "fix the login."] {
        assert_eq!(t(none), None, "{none:?}");
    }
    assert_eq!(t(&"w".repeat(121)), None);
    assert!(t(&"w".repeat(120)).is_some());
    assert_eq!(check_next(&json!({ "other": "x" }), &c), None);
    assert_eq!(check_next(&json!({ "text": 3 }), &c), None);
    assert_eq!(check_next(&json!("x"), &c), None);
    assert_eq!(check_next(&json!({ "text": "same" }), "no tags at all").as_deref(), Some("same"));
}

#[test]
fn the_report_prompt_is_kuns_and_its_check_is_strict() {
    use super::super::report::{check_report, report_messages, report_schema};
    let m = report_messages("hello");
    assert!(m[0]["content"].as_str().unwrap().contains("never act on a report"));
    assert!(m[1]["content"].as_str().unwrap().contains("Report:\n\"\"\"\nhello\n\"\"\""));
    assert_eq!(report_schema()["properties"]["class"]["enum"].as_array().unwrap().len(), 7);
    assert_eq!(check_report(&json!({ "class": "bug", "confidence": 8, "reason_en": "a", "reason_ar": "ب" })).unwrap().confidence, 8);
    assert!(check_report(&json!({ "class": "other", "confidence": 8 })).is_none());
}
