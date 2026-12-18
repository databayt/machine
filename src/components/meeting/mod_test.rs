#![allow(clippy::unused_async_trait_impl)] // the fakes implement async trait methods, so `async` is forced and nothing awaits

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
        answer: answer
            .map(str::to_owned)
            .map_err(|(s, b)| (s, b.to_owned())),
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
            guest_url: None,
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
        assert!(
            matches!(join_with(&api, uid).await, Err(MeetError::Invalid(_))),
            "{uid:?}"
        );
    }
    assert!(api.sent.lock().unwrap().is_empty());
    let long = "é".repeat(255);
    assert!(!matches!(
        join_with(&api, &long).await,
        Err(MeetError::Invalid(_))
    ));
}

#[tokio::test]
async fn a_ticket_may_carry_a_guest_url_and_may_not() {
    let with = canned(Ok(
        r#"{"url":"wss://m","token":"t","room":"r","expiresAt":"e","guestUrl":"https://kun.databayt.org/en/meet/machine-aa?k=bb"}"#,
    ));
    let t = join_with(&with, "u").await.unwrap();
    assert_eq!(
        t.guest_url.as_deref(),
        Some("https://kun.databayt.org/en/meet/machine-aa?k=bb")
    );
    let without = canned(Ok(
        r#"{"url":"wss://m","token":"t","room":"r","expiresAt":"e"}"#,
    ));
    assert_eq!(join_with(&without, "u").await.unwrap().guest_url, None);
}

#[tokio::test]
async fn a_link_is_asked_for_by_uid_and_language() {
    let api = canned(Ok(
        r#"{"room":"machine-aa","guestUrl":"https://kun.databayt.org/ar/meet/machine-aa?k=bb"}"#,
    ));
    let l = link_with(&api, "uid-1@kun", "ar").await.unwrap();
    assert_eq!(
        l,
        MeetLink {
            room: "machine-aa".into(),
            guest_url: "https://kun.databayt.org/ar/meet/machine-aa?k=bb".into()
        }
    );
    let sent = api.sent.lock().unwrap();
    assert_eq!(sent[0].0, "/api/machine/meet/link");
    assert_eq!(sent[0].1, r#"{"uid":"uid-1@kun","lang":"ar"}"#);
}

#[tokio::test]
async fn an_unknown_language_is_english_and_a_bad_uid_never_reaches_kun() {
    let api = canned(Ok(r#"{"room":"r","guestUrl":"u"}"#));
    link_with(&api, "u", "fr").await.unwrap();
    assert_eq!(api.sent.lock().unwrap()[0].1, r#"{"uid":"u","lang":"en"}"#);
    let none = canned(Ok("{}"));
    assert!(matches!(
        link_with(&none, "a\nb", "en").await,
        Err(MeetError::Invalid(_))
    ));
    assert!(none.sent.lock().unwrap().is_empty());
}

#[tokio::test]
async fn a_link_503_says_meetings_are_not_set_up() {
    let api = canned(Err((503, "{}")));
    assert!(matches!(
        link_with(&api, "u", "en").await,
        Err(MeetError::NotSetUp)
    ));
}

/// Live: needs a machine token and kun deployed. `cargo +1.95 test -- --ignored live_link` with `KUN_API` set.
#[tokio::test]
#[ignore = "talks to kun.databayt.org with this machine's token"]
async fn live_link_has_the_guest_url_shape() {
    let api = HttpApi::from_process().expect("a machine token and KUN_API");
    let l = link_with(&api, "live-check-0b9f3c1e@databayt.org", "en")
        .await
        .unwrap();
    let re_ok = l
        .guest_url
        .starts_with("https://kun.databayt.org/en/meet/machine-")
        && l.guest_url.contains("?k=");
    assert!(re_ok, "{}", l.guest_url);
    let (path, key) = l.guest_url.split_once("?k=").unwrap();
    let room = path.rsplit('/').next().unwrap();
    assert_eq!(room, l.room);
    assert!(
        room.strip_prefix("machine-")
            .is_some_and(|h| h.len() == 24 && h.chars().all(|c| c.is_ascii_hexdigit())),
        "{room}"
    );
    assert_eq!(key.len(), 22, "{key}");
}
