use std::path::PathBuf;

use super::{super::{Lang, Tags, run::parse_opts}, *};

fn clip(name: &str, lang: Lang) -> Found {
    Found { name: name.to_owned(), wav: PathBuf::new(), reference: String::new(), tags: Tags { lang, names: false, noisy: false } }
}

fn names(v: &[&Found]) -> Vec<String> {
    v.iter().map(|c| c.name.clone()).collect()
}

#[test]
fn the_languages_take_turns_arabic_first() {
    let clips = [clip("ar1", Lang::Ar), clip("ar2", Lang::Ar), clip("m1", Lang::Mixed), clip("en1", Lang::En), clip("en2", Lang::En)];
    assert_eq!(names(&alternate(&clips)), ["ar1", "en1", "ar2", "en2", "m1"], "a mixed clip is Arabic; what is left of the longer group follows");
    assert!(alternate(&[]).is_empty());
    assert_eq!(names(&alternate(&[clip("en1", Lang::En)])), ["en1"]);
}

#[test]
fn words_wrong_is_a_percentage_of_the_reference() {
    assert!((pct(1, 4) - 25.0).abs() < 1e-9);
    assert!(pct(0, 0).abs() < 1e-9, "no reference words is not a division by zero");
}

#[test]
fn the_flag_needs_a_stream() {
    let strings = |v: &[&str]| v.iter().map(|s| (*s).to_owned()).collect::<Vec<_>>();
    assert!(parse_opts(&strings(&["--one-session"])).is_err());
    assert!(parse_opts(&strings(&["--stream", "--one-session", "--page", "ar", "--cpu"])).unwrap().one_session);
    assert!(!parse_opts(&strings(&["--stream"])).unwrap().one_session);
}

#[test]
fn the_report_prints_numbers_and_codes_only() {
    let r = Result1 {
        model: "base".into(),
        page: "en",
        order: vec!["ar", "en", "ar", "en"],
        stream: (3, 40),
        matched: (2, 40),
        secs: 12.5,
        decoded: BTreeMap::from([("ar".to_owned(), 2), ("en".to_owned(), 2)]),
        refused: vec![],
    };
    let text = render_text("0.0.0", "off", 60, std::slice::from_ref(&r));
    assert!(text.contains("page en") && text.contains("7.5% words wrong (3 of 40)") && text.contains("5.0% words wrong (2 of 40)"), "{text}");
    assert!(text.contains("ar 2 for 2 clips") && text.contains("en 2 for 2 clips") && text.contains("gpu off"), "{text}");
    let v: serde_json::Value = serde_json::from_str(&render_json("0.0.0", "off", &[r])).unwrap();
    assert_eq!(v["models"][0]["stream"]["errors"].as_u64(), Some(3));
    assert_eq!(v["models"][0]["decoded"]["ar"].as_u64(), Some(2));
}

#[test]
fn paced_needs_a_stream_and_works_with_or_without_one_session() {
    let strings = |v: &[&str]| v.iter().map(|s| (*s).to_owned()).collect::<Vec<_>>();
    assert!(parse_opts(&strings(&["--paced"])).is_err());
    assert!(parse_opts(&strings(&["--paced", "--latency"])).is_err());
    assert!(parse_opts(&strings(&["--stream", "--paced"])).unwrap().paced);
    let both = parse_opts(&strings(&["--stream", "--one-session", "--paced", "--json"])).unwrap();
    assert!(both.paced && both.one_session);
    assert!(!parse_opts(&strings(&["--stream"])).unwrap().paced);
}
