use serde_json::Value;

use super::*;

/// What the page answered for each case (`films.fixture.json`, recorded from `pure.ts` before it moved here).
const FIXTURE: &str = include_str!("films.fixture.json");

fn fixture() -> Value {
    serde_json::from_str(FIXTURE).expect("fixture is JSON")
}

fn opt(v: &Value) -> Option<String> {
    v.as_str().map(str::to_owned)
}

#[test]
fn lists_match_the_page() {
    let f = fixture();
    let rows = f["lists"].as_array().expect("lists");
    assert_eq!(rows.len(), 6);
    for r in rows {
        let want: Vec<FilmSummary> = r["expect"]
            .as_array()
            .expect("expect")
            .iter()
            .map(|w| FilmSummary {
                id: opt(&w["id"]).expect("id"),
                title: opt(&w["title"]).expect("title"),
                brand: opt(&w["brand"]).expect("brand"),
                slug: opt(&w["slug"]).expect("slug"),
                version: opt(&w["version"]).expect("version"),
                status: opt(&w["status"]).expect("status"),
                updated: opt(&w["updated"]).expect("updated"),
                next: opt(&w["next"]),
                focus: w["focus"].as_array().expect("focus").iter().map(|x| opt(x).expect("focus item")).collect(),
            })
            .collect();
        assert_eq!(parse_list(&r["input"]), want, "{}", r["input"]);
    }
}

#[test]
fn slugs_match_the_page() {
    let f = fixture();
    let rows = f["slugs"].as_array().expect("slugs");
    assert_eq!(rows.len(), 12);
    for r in rows {
        let (id, brand) = (r["id"].as_str().expect("id"), r["brand"].as_str().expect("brand"));
        assert_eq!(slug_of(id, brand), r["slug"].as_str().expect("slug"), "{id} / {brand}");
    }
}
