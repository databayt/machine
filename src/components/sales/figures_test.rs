use serde_json::Value;

use super::*;

/// What the page answered for each case (`figures.fixture.json`, recorded from `pure.ts` before it moved here).
const FIXTURE: &str = include_str!("figures.fixture.json");

fn fixture() -> Value {
    serde_json::from_str(FIXTURE).expect("fixture is JSON")
}

fn rows(f: &Value, key: &str, n: usize) -> Vec<Value> {
    let rows = f[key].as_array().expect(key).clone();
    assert_eq!(rows.len(), n, "{key}");
    rows
}

fn conv(v: &Value) -> Option<Conv> {
    v.is_object().then(|| Conv { rate: v["rate"].as_f64().expect("rate"), lo: v["lo"].as_f64().expect("lo"), hi: v["hi"].as_f64().expect("hi"), n: u32::try_from(v["n"].as_u64().expect("n")).expect("n fits") })
}

#[test]
fn shares_match_the_page() {
    for r in rows(&fixture(), "pct", 41) {
        assert_eq!(pct(r[0].as_f64()), r[1].as_str().expect("text"), "{}", r[0]);
    }
}

#[test]
fn intervals_match_the_page() {
    for r in rows(&fixture(), "interval", 9) {
        assert_eq!(interval(r[0].as_f64(), r[1].as_f64()), r[2].as_str().expect("text"), "{} {}", r[0], r[1]);
    }
}

#[test]
fn conversion_lines_match_the_page() {
    for r in rows(&fixture(), "conv", 4) {
        assert_eq!(conv_line(&conv(&r[0]).expect("conv")), r[1].as_str().expect("text"), "{}", r[0]);
    }
}

#[test]
fn rate_lines_match_the_page() {
    for r in rows(&fixture(), "rate", 8) {
        assert_eq!(rate_line(r[0].as_f64(), r[1].as_f64(), r[2].as_f64()), r[3].as_str().expect("text"), "{r}");
    }
}

#[test]
fn bars_match_the_page() {
    for r in rows(&fixture(), "bar", 17) {
        let n = |i: usize| u32::try_from(r[i].as_u64().expect("count")).expect("fits");
        assert_eq!(bar_width(n(0), n(1)), n(2), "{r}");
    }
}

#[test]
fn step_shares_match_the_page() {
    for r in rows(&fixture(), "step", 8) {
        assert_eq!(step_rate(conv(&r[0]).as_ref(), r[1].as_f64()), r[2].as_str().expect("text"), "{r}");
    }
}
