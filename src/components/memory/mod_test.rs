use std::{future::Future, sync::Mutex};

use serde_json::json;

use super::*;

fn proposal(id: &str, created: &str, status: &str, can_decide: bool) -> serde_json::Value {
    json!({
        "id": id, "author": "hassan", "department": null, "slug": "pilot-price", "title": "Pilot price",
        "type": "project", "body": "**24 SAR a student.**", "status": status, "decidedBy": null,
        "decidedAt": null, "reason": null, "appliedSha": null, "createdAt": created, "canDecide": can_decide
    })
}

/// Records every call and answers from a canned reply.
struct Server {
    reply: Result<String, u16>,
    seen: Mutex<Vec<(String, Option<serde_json::Value>)>>,
}

impl Server {
    fn ok(v: &serde_json::Value) -> Self {
        Self { reply: Ok(v.to_string()), seen: Mutex::new(Vec::new()) }
    }
    fn status(code: u16) -> Self {
        Self { reply: Err(code), seen: Mutex::new(Vec::new()) }
    }
    fn answer(&self) -> Result<String, ApiError> {
        self.reply.clone().map_err(|status| ApiError::Status { status, body: "{}".into() })
    }
}

impl Api for Server {
    fn get(&self, path: &str) -> impl Future<Output = Result<String, ApiError>> + Send {
        self.seen.lock().unwrap().push((path.to_owned(), None));
        std::future::ready(self.answer())
    }
    fn post(&self, path: &str, body: String) -> impl Future<Output = Result<String, ApiError>> + Send {
        self.seen.lock().unwrap().push((path.to_owned(), serde_json::from_str(&body).ok()));
        std::future::ready(self.answer())
    }
}

#[test]
fn slugs_are_kebab_case() {
    for ok in ["a", "pilot-price", "k6972-fair-room", "2026-12-03-x"] {
        assert!(valid_slug(ok), "{ok}");
    }
    let long = "a".repeat(65);
    for bad in ["", "-a", "a-", "a--b", "A", "a_b", "a b", "../x", "a/b", "ب", long.as_str()] {
        assert!(!valid_slug(bad), "{bad}");
    }
}

#[test]
fn a_proposal_is_checked_before_it_leaves() {
    let ok = proposal_body(" Pilot price ", "pilot-price", "project", " **24 SAR.** ", Some("sales")).unwrap();
    assert_eq!(
        ok,
        json!({ "title": "Pilot price", "slug": "pilot-price", "type": "project", "body": "**24 SAR.**", "department": "sales" })
    );
    assert!(proposal_body("t", "s", "reference", "b", None).unwrap().get("department").is_none());
    let long_title = "x".repeat(121);
    let long_body = "x".repeat(8193);
    for (t, s, k, b, d) in [
        ("", "s", "user", "b", None),
        (long_title.as_str(), "s", "user", "b", None),
        ("t", "Bad Slug", "user", "b", None),
        ("t", "s", "secret", "b", None),
        ("t", "s", "user", "  ", None),
        ("t", "s", "user", long_body.as_str(), None),
        ("t", "s", "user", "b", Some("../x")),
    ] {
        assert!(proposal_body(t, s, k, b, d).is_err(), "{t:?} {s:?} {k:?}");
    }
    // 8192 characters is the edge, counted in characters, not bytes.
    assert!(proposal_body("t", "s", "user", &"ب".repeat(8192), None).is_ok());
}

#[test]
fn a_decision_is_checked_before_it_leaves() {
    assert_eq!(decision_body("p_1", "accept", None).unwrap(), json!({ "id": "p_1", "decision": "accept" }));
    assert_eq!(
        decision_body("p_1", "reject", Some(" duplicate ")).unwrap(),
        json!({ "id": "p_1", "decision": "reject", "reason": "duplicate" })
    );
    assert!(decision_body("p_1", "reject", Some("  ")).unwrap().get("reason").is_none());
    assert!(decision_body("", "accept", None).is_err());
    assert!(decision_body("a/b", "accept", None).is_err());
    assert!(decision_body("p", "maybe", None).is_err());
    assert!(decision_body("p", "reject", Some(&"x".repeat(501))).is_err());
}

#[tokio::test]
async fn propose_posts_to_kun_and_returns_the_proposal() {
    let api = Server::ok(&json!({ "proposal": proposal("p1", "2026-12-03T10:00:00Z", "pending", false) }));
    let got = propose_with(&api, "Pilot price", "pilot-price", "project", "**24 SAR.**", None).await.unwrap();
    assert_eq!((got.id.as_str(), got.kind.as_str(), got.status.as_str()), ("p1", "project", "pending"));
    let seen = api.seen.lock().unwrap();
    assert_eq!(seen[0].0, "/api/machine/brain/proposals");
    assert_eq!(seen[0].1.as_ref().unwrap()["slug"], "pilot-price");
}

#[tokio::test]
async fn a_bad_proposal_never_reaches_kun() {
    let api = Server::status(500);
    assert!(propose_with(&api, "t", "Bad", "user", "b", None).await.is_err());
    assert!(decide_with(&api, "p", "nope", None).await.is_err());
    assert_eq!(api.seen.lock().unwrap().len(), 0);
}

#[tokio::test]
async fn list_is_newest_first() {
    let api = Server::ok(&json!({ "proposals": [
        proposal("old", "2026-12-01T10:00:00Z", "applied", false),
        proposal("new", "2026-12-03T10:00:00Z", "pending", true),
    ]}));
    let got = list_with(&api).await.unwrap();
    assert_eq!(got.iter().map(|p| p.id.as_str()).collect::<Vec<_>>(), ["new", "old"]);
    assert!(got[0].can_decide && !got[1].can_decide);
    assert_eq!(api.seen.lock().unwrap()[0].0, "/api/machine/brain/proposals");
}

#[tokio::test]
async fn decide_posts_the_decision_and_a_403_reads_plainly() {
    let api = Server::ok(&json!({ "proposal": proposal("p1", "2026-12-03T10:00:00Z", "accepted", true) }));
    let got = decide_with(&api, "p1", "accept", None).await.unwrap();
    assert_eq!(got.status, "accepted");
    {
        let seen = api.seen.lock().unwrap();
        assert_eq!(seen[0].0, "/api/machine/brain/decide");
        assert_eq!(seen[0].1.as_ref().unwrap(), &json!({ "id": "p1", "decision": "accept" }));
    }
    let denied = Server::status(403);
    let e = decide_with(&denied, "p1", "reject", Some("no")).await.unwrap_err();
    assert!(e.to_string().contains("may not decide"), "{e}");
}

#[test]
fn the_answer_decodes_with_missing_optional_fields() {
    let p: BrainProposal = serde_json::from_value(json!({
        "id": "p", "author": "a", "slug": "s", "title": "T", "type": "user", "body": "b",
        "status": "pending", "createdAt": "2026-12-03T10:00:00Z"
    }))
    .unwrap();
    assert!(p.department.is_none() && !p.can_decide);
}
