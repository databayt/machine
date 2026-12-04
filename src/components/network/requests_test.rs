use std::{future::Future, sync::Mutex};

use super::{create, decide, mine, valid_request_id, valid_workspace, RequestStatus};
use crate::network::api::{Api, ApiError};
use crate::network::NetError;

struct Mock {
    seen: Mutex<Vec<(String, String)>>,
    answer: Result<String, u16>,
}

impl Mock {
    fn ok(body: &str) -> Self {
        Self { seen: Mutex::new(Vec::new()), answer: Ok(body.to_owned()) }
    }
    fn status(code: u16) -> Self {
        Self { seen: Mutex::new(Vec::new()), answer: Err(code) }
    }
    fn reply(&self, line: String, body: &str) -> Result<String, ApiError> {
        self.seen.lock().unwrap().push((line, body.to_owned()));
        self.answer.clone().map_err(|status| ApiError::Status { status, body: "no".into() })
    }
}

impl Api for Mock {
    fn get(&self, path: &str) -> impl Future<Output = Result<String, ApiError>> + Send {
        std::future::ready(self.reply(format!("GET {path}"), ""))
    }
    fn post(&self, path: &str, body: String) -> impl Future<Output = Result<String, ApiError>> + Send {
        std::future::ready(self.reply(format!("POST {path}"), &body))
    }
}

const ONE: &str = r#"{"request":{"id":"c1","login":"hassan","type":"crm.user","workspace":"mkan","payload":{},"status":"pending","note":null,"decidedBy":null,"createdAt":"a","updatedAt":"b","doneAt":null},"created":true}"#;

#[tokio::test]
async fn a_request_posts_type_and_workspace() {
    let api = Mock::ok(ONE);
    let got = create(&api, "crm.user", Some("mkan")).await.unwrap();
    assert_eq!((got.id.as_str(), got.status, got.workspace.as_deref()), ("c1", RequestStatus::Pending, Some("mkan")));
    let seen = api.seen.lock().unwrap();
    assert_eq!(seen[0].0, "POST /api/machine/requests");
    let v: serde_json::Value = serde_json::from_str(&seen[0].1).unwrap();
    assert_eq!(v["type"], "crm.user");
    assert_eq!(v["payload"]["workspace"], "mkan");
}

#[tokio::test]
async fn a_request_without_a_workspace_sends_an_empty_payload() {
    let api = Mock::ok(ONE);
    create(&api, "github.invite", None).await.unwrap();
    let v: serde_json::Value = serde_json::from_str(&api.seen.lock().unwrap()[0].1).unwrap();
    assert_eq!(v["payload"], serde_json::json!({}));
}

#[tokio::test]
async fn bad_requests_never_reach_the_network() {
    let api = Mock::ok(ONE);
    assert!(create(&api, "rm.rf", None).await.is_err());
    assert!(create(&api, "crm.user", None).await.is_err());
    assert!(create(&api, "crm.user", Some("Mkan/../x")).await.is_err());
    assert!(decide(&api, "../x", "approve", None).await.is_err());
    assert!(decide(&api, "c1", "maybe", None).await.is_err());
    assert!(api.seen.lock().unwrap().is_empty());
}

#[tokio::test]
async fn deciding_posts_to_the_request_and_a_403_is_forbidden() {
    let api = Mock::ok(ONE);
    decide(&api, "c1", "approve", Some(" ok ")).await.unwrap();
    {
        let seen = api.seen.lock().unwrap();
        assert_eq!(seen[0].0, "POST /api/machine/requests/c1/decide");
        let v: serde_json::Value = serde_json::from_str(&seen[0].1).unwrap();
        assert_eq!((v["decision"].as_str(), v["note"].as_str()), (Some("approve"), Some("ok")));
    }
    let denied = Mock::status(403);
    assert!(matches!(decide(&denied, "c1", "decline", None).await, Err(NetError::Forbidden)));
    let conflict = Mock::status(409);
    assert!(matches!(decide(&conflict, "c1", "decline", None).await, Err(NetError::Api(_))));
}

#[tokio::test]
async fn my_requests_read_every_status_even_a_new_one() {
    let body = r#"{"requests":[{"id":"a","login":"x","type":"mailbox","workspace":null,"status":"done"},{"id":"b","login":"x","type":"mailbox","status":"snoozed"}]}"#;
    let got = mine(&Mock::ok(body)).await.unwrap();
    assert_eq!(got.iter().map(|r| r.status).collect::<Vec<_>>(), vec![RequestStatus::Done, RequestStatus::Unknown]);
}

#[test]
fn names_and_ids_are_checked() {
    assert!(valid_workspace("mkan") && valid_workspace("a-1"));
    assert!(!valid_workspace("") && !valid_workspace("A") && !valid_workspace("a/b") && !valid_workspace(&"a".repeat(41)));
    assert!(valid_request_id("cm3x_Y-1") && !valid_request_id("") && !valid_request_id("a/b") && !valid_request_id("a b"));
}
