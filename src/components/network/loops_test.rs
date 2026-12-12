use std::sync::Mutex;

use serde_json::json;

use super::*;

/// Records `VERB path body` and answers with one canned result.
struct Mock {
    seen: Mutex<Vec<String>>,
    answer: Result<String, (u16, String)>,
}

impl Mock {
    fn reply(&self, line: String) -> Result<String, ApiError> {
        self.seen.lock().unwrap().push(line);
        self.answer.clone().map_err(|(status, body)| ApiError::Status { status, body })
    }
}

impl Api for Mock {
    async fn get(&self, path: &str) -> Result<String, ApiError> {
        self.reply(format!("GET {path}"))
    }
    async fn post(&self, path: &str, body: String) -> Result<String, ApiError> {
        self.reply(format!("POST {path} {body}"))
    }
    async fn put(&self, path: &str, body: String) -> Result<String, ApiError> {
        self.reply(format!("PUT {path} {body}"))
    }
}

fn mock(answer: Result<&str, (u16, &str)>) -> Mock {
    Mock { seen: Mutex::new(Vec::new()), answer: answer.map(str::to_owned).map_err(|(s, b)| (s, b.to_owned())) }
}

#[tokio::test]
async fn a_get_and_a_put_reach_the_loops_route_and_return_the_document() {
    let doc = r#"{"loop":"social","version":3,"config":{}}"#;
    let api = mock(Ok(doc));
    let got = loop_config_with(&api, "social", "GET", None).await.unwrap();
    assert_eq!(got["version"], 3);
    let body = json!({"baseVersion": 3, "config": {"numbers": {"stockFloor": 5}}});
    loop_config_with(&api, "social", "PUT", Some(body)).await.unwrap();
    let seen = api.seen.lock().unwrap();
    assert_eq!(seen[0], "GET /api/machine/loops/social/config");
    assert!(seen[1].starts_with("PUT /api/machine/loops/social/config {"));
    assert!(seen[1].contains("\"baseVersion\":3"));
}

#[tokio::test]
async fn a_409_403_and_400_come_back_typed_with_kuns_body() {
    let conflict = mock(Err((409, r#"{"error":"version_conflict","current":{"loop":"outreach","version":4}}"#)));
    let body = json!({"baseVersion": 3, "config": {}});
    let e = loop_config_with(&conflict, "outreach", "PUT", Some(body.clone())).await.unwrap_err();
    assert_eq!(e.status, Some(409));
    assert_eq!(e.message, "version_conflict");
    assert_eq!(e.body.unwrap()["current"]["version"], 4);
    let forbidden = mock(Err((403, r#"{"error":"forbidden"}"#)));
    assert_eq!(loop_config_with(&forbidden, "outreach", "PUT", Some(body.clone())).await.unwrap_err().status, Some(403));
    let bad = mock(Err((400, r#"{"error":"bad_request","details":["x"]}"#)));
    let e = loop_config_with(&bad, "outreach", "PUT", Some(body)).await.unwrap_err();
    assert_eq!((e.status, e.body.unwrap()["details"][0].clone()), (Some(400), json!("x")));
}

#[tokio::test]
async fn nothing_but_the_two_loops_and_a_whole_put_is_sent() {
    let api = mock(Ok("{}"));
    assert!(loop_config_with(&api, "support", "GET", None).await.is_err());
    assert!(loop_config_with(&api, "../x", "GET", None).await.is_err());
    assert!(loop_config_with(&api, "social", "DELETE", None).await.is_err());
    assert!(loop_config_with(&api, "social", "PUT", None).await.is_err());
    assert!(loop_config_with(&api, "social", "PUT", Some(json!({"config": {}}))).await.is_err());
    assert!(loop_config_with(&api, "social", "PUT", Some(json!({"baseVersion": 1, "config": 5}))).await.is_err());
    assert!(api.seen.lock().unwrap().is_empty());
}

#[tokio::test]
async fn a_transport_that_cannot_put_says_so() {
    struct GetOnly;
    impl Api for GetOnly {
        async fn get(&self, _: &str) -> Result<String, ApiError> {
            Ok("{}".into())
        }
        async fn post(&self, _: &str, _: String) -> Result<String, ApiError> {
            Ok("{}".into())
        }
    }
    let e = loop_config_with(&GetOnly, "social", "PUT", Some(json!({"baseVersion": 1, "config": {}}))).await.unwrap_err();
    assert_eq!(e.status, None);
}
