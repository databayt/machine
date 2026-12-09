use serde_json::Value;

use super::{super::types::Week, *};

/// What the page answered for each case (`trial.fixture.json`, recorded from `pure.ts` before it moved here).
const FIXTURE: &str = include_str!("trial.fixture.json");

fn fixture() -> Value {
    serde_json::from_str(FIXTURE).expect("fixture is JSON")
}

fn opt_f64(v: &Value) -> Option<f64> {
    v.as_f64()
}

#[test]
fn gate_checks_match_the_page() {
    let f = fixture();
    let rows = f["gates"].as_array().expect("gates");
    assert_eq!(rows.len(), 7);
    for r in rows {
        let g = &r["gate"];
        let gate = Gate {
            closed_share: opt_f64(&g["closedShare"]),
            quality_share: opt_f64(&g["qualityShare"]),
            privacy_incidents: u32::try_from(g["privacyIncidents"].as_u64().expect("incidents")).expect("small"),
            median_first_reply_min: opt_f64(&g["medianFirstReplyMin"]),
            ..Gate::default()
        };
        let got = gate_checks(&gate);
        let want = r["checks"].as_array().expect("checks");
        assert_eq!(got.len(), want.len());
        for (c, w) in got.iter().zip(want) {
            let key = serde_json::to_value(c.key).expect("key");
            assert_eq!(key, w["key"], "{g}");
            assert_eq!(c.value, opt_f64(&w["value"]), "{g}: {key}");
            assert_eq!(c.pass, w["pass"].as_bool(), "{g}: {key}");
        }
    }
}

#[test]
fn weeks_list_newest_first_as_the_page_does() {
    let f = fixture();
    let weeks: Vec<Week> = f["weeks"]["weeks"].as_array().expect("weeks").iter().map(|w| Week { week: w.as_str().expect("week").to_owned(), ..Week::default() }).collect();
    let mut card = Scorecard { weeks, ..Scorecard::default() };
    newest_first(&mut card);
    let got: Vec<&str> = card.weeks.iter().map(|w| w.week.as_str()).collect();
    let want: Vec<&str> = f["weeks"]["expect"].as_array().expect("expect").iter().map(|w| w.as_str().expect("week")).collect();
    assert_eq!(got, want);
}

#[test]
fn closed_cases_to_mark_match_the_page() {
    let f = fixture();
    let text = |v: &Value| v.as_str().map(str::to_owned);
    let cases: Vec<Case> = f["toMark"]["cases"]
        .as_array()
        .expect("cases")
        .iter()
        .map(|c| Case {
            id: text(&c["id"]).expect("id"),
            stage: text(&c["stage"]).unwrap_or_else(|| "triage".to_owned()),
            closed_by: text(&c["closedBy"]),
            quality: text(&c["quality"]),
            updated_at: text(&c["updatedAt"]),
            ..Case::default()
        })
        .collect();
    let got: Vec<String> = to_mark(&cases).into_iter().map(|c| c.id).collect();
    let want: Vec<&str> = f["toMark"]["expect"].as_array().expect("expect").iter().map(|x| x.as_str().expect("id")).collect();
    assert_eq!(got, want);
}

#[test]
fn times_read_as_the_page_reads_them() {
    assert_eq!(time_ms("1970-01-01T00:00:00Z"), Some(0));
    assert_eq!(time_ms("2026-11-29T18:00:00Z"), Some(1_795_975_200_000));
    assert_eq!(time_ms("2026-11-29T20:00:00+02:00"), time_ms("2026-11-29T18:00:00Z"));
    assert_eq!(time_ms("2026-11-29T18:00:00.250Z"), Some(1_795_975_200_250));
    assert_eq!(time_ms("2026-11-29"), time_ms("2026-11-29T00:00:00Z"));
    assert_eq!(time_ms("garbage"), None);
    assert_eq!(time_ms("2026-13-01"), None);
}
