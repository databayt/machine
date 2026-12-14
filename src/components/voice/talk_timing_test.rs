use serde_json::json;

use super::*;

const EXAMPLE: &str = r#"data: {"type":"timing","ms":{"auth":41,"brief":3,"notes":182,"ledger":96,"model":640,"total":905},"brief":"memory","notes":"hit","tokens":{"in":3120,"read":0,"write":0}}"#;

fn t(line: &str) -> Option<KunTiming> {
    match super::super::parse_line(line)? {
        super::super::Wire::Timing(t) => Some(t),
        other => panic!("not a timing: {other:?}"),
    }
}

#[test]
fn the_example_of_the_wire_parses() {
    let got = t(EXAMPLE).unwrap();
    assert_eq!((got.auth, got.brief, got.notes, got.ledger, got.model, got.total), (Some(41), Some(3), Some(182), Some(96), Some(640), Some(905)));
    assert_eq!((got.from.as_deref(), got.found.as_deref()), (Some("memory"), Some("hit")));
    assert_eq!((got.tin, got.read, got.write), (Some(3120), Some(0), Some(0)));
}

#[test]
fn a_missing_field_is_absent_not_zero() {
    let got = t(r#"data: {"type":"timing","ms":{"total":900},"notes":"off"}"#).unwrap();
    assert_eq!((got.total, got.auth, got.model, got.tin), (Some(900), None, None, None));
    assert_eq!((got.from, got.found.as_deref()), (None, Some("off")));
}

#[test]
fn a_wrong_type_or_an_unknown_word_is_absent() {
    let got = t(r#"data: {"type":"timing","ms":{"auth":"41","brief":-3,"notes":1.5,"ledger":null,"model":7,"total":[1]},"brief":"somewhere else","notes":3,"tokens":"many"}"#).unwrap();
    assert_eq!(got, KunTiming { model: Some(7), ..KunTiming::default() });
}

#[test]
fn a_timing_with_nothing_usable_is_ignored() {
    for line in [r#"data: {"type":"timing"}"#, r#"data: {"type":"timing","ms":5,"tokens":[]}"#, r#"data: {"type":"timing","brief":"x"}"#] {
        assert_eq!(super::super::parse_line(line), None, "{line}");
    }
}

#[test]
fn unknown_extra_fields_are_ignored_and_a_huge_number_saturates() {
    let got = parse(&json!({"type":"timing","ms":{"total":99_999_999_999_u64,"extra":1},"future":{"a":1}})).unwrap();
    assert_eq!(got, KunTiming { total: Some(u32::MAX), ..KunTiming::default() });
}

#[test]
fn the_instance_that_answered_is_kept_as_a_count_and_seconds() {
    let got = t(r#"data: {"type":"timing","ms":{"total":900},"inst":{"n":1,"age":0}}"#).unwrap();
    assert_eq!((got.n, got.age), (Some(1), Some(0)));
    let got = t(r#"data: {"type":"timing","ms":{"total":900},"inst":{"n":37,"age":125900}}"#).unwrap();
    assert_eq!((got.n, got.age), (Some(37), Some(125)));
    // An older kun says nothing about it.
    let got = t(r#"data: {"type":"timing","ms":{"total":900}}"#).unwrap();
    assert_eq!((got.n, got.age), (None, None));
    // On its own it is still a timing worth keeping.
    assert!(t(r#"data: {"type":"timing","inst":{"n":2,"age":10}}"#).is_some());
}
