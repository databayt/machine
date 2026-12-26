use super::{Request, read_answer, refusal};

#[test]
fn every_refusal_is_its_own_plain_sentence() {
    let say = |status, code: &str| refusal(status, &format!("{{\"error\":\"{code}\"}}"));
    let all = [say(400, "bad_request"), say(429, "cap"), say(429, "daily"), say(422, "refused"), say(503, "unavailable"), say(502, "failed"), say(401, "unauthorized")];
    for (i, one) in all.iter().enumerate() {
        assert!(!one.contains("answered") && !all[..i].contains(one), "{one}");
    }
    assert!(refusal(403, "nonsense").contains("sign in again"));
    assert!(refusal(500, "<html>").contains("answered 500"));
}

#[test]
fn a_picture_answer_is_decoded_bounded_and_named_by_its_type() {
    let body = |ok: bool, kind: &str, b64: &str| serde_json::json!({ "ok": ok, "b64": b64, "mediaType": kind, "model": "m", "costMicroUsd": 1 }).to_string();
    for (kind, ext) in [("image/png", "png"), ("image/jpeg", "jpg"), ("image/webp", "webp")] {
        assert_eq!(read_answer(body(true, kind, "aGVsbG8=").as_bytes(), 5).unwrap(), (b"hello".to_vec(), ext));
    }
    assert!(read_answer(body(true, "image/png", "aGVsbG8=").as_bytes(), 4).unwrap_err().contains("too large"));
    for bad in [body(true, "text/html", "aGVsbG8="), body(false, "image/png", "aGVsbG8="), body(true, "image/png", "***"), body(true, "image/png", ""), "{}".to_owned()] {
        assert!(read_answer(bad.as_bytes(), 100).is_err(), "{bad}");
    }
}

#[test]
fn a_request_without_a_ratio_does_not_name_one() {
    assert_eq!(serde_json::to_value(Request { prompt: "a", ratio: None }).unwrap(), serde_json::json!({ "prompt": "a" }));
    assert_eq!(serde_json::to_value(Request { prompt: "a", ratio: Some("16:9") }).unwrap(), serde_json::json!({ "prompt": "a", "ratio": "16:9" }));
}
