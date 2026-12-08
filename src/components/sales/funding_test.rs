#![allow(clippy::assert_is_empty)]

use super::*;
use std::fs;

use crate::sales::funding_local::chrono_free_now;

const A: &str = "123e4567-e89b-12d3-a456-426614174001";
const B: &str = "123e4567-e89b-12d3-a456-426614174002";
const C: &str = "123e4567-e89b-12d3-a456-426614174003";

fn prog(id: &str, deadline: Option<&str>, in_wave: bool) -> FundingProgram {
    FundingProgram { id: id.to_owned(), name: id.to_owned(), deadline: deadline.map(str::to_owned), in_wave, ..Default::default() }
}

#[test]
fn only_the_six_statuses_pass() {
    for s in FUNDING_STATUSES {
        assert!(check_status(s).is_ok(), "{s}");
    }
    for s in ["ELIGIBLE", "TO_REVIEW", "NOT_ELIGIBLE", "submitted", "", "DROP"] {
        assert!(check_status(s).is_err(), "{s}");
    }
    assert!(check_change("x", "SUBMITTED", None).is_err());
    assert!(check_change(A, "SUBMITTED", Some(&"x".repeat(501))).is_err());
    assert_eq!(check_change(A, "SUBMITTED", Some("  hi ")).unwrap(), Some("hi"));
}

#[test]
fn sort_is_wave_first_then_deadline_with_nulls_last() {
    let mut v = vec![prog(C, None, false), prog(B, Some("2026-12-20T00:00:00Z"), false), prog(A, Some("2026-12-30T00:00:00Z"), true), prog("123e4567-e89b-12d3-a456-426614174004", Some("2026-12-01T00:00:00Z"), true)];
    sort_programs(&mut v);
    let ids: Vec<&str> = v.iter().map(|p| p.id.as_str()).collect();
    assert_eq!(ids, ["123e4567-e89b-12d3-a456-426614174004", A, B, C]);
}

#[test]
fn twenty_rows_read_both_link_shapes() {
    let text = format!(
        r#"{{"data":{{"fundingPrograms":[
        {{"id":"{A}","name":"Solve","programType":"GRANT","status":"ELIGIBLE","ladderRung":3,"deadline":"2026-12-20T12:00:00.000Z","country":"GLOBAL","amountUsd":150000,"equity":"NONE","applyUrl":"https://a.example/apply","programUrl":{{"primaryLinkUrl":"https://p.example","primaryLinkLabel":""}},"beneficiary":"DATABAYT"}},
        {{"id":"{B}","name":"Open","programType":"VC","status":"TO_REVIEW","ladderRung":null,"deadline":null,"amountUsd":null,"applyUrl":{{"primaryLinkUrl":"javascript:x"}},"programUrl":""}},
        {{"id":"bad","name":"x"}}]}},"pageInfo":{{"hasNextPage":true,"endCursor":"abc"}}}}"#
    );
    let (p, next) = parse_programs(&text);
    assert_eq!(next.as_deref(), Some("abc"));
    assert_eq!(p.len(), 2, "a row with no valid id is dropped");
    assert_eq!((p[0].kind.as_str(), p[0].rung, p[0].amount_usd), ("GRANT", Some(3), Some(150_000.0)));
    assert_eq!(p[0].apply_url.as_deref(), Some("https://a.example/apply"));
    assert_eq!(p[0].program_url.as_deref(), Some("https://p.example"));
    assert_eq!((p[1].apply_url.clone(), p[1].program_url.clone(), p[1].deadline.clone(), p[1].rung), (None, None, None, None), "only web links survive");
    assert!(parse_programs("nope").0.is_empty());
}

#[test]
fn the_wave_file_is_tolerated_and_merged() {
    let f = format!(r#"{{"wave":"f2","rows":[{{"id":"{A}","variant":"grant-ar@1"}},{{"id":"{C}"}},{{"id":"junk"}}],"approved":{{"by":"abdout","at":"2026-12-05T10:00:00Z"}}}}"#);
    let (w, rows) = parse_wave_file(&f).unwrap();
    assert_eq!(w.program_ids, vec![A, C]);
    assert_eq!(w.approved, Some(FundingApproval { by: "abdout".to_owned(), at: "2026-12-05T10:00:00Z".to_owned() }));
    let s = merge(vec![prog(B, Some("2026-12-01T00:00:00Z"), false), prog(A, None, false)], Some((w, rows)), None);
    assert_eq!(s.programs[0].id, A);
    assert!(s.programs[0].in_wave);
    assert_eq!(s.programs[0].variant.as_deref(), Some("grant-ar@1"));
    assert!(!s.programs[1].in_wave);
    assert!(parse_wave_file(r#"{"wave":"../x","rows":[]}"#).is_none());
    assert!(parse_wave_file("nope").is_none());
    let none = parse_wave_file(r#"{"wave":"f3","rows":[],"approved":null}"#).unwrap().0;
    assert!(none.approved.is_none());
    let s = merge(vec![prog(A, None, false)], None, None);
    assert!(s.wave.is_none() && !s.programs[0].in_wave);
}

#[test]
fn the_newest_wave_file_wins_and_a_missing_folder_is_none() {
    let dir = tempfile::tempdir().unwrap();
    assert!(newest_wave(&dir.path().join("nope")).is_none());
    assert!(newest_wave(dir.path()).is_none());
    fs::write(dir.path().join("f2.proposal.json"), r#"{"wave":"f2","rows":[]}"#).unwrap();
    fs::write(dir.path().join("f10.proposal.json"), r#"{"wave":"f10","rows":[]}"#).unwrap();
    fs::write(dir.path().join("f9.approved.json"), "{}").unwrap();
    assert_eq!(newest_wave(dir.path()).unwrap().0.id, "f10");
}

#[test]
fn kun_answers_are_re_sorted_and_broken_ones_are_empty() {
    let text = format!(r#"{{"asOf":"t","wave":null,"programs":[{{"id":"{B}","name":"b","type":"GRANT","status":"ELIGIBLE","deadline":null,"inWave":false}},{{"id":"{A}","name":"a","type":"VC","status":"ELIGIBLE","deadline":"2026-12-01T00:00:00Z","inWave":false}},{{"id":"x"}}]}}"#);
    let s = parse_state(&text);
    assert_eq!(s.programs.iter().map(|p| p.id.as_str()).collect::<Vec<_>>(), [A, B]);
    assert_eq!(parse_state("nope"), FundingState::default());
}

#[test]
fn the_fixture_round_trips_in_contract_shape() {
    let s = parse_state(include_str!("fixtures/funding.json"));
    assert_eq!(s.programs.len(), 4);
    assert_eq!(s.programs[0].name, "Sample Sponsor Programme", "wave first, soonest deadline first");
    assert!(s.programs[1].in_wave && !s.programs[2].in_wave);
    assert_eq!(s.programs[3].deadline, None, "no deadline sorts last among the rest");
    assert_eq!(s.wave.as_ref().unwrap().approved.as_ref().unwrap().by, "tester");
    let json = serde_json::to_value(&s).unwrap();
    assert!(json["programs"][0].get("type").is_some() && json["programs"][0].get("inWave").is_some(), "the camelCase contract keys");
}

#[test]
fn only_web_links_open() {
    assert!(check_open_url("https://x.example/a?b=1").is_ok());
    assert!(check_open_url("file:///etc/passwd").is_err());
    assert!(check_open_url("https://x.example/a b").is_err());
}

#[test]
fn the_clock_reads_as_iso() {
    let t = chrono_free_now();
    assert_eq!(t.len(), 20);
    assert!(t.starts_with("20") && t.ends_with('Z'));
}
