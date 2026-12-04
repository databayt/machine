use std::{future::Future, sync::Mutex};

use serde_json::json;

use super::{mine, submit, upload, valid_filename, MAX_BODY, MAX_UPLOAD};
use crate::network::api::{Api, ApiError};
use crate::network::NetError;

#[derive(Default)]
struct Mock {
    seen: Mutex<Vec<String>>,
    bodies: Mutex<Vec<String>>,
    sizes: Mutex<Vec<usize>>,
    answer: String,
    status: Option<u16>,
}

impl Mock {
    fn ok(body: &str) -> Self {
        Self { answer: body.to_owned(), ..Self::default() }
    }
    fn status(code: u16) -> Self {
        Self { status: Some(code), ..Self::default() }
    }
    fn reply(&self, line: String) -> Result<String, ApiError> {
        self.seen.lock().unwrap().push(line);
        match self.status {
            Some(status) => Err(ApiError::Status { status, body: "no".into() }),
            None => Ok(self.answer.clone()),
        }
    }
}

impl Api for Mock {
    fn get(&self, path: &str) -> impl Future<Output = Result<String, ApiError>> + Send {
        std::future::ready(self.reply(format!("GET {path}")))
    }
    fn post(&self, path: &str, body: String) -> impl Future<Output = Result<String, ApiError>> + Send {
        self.bodies.lock().unwrap().push(body);
        std::future::ready(self.reply(format!("POST {path}")))
    }
    fn post_multipart(
        &self,
        path: &str,
        field: &str,
        filename: &str,
        mime: &str,
        bytes: Vec<u8>,
    ) -> impl Future<Output = Result<String, ApiError>> + Send {
        self.sizes.lock().unwrap().push(bytes.len());
        std::future::ready(self.reply(format!("MULTIPART {path} {field} {filename} {mime}")))
    }
}

#[tokio::test]
async fn a_report_posts_the_payload_and_returns_kuns_answer() {
    let api = Mock::ok(r#"{"ref":"r1","status":"filed","issue":{"number":7,"url":"u"}}"#);
    let got = submit(&api, json!({"description": "the sidebar flickers on open"})).await.unwrap();
    assert_eq!(got["ref"], "r1");
    assert_eq!(got["issue"]["number"], 7);
    assert_eq!(api.seen.lock().unwrap()[0], "POST /api/machine/report");
    let sent: serde_json::Value = serde_json::from_str(&api.bodies.lock().unwrap()[0]).unwrap();
    assert_eq!(sent["description"], "the sidebar flickers on open");
}

#[tokio::test]
async fn a_bad_report_never_reaches_the_network() {
    let api = Mock::ok("{}");
    assert!(matches!(submit(&api, json!("text")).await, Err(NetError::Invalid(_))));
    assert!(matches!(submit(&api, json!([1])).await, Err(NetError::Invalid(_))));
    let huge = json!({"description": "x".repeat(MAX_BODY)});
    assert!(matches!(submit(&api, huge).await, Err(NetError::Invalid(_))));
    assert!(api.seen.lock().unwrap().is_empty());
}

#[tokio::test]
async fn a_refused_report_keeps_the_status_in_the_error() {
    let api = Mock::status(422);
    let err = submit(&api, json!({"description": "short"})).await.unwrap_err();
    assert!(err.to_string().contains("kun answered 422"), "{err}");
}

#[tokio::test]
async fn my_reports_is_a_get_and_passes_the_rows_through() {
    let api = Mock::ok(r#"{"reports":[{"ref":"a","title":"A","status":"open","kind":"bug","updatedAt":"t"}]}"#);
    let got = mine(&api).await.unwrap();
    assert_eq!(got["reports"][0]["ref"], "a");
    assert_eq!(api.seen.lock().unwrap()[0], "GET /api/machine/report");
}

#[tokio::test]
async fn an_upload_sends_one_file_field_and_returns_the_key() {
    let api = Mock::ok(r#"{"key":"report/abc.webm"}"#);
    let key = upload(&api, vec![1, 2, 3], "voice.webm", "audio/webm").await.unwrap();
    assert_eq!(key, "report/abc.webm");
    assert_eq!(api.seen.lock().unwrap()[0], "MULTIPART /api/machine/report file voice.webm audio/webm");
    assert_eq!(api.sizes.lock().unwrap()[0], 3);
}

#[tokio::test]
async fn a_bad_upload_never_reaches_the_network() {
    let api = Mock::ok(r#"{"key":"k"}"#);
    let ok = || vec![1u8; 4];
    assert!(upload(&api, Vec::new(), "voice.webm", "audio/webm").await.is_err());
    assert!(upload(&api, vec![0; MAX_UPLOAD + 1], "voice.webm", "audio/webm").await.is_err());
    assert!(upload(&api, ok(), "voice.webm", "text/html").await.is_err());
    assert!(upload(&api, ok(), "voice.webm", "audio/webm;codecs=opus").await.is_err());
    assert!(upload(&api, ok(), "../voice.webm", "audio/webm").await.is_err());
    assert!(upload(&api, ok(), "", "audio/webm").await.is_err());
    assert!(upload(&api, ok(), &"a".repeat(65), "audio/webm").await.is_err());
    assert!(api.seen.lock().unwrap().is_empty());
    assert!(upload(&api, vec![0; MAX_UPLOAD], "voice.webm", "audio/webm").await.is_ok());
}

#[tokio::test]
async fn a_transport_without_multipart_is_an_error_not_a_panic() {
    struct Json;
    impl Api for Json {
        fn get(&self, _: &str) -> impl Future<Output = Result<String, ApiError>> + Send {
            std::future::ready(Ok(String::new()))
        }
        fn post(&self, _: &str, _: String) -> impl Future<Output = Result<String, ApiError>> + Send {
            std::future::ready(Ok(String::new()))
        }
    }
    assert!(upload(&Json, vec![1], "a.png", "image/png").await.is_err());
}

#[test]
fn file_names_are_checked() {
    assert!(valid_filename("voice.webm") && valid_filename("a_b-1.m4a"));
    assert!(!valid_filename("") && !valid_filename("a/b") && !valid_filename("a b") && !valid_filename("é.png"));
}
