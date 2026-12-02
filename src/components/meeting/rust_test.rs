use std::sync::Mutex;

use super::*;

/// Answers every POST with one canned result and remembers what was sent.
struct Canned {
    answer: Result<String, (u16, String)>,
    sent: Mutex<Vec<(String, String)>>,
}

impl Api for Canned {
    async fn get(&self, _path: &str) -> Result<String, ApiError> {
        Err(ApiError::Transport("no GET here".into()))
    }

    async fn post(&self, path: &str, body: String) -> Result<String, ApiError> {
        self.sent.lock().unwrap().push((path.to_owned(), body));
        self.answer
            .clone()
            .map_err(|(status, body)| ApiError::Status { status, body })
    }
}

fn canned(answer: Result<&str, (u16, &str)>) -> Canned {
    Canned {
        answer: answer.map(str::to_owned).map_err(|(s, b)| (s, b.to_owned())),
        sent: Mutex::new(Vec::new()),
    }
}

#[tokio::test]
async fn a_ticket_comes_back_and_the_uid_is_sent() {
    let api = canned(Ok(
        r#"{"url":"wss://meet.example","token":"t0k","room":"event-1","expiresAt":"2026-12-02T11:00:00Z"}"#,
    ));
    let t = join_with(&api, "uid-1@kun").await.unwrap();
    assert_eq!(
        t,
        MeetTicket {
            url: "wss://meet.example".into(),
            token: "t0k".into(),
            room: "event-1".into(),
            expires_at: "2026-12-02T11:00:00Z".into(),
        }
    );
    let sent = api.sent.lock().unwrap();
    assert_eq!(sent[0].0, "/api/machine/meet");
    assert_eq!(sent[0].1, r#"{"uid":"uid-1@kun"}"#);
}

#[tokio::test]
async fn a_503_says_meetings_are_not_set_up() {
    let api = canned(Err((503, r#"{"error":"meet_unconfigured"}"#)));
    let e = join_with(&api, "u").await.unwrap_err();
    assert!(matches!(e, MeetError::NotSetUp));
    assert_eq!(e.to_string(), "meetings are not set up on kun yet");
}

#[tokio::test]
async fn other_failures_pass_through() {
    let api = canned(Err((500, "boom")));
    let e = join_with(&api, "u").await.unwrap_err();
    assert!(e.to_string().contains("500"), "{e}");
}

#[tokio::test]
async fn a_bad_uid_never_reaches_kun() {
    let api = canned(Ok("{}"));
    for uid in ["", &"x".repeat(256), "a\nb"] {
        assert!(matches!(join_with(&api, uid).await, Err(MeetError::Invalid(_))), "{uid:?}");
    }
    assert!(api.sent.lock().unwrap().is_empty());
    let long = "é".repeat(255);
    assert!(!matches!(join_with(&api, &long).await, Err(MeetError::Invalid(_))));
}
