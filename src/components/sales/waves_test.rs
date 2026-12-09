use serde_json::Value;

use super::*;
use crate::sales::types::{Approval, WaveRow};

/// What the page answered for each case (`waves.fixture.json`, recorded from `pure.ts` before it moved here).
const FIXTURE: &str = include_str!("waves.fixture.json");

fn fixture() -> Value {
    serde_json::from_str(FIXTURE).expect("fixture is JSON")
}

#[test]
fn numbers_and_markets_match_the_page() {
    let f = fixture();
    let numbers = f["numbers"].as_array().expect("numbers");
    assert_eq!(numbers.len(), 10);
    for r in numbers {
        assert_eq!(number_of(r[0].as_str().expect("id")), r[1].as_str().expect("number"), "{}", r[0]);
    }
    let markets = f["markets"].as_array().expect("markets");
    assert_eq!(markets.len(), 7);
    for r in markets {
        assert_eq!(market_of(r[0].as_str().expect("segment")), r[1].as_str().expect("market"), "{}", r[0]);
    }
}

#[test]
fn a_wave_stays_open_until_it_is_approved_and_every_school_was_sent() {
    let f = fixture();
    let cases = f["tallies"].as_array().expect("tallies");
    assert_eq!(cases.len(), 7);
    for c in cases {
        let rows = c["sent"].as_array().expect("sent").iter().map(|s| WaveRow { sent: s.as_bool().expect("flag"), ..WaveRow::default() }).collect();
        let approved = c["approved"].as_bool().expect("approved").then(|| Approval { by: "a".to_owned(), at: "t".to_owned() });
        let mut wave = Wave { rows, approved, ..Wave::default() };
        tally(&mut wave);
        assert_eq!(wave.open, c["open"].as_bool().expect("open"), "{c}");
        assert_eq!(u64::from(wave.sent), c["count"].as_u64().expect("count"), "{c}");
    }
}
