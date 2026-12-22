#![allow(clippy::unused_async_trait_impl)] // the `Api` double implements async trait methods that never await

use std::sync::Mutex;

use super::*;

const ID: &str = "123e4567-e89b-12d3-a456-426614174000";

/// A kun that gives one answer and records each call.
struct Kun {
    answer: Result<&'static str, (u16, &'static str)>,
    calls: Mutex<Vec<String>>,
}

impl Kun {
    fn new(answer: Result<&'static str, (u16, &'static str)>) -> Self {
        Self { answer, calls: Mutex::new(Vec::new()) }
    }
    fn call(&self, what: String) -> Result<String, ApiError> {
        self.calls.lock().unwrap().push(what);
        self.answer.map(str::to_owned).map_err(|(status, body)| ApiError::Status { status, body: body.to_owned() })
    }
}

impl Api for Kun {
    async fn get(&self, path: &str) -> Result<String, ApiError> {
        self.call(format!("GET {path}"))
    }
    async fn post(&self, path: &str, body: String) -> Result<String, ApiError> {
        self.call(format!("POST {path} {body}"))
    }
    async fn put(&self, path: &str, body: String) -> Result<String, ApiError> {
        self.call(format!("PUT {path} {body}"))
    }
}

fn block_on<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(f)
}

#[test]
fn the_line_rules_match_the_screen() {
    let (max, over) = ("x".repeat(MAX_LINE), "x".repeat(MAX_LINE + 1));
    let (pairs, more) = ("😀".repeat(80), "😀".repeat(81));
    let cases: [(&str, Option<&str>); 20] = [
        ("", None),
        ("   ", None),
        ("Your science fair was lovely.", None),
        ("مبروك على معرض العلوم", None),
        ("  padded  ", None),
        ("two\nlines", Some("one line only")),
        (&max, None),
        (&over, Some("over 160 characters")),
        (&pairs, None),
        (&more, Some("over 160 characters")),
        ("see https://x", Some("no links")),
        ("WWW.example", Some("no links")),
        ("visit example.SA today", Some("no links")),
        ("example.community", None),
        ("hello {school}", Some("no placeholders")),
        ("only 5 sar", Some("no prices")),
        ("5$", Some("no prices")),
        ("بـSAR", Some("no prices")),
        ("Sarah and the usda", None),
        ("بخمسة ريال", Some("no prices")),
    ];
    for (text, want) in cases {
        assert_eq!(line_problem(text), want, "{text:?}");
    }
}

#[test]
fn a_bad_id_or_line_is_never_sent() {
    let kun = Kun::new(Ok("{}"));
    assert!(block_on(note(&kun, "../x")).is_err());
    assert!(block_on(save(&kun, "x", "hello")).is_err());
    assert_eq!(block_on(save(&kun, ID, "see www.x")).unwrap_err().to_string(), "no links");
    assert!(kun.calls.lock().unwrap().is_empty());
}

#[test]
fn the_read_parses_the_line_the_lock_and_both_prices() {
    let kun = Kun::new(Ok(r#"{"companyId":"c","line":"Hi","by":"sam","locked":true,"price":{"ar":"سعر","en":"price"}}"#));
    let got = block_on(note(&kun, ID)).unwrap();
    assert_eq!(got, OpeningNote { available: true, line: "Hi".to_owned(), by: "sam".to_owned(), locked: true, price_ar: "سعر".to_owned(), price_en: "price".to_owned() });
    assert_eq!(*kun.calls.lock().unwrap(), [format!("GET {PATH}?companyId={ID}")]);
    let none = parse_note(r#"{"line":"","by":null,"locked":false,"price":{"ar":"","en":""}}"#).unwrap();
    assert!(none.available && none.by.is_empty() && none.price_en.is_empty());
    // A half answer must not read as "no price".
    assert!(parse_note(r#"{"line":"","locked":false}"#).is_err());
    assert!(parse_note("<html>").is_err());
}

#[test]
fn a_kun_without_the_route_is_data_and_an_unknown_school_is_not() {
    let got = block_on(note(&Kun::new(Err((404, "<!DOCTYPE html>"))), ID)).unwrap();
    assert!(!got.available);
    let e = block_on(note(&Kun::new(Err((404, r#"{"error":"not_found"}"#))), ID)).unwrap_err();
    assert_eq!(e.to_string(), "kun does not know this school");
}

#[test]
fn a_save_sends_the_trimmed_line_and_clears_with_an_empty_one() {
    let kun = Kun::new(Ok(r#"{"ok":true,"line":"Hi","by":"sam"}"#));
    assert_eq!(block_on(save(&kun, ID, "  Hi ")).unwrap(), OpeningSaved { line: "Hi".to_owned(), by: "sam".to_owned(), locked: false });
    assert_eq!(*kun.calls.lock().unwrap(), [format!(r#"PUT {PATH} {{"companyId":"{ID}","line":"Hi"}}"#)]);
    assert!(block_on(save(&Kun::new(Ok(r#"{"ok":true,"line":"","by":"sam"}"#)), ID, "")).unwrap().line.is_empty());
}

#[test]
fn every_refusal_of_a_save_is_a_plain_sentence() {
    let say = |status, body| block_on(save(&Kun::new(Err((status, body))), ID, "Hi")).map_err(|e| e.to_string());
    assert_eq!(say(400, r#"{"error":"no links"}"#), Err("kun refused the line: no links".to_owned()));
    assert_eq!(say(404, ""), Err("adding a line is not available yet".to_owned()));
    assert_eq!(say(404, r#"{"error":"not_found"}"#), Err("kun does not know this school".to_owned()));
    assert!(say(409, r#"{"error":"locked"}"#).unwrap().locked);
    assert_eq!(say(500, "boom"), Err("kun answered 500".to_owned()));
}
