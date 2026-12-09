use serde_json::Value;

use super::*;

/// What the page's grid answered for each case (`grid.fixture.json`, recorded from `pure.ts` before it moved here).
const FIXTURE: &str = include_str!("grid.fixture.json");

fn fixture() -> Value {
    serde_json::from_str(FIXTURE).expect("fixture is JSON")
}

fn days_of(v: &Value) -> Vec<Day> {
    v.as_array()
        .expect("days")
        .iter()
        .map(|d| Day { date: d["date"].as_str().expect("date").to_owned(), count: d["count"].as_u64().expect("count") })
        .collect()
}

fn dates(week: &[Option<Cell>]) -> Vec<Value> {
    week.iter().map(|c| c.as_ref().map_or(Value::Null, |c| Value::from(c.date.clone()))).collect()
}

#[test]
fn levels_match_the_page() {
    let f = fixture();
    let rows = f["levels"].as_array().expect("levels");
    assert_eq!(rows.len(), 15);
    for r in rows {
        let count = r["count"].as_i64().expect("count");
        let max = r["max"].as_u64().expect("max");
        // a negative count is none, as on the page
        let got = level_of(u64::try_from(count).unwrap_or(0), max);
        assert_eq!(u64::from(got), r["level"].as_u64().expect("level"), "count {count} of {max}");
    }
}

#[test]
fn grids_match_the_page() {
    let f = fixture();
    let cases = f["grids"].as_array().expect("grids");
    assert_eq!(cases.len(), 8);
    for c in cases {
        let name = c["name"].as_str().expect("name");
        let days = days_of(&c["days"]);
        let year = i32::try_from(c["year"].as_i64().expect("year")).expect("year");
        let g = grid(&days, year, c["today"].as_str().expect("today"));
        let sig = &c["sig"];
        let real: Vec<&Cell> = g.weeks.iter().flatten().flatten().collect();
        assert_eq!(g.weeks.len() as u64, c["columns"].as_u64().expect("columns"), "{name}: columns");
        assert!(g.weeks.iter().all(|w| w.len() == 7), "{name}: every column has seven rows");
        assert_eq!(real.len() as u64, sig["cells"].as_u64().expect("cells"), "{name}: cells");
        assert_eq!(dates(&g.weeks[0]), *sig["first"].as_array().expect("first"), "{name}: first column");
        assert_eq!(dates(g.weeks.last().expect("a week")), *sig["last"].as_array().expect("last"), "{name}: last column");
        let levels: String = real.iter().map(|c| c.level.to_string()).collect();
        assert_eq!(levels, sig["levels"].as_str().expect("levels"), "{name}: levels");
        let counts: Vec<String> = real.iter().map(|c| c.count.to_string()).collect();
        assert_eq!(counts.join(","), sig["counts"].as_str().expect("counts"), "{name}: counts");
        let padding: String = g.weeks.iter().flatten().map(|c| if c.is_some() { 'x' } else { '.' }).collect();
        assert_eq!(padding, sig["padding"].as_str().expect("padding"), "{name}: padding");
        let marks: Vec<(u64, u64)> = g.marks.iter().map(|m| (u64::from(m.month), u64::from(m.col))).collect();
        let want: Vec<(u64, u64)> = c["marks"].as_array().expect("marks").iter().map(|m| (m["month"].as_u64().expect("m"), m["col"].as_u64().expect("c"))).collect();
        assert_eq!(marks, want, "{name}: month marks");
        assert_eq!(days.iter().map(|d| d.count).sum::<u64>(), c["total"].as_u64().expect("total"), "{name}: total");
    }
}

#[test]
fn civil_dates_round_trip() {
    for (iso, days) in [("1970-01-01", 0), ("2000-02-29", 11_016), ("2024-12-31", 20_088), ("2026-12-09", 20_796)] {
        assert_eq!(parse_iso(iso), Some(days), "{iso}");
        assert_eq!(iso_of(days), iso);
    }
    assert_eq!(parse_iso("nope"), None);
    assert_eq!(today().len(), 10);
}
