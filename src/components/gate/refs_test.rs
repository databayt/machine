use super::{
    refs::{Refs, already_formula, parse_refined, row_title, split_references},
    testkit::json,
};

fn fixture() -> serde_json::Value {
    json(include_str!("refs.fixture.json"))
}

fn strings(v: &serde_json::Value) -> Vec<String> {
    v.as_array().expect("a list").iter().map(|s| s.as_str().expect("a string").to_owned()).collect()
}

#[test]
fn the_references_block_splits_as_the_page_splits_it() {
    for c in fixture()["split"].as_array().expect("cases") {
        let want = c["out"].as_object().map(|o| Refs { body: o["body"].as_str().unwrap().to_owned(), rows: strings(&o["rows"]), block: o["block"].as_str().unwrap().to_owned() });
        assert_eq!(split_references(c["text"].as_str().unwrap()), want, "{}", c["text"]);
    }
}

#[test]
fn a_row_has_the_title_the_page_reads() {
    for c in fixture()["title"].as_array().expect("cases") {
        assert_eq!(row_title(c["row"].as_str().unwrap()), c["out"].as_str().unwrap(), "{}", c["row"]);
    }
}

#[test]
fn a_filled_formula_is_known_as_the_page_knows_it() {
    for c in fixture()["formula"].as_array().expect("cases") {
        assert_eq!(already_formula(c["text"].as_str().unwrap()), c["out"].as_bool().unwrap(), "{:?}", c["text"]);
    }
}

#[test]
fn a_refined_answer_loses_its_route_line_and_its_fence_as_the_page_loses_them() {
    for c in fixture()["refined"].as_array().expect("cases") {
        let (text, route) = parse_refined(c["raw"].as_str().unwrap(), &strings(&c["routes"]));
        assert_eq!(text, c["out"]["text"].as_str().unwrap(), "{:?}", c["raw"]);
        assert_eq!(route.as_deref(), c["out"]["route"].as_str(), "{:?}", c["raw"]);
    }
}
