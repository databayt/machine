#![allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right; the lint's `assert_eq!(x, [] as [T; 0])` needs Debug + PartialEq on every element type
#![allow(clippy::unused_async_trait_impl)] // the fakes implement async trait methods, so `async` is forced and nothing awaits

use std::sync::Mutex;

use super::*;
use crate::network::api::ApiError;

/// Answers the receipt POST from a script, one answer per call (the last repeats).
struct Script {
    answers: Mutex<Vec<Result<String, (u16, String)>>>,
    bodies: Mutex<Vec<String>>,
}

impl Script {
    fn new(answers: Vec<Result<String, (u16, String)>>) -> Self {
        Self { answers: Mutex::new(answers), bodies: Mutex::new(Vec::new()) }
    }
}

impl Api for Script {
    async fn get(&self, _: &str) -> Result<String, ApiError> {
        Err(ApiError::NoToken)
    }
    async fn post(&self, _: &str, body: String) -> Result<String, ApiError> {
        self.bodies.lock().unwrap().push(body);
        let mut a = self.answers.lock().unwrap();
        let next = if a.len() > 1 { a.remove(0) } else { a[0].clone() };
        next.map_err(|(status, body)| ApiError::Status { status, body })
    }
}

fn receipt() -> Receipt {
    Receipt {
        id: "databayt/kun#3".into(),
        driver: "claude".into(),
        model: "human".into(),
        duration_ms: 1000,
        commits: Vec::new(),
        artifacts: vec!["https://cdn/a.mp4".into()],
        summary: "done".into(),
        next: None,
        formula: None,
        stage: None,
        hashes: Some(vec!["a".repeat(64)]),
        receipt_id: None,
    }
}

const OK: &str = r#"{"ok":true}"#;

#[tokio::test]
async fn a_posted_receipt_leaves_nothing_behind() {
    let dir = tempfile::tempdir().unwrap();
    let api = Script::new(vec![Ok(OK.into())]);
    assert_eq!(deliver(&api, dir.path(), receipt(), 100).await.unwrap(), Delivery::Posted);
    assert!(list(dir.path()).is_empty());
    let sent = api.bodies.lock().unwrap()[0].clone();
    assert!(sent.contains("\"receiptId\":\"r-"), "the id travels with the receipt: {sent}");
}

#[tokio::test]
async fn a_failed_post_is_kept_with_its_links_and_retried_with_the_same_id() {
    let dir = tempfile::tempdir().unwrap();
    let api = Script::new(vec![Err((503, "down".into())), Ok(OK.into())]);
    let d = deliver(&api, dir.path(), receipt(), 100).await.unwrap();
    assert!(matches!(d, Delivery::Queued(_)));
    let kept = list(dir.path());
    assert_eq!(kept.len(), 1);
    assert_eq!(kept[0].receipt.artifacts, ["https://cdn/a.mp4"]);
    assert_eq!(kept[0].receipt.hashes.as_ref().unwrap().len(), 1);
    assert_eq!(kept[0].attempts, 1);
    assert_eq!(kept[0].next_try, 100 + backoff_secs(1));
    // Not yet due: nothing is sent.
    assert_eq!(flush(&api, dir.path(), 101, false).await, 1);
    assert_eq!(api.bodies.lock().unwrap().len(), 1);
    // Due: posted, outbox empty, same id as the first try.
    assert_eq!(flush(&api, dir.path(), 100 + backoff_secs(1), false).await, 0);
    let b = api.bodies.lock().unwrap().clone();
    let id = |s: &str| s.split("\"receiptId\":\"").nth(1).unwrap().split('"').next().unwrap().to_owned();
    assert_eq!(id(&b[0]), id(&b[1]));
}

#[tokio::test]
async fn a_refusal_is_told_at_once_and_not_kept() {
    let dir = tempfile::tempdir().unwrap();
    let api = Script::new(vec![Err((409, r#"{"ok":false,"error":"held","detail":"you do not hold it"}"#.into()))]);
    let e = deliver(&api, dir.path(), receipt(), 100).await.unwrap_err();
    assert!(matches!(e, TaskError::Refused(_)));
    assert!(list(dir.path()).is_empty());
}

#[tokio::test]
async fn a_refusal_on_a_retry_is_kept_but_not_retried_until_forced() {
    let dir = tempfile::tempdir().unwrap();
    let api = Script::new(vec![
        Err((503, "down".into())),
        Err((409, r#"{"ok":false,"error":"held"}"#.into())),
        Ok(OK.into()),
    ]);
    deliver(&api, dir.path(), receipt(), 100).await.unwrap();
    assert_eq!(flush(&api, dir.path(), 10_000, false).await, 1);
    let p = &views(dir.path())[0];
    assert_eq!(p.refused.as_deref(), Some("held"));
    // Refused ones are skipped by the timer, retried when the person asks.
    assert_eq!(flush(&api, dir.path(), 20_000, false).await, 1);
    assert_eq!(api.bodies.lock().unwrap().len(), 2);
    assert_eq!(flush(&api, dir.path(), 20_000, true).await, 0);
}

#[tokio::test]
async fn a_bad_receipt_is_not_saved() {
    let dir = tempfile::tempdir().unwrap();
    let api = Script::new(vec![Ok(OK.into())]);
    let mut r = receipt();
    r.summary = String::new();
    assert!(matches!(deliver(&api, dir.path(), r, 1).await, Err(TaskError::Invalid(_))));
    assert!(list(dir.path()).is_empty());
    assert!(api.bodies.lock().unwrap().is_empty());
}

#[test]
fn backoff_grows_and_is_capped() {
    assert_eq!(backoff_secs(1), 60);
    assert_eq!(backoff_secs(3), 240);
    assert_eq!(backoff_secs(50), 3600);
}

#[test]
fn receipt_ids_are_unique_and_fit_the_schema() {
    let a = new_receipt_id("databayt/kun#3");
    let b = new_receipt_id("databayt/kun#3");
    assert_ne!(a, b);
    assert!(a.len() == 26 && a.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'));
}
