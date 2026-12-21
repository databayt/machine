use super::*;
use crate::intent::formulas::parse_slots;

/// The head of kun's own `sales.quote.school`, whose slots carry no question of their own.
const QUOTE: &str = r#"---
{
  "id": "sales.quote.school",
  "slots": {
    "students": { "ask": "the number of students the school has, e.g. 250" },
    "market": { "choice": ["sa", "ae"], "default": "sa" },
    "amount": { "ask": "the amount that arrived, in SAR" }
  },
  "triggers": { "en": ["quote a school"], "ar": ["كم السعر لمدرسة"] }
}
---
"#;

#[test]
fn the_sentence_that_was_asked_again_now_answers() {
    let (_, formula) = parse_slots(QUOTE).unwrap();
    let got = in_formula(&formula, "quote a price for a school with 300 students, one line, change nothing");
    assert_eq!(got, BTreeMap::from([("students".to_owned(), "300".to_owned())]));
    assert!(in_formula(&formula, "quote a school").is_empty());
}

#[test]
fn a_figure_counts_only_beside_its_noun() {
    let n = |t: &str| count_in(t, "students");
    for (text, want) in [
        ("a school with 1,200 students", "1200"),
        ("students: 300", "300"),
        ("one school, 1 student", "1"),
        ("كم السعر لمدرسة فيها ٣٠٠ طالب", "300"),
        ("عرض سعر، عدد الطلاب: ٤٥٠", "450"),
        ("300 students in 3 schools, 300 students", "300"),
    ] {
        assert_eq!(n(text).as_deref(), Some(want), "{text}");
    }
    for text in ["quote a school for grade 5", "grade 5 students", "3 schools", "school K7510 students", "the students 2 teachers", "300 students or 400 students", "طلاب الصف ٥ طلاب", ""] {
        assert_eq!(n(text), None, "{text}");
    }
}

#[test]
fn only_a_count_is_read_from_a_sentence() {
    assert_eq!(counted("the number of students the school has, e.g. 250").as_deref(), Some("students"));
    assert_eq!(counted("the batch number, for stopWave"), None);
    assert_eq!(counted("the amount that arrived, in SAR"), None);
}
