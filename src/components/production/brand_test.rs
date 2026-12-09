use serde_json::Value;

use super::*;

/// What the page answered for each case (`films.fixture.json`, recorded from `pure.ts` before it moved here).
const FIXTURE: &str = include_str!("films.fixture.json");

fn opt(v: &Value) -> Option<String> {
    v.as_str().map(str::to_owned)
}

#[test]
fn font_names_match_the_page() {
    let f: Value = serde_json::from_str(FIXTURE).expect("fixture is JSON");
    let rows = f["fonts"].as_array().expect("fonts");
    assert_eq!(rows.len(), 18);
    for r in rows {
        let file = r["file"].as_str().expect("file");
        assert_eq!(font_name(file), r["name"].as_str().expect("name"), "{file:?}");
    }
}

#[test]
fn brands_match_the_page() {
    let f: Value = serde_json::from_str(FIXTURE).expect("fixture is JSON");
    let rows = f["brands"].as_array().expect("brands");
    assert_eq!(rows.len(), 11);
    for r in rows {
        let want = (!r["expect"].is_null()).then(|| {
            let w = &r["expect"];
            Brand {
                identity: opt(&w["identity"]).expect("identity"),
                logo: opt(&w["logo"]),
                fonts: w["fonts"].as_array().expect("fonts").iter().map(|x| BrandFont { role: opt(&x["role"]).expect("role"), name: opt(&x["name"]).expect("name") }).collect(),
                palette: w["palette"].as_array().expect("palette").iter().map(|x| BrandColor { name: opt(&x["name"]).expect("name"), hex: opt(&x["hex"]).expect("hex") }).collect(),
                voice: opt(&w["voice"]),
            }
        });
        assert_eq!(parse_brand(&r["input"]), want, "{}", r["input"]);
    }
}
