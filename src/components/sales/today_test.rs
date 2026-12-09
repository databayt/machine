use serde_json::Value;

use super::*;

/// What the page answered for each case (`today.fixture.json`, recorded from `pure.ts` before it moved here).
const FIXTURE: &str = include_str!("today.fixture.json");

fn tags(rows: &[TodayRow]) -> Vec<String> {
    rows.iter().map(|r| format!("{}:{}", r.kind, r.company_id)).collect()
}

fn strings(v: &Value) -> Vec<String> {
    v.as_array().expect("list").iter().map(|x| x.as_str().expect("text").to_owned()).collect()
}

#[test]
fn the_list_matches_the_page() {
    let f: Value = serde_json::from_str(FIXTURE).expect("fixture is JSON");
    let cases = f["cases"].as_array().expect("cases");
    assert_eq!(cases.len(), 7);
    for c in cases {
        let rows = c["rows"]
            .as_array()
            .expect("rows")
            .iter()
            .map(|r| TodayRow { kind: r["kind"].as_str().expect("kind").to_owned(), company_id: r["companyId"].as_str().expect("id").to_owned(), stage: r["stage"].as_str().expect("stage").to_owned(), priority: r["priority"].as_f64().expect("priority"), ..TodayRow::default() })
            .collect();
        let today = arranged(None, rows);
        assert_eq!(tags(&today.rows), strings(&c["sorted"]), "{}", c["rows"]);
        assert_eq!(tags(&today.due), strings(&c["due"]), "due: {}", c["rows"]);
        for step in ["talking", "trial", "paying"] {
            let at = today.by_step.get(step).map(|r| tags(r)).unwrap_or_default();
            assert_eq!(at, strings(&c["steps"][step]), "{step}: {}", c["rows"]);
        }
        assert!(today.by_step.len() <= 3, "a step the line does not know has no rows to list");
        assert_eq!(strings(&c["steps"]["ready"]), Vec::<String>::new());
    }
}
