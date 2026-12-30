use std::sync::{Arc, atomic::AtomicBool};

use super::*;
use crate::voice::types::ChatTurn;

fn req(lang: &str) -> BrainRequest {
    BrainRequest {
        text: "what is next".into(),
        lang: lang.into(),
        history: vec![ChatTurn { role: "user".into(), text: "hi".into() }, ChatTurn { role: "assistant".into(), text: "hello".into() }],
        dept: Some("tech".into()),
        repo: None,
        sub: None,
        block: None,
        now: None,
        screen: None,
        time: None,
        chat: Vec::new(),
        computer: false,
        cancel: Arc::new(AtomicBool::new(false)),
    }
}

#[test]
fn the_four_event_types_parse() {
    assert_eq!(parse_line(r#"data: {"type":"delta","text":"Hi "}"#), Some(Wire::Delta("Hi ".into())));
    assert_eq!(parse_line(r#"data:{"type":"handoff","dept":"tech","text":"fix it"}"#), Some(Wire::Handoff { dept: "tech".into(), text: "fix it".into() }));
    assert_eq!(parse_line("data: {\"type\":\"done\"}\r"), Some(Wire::Done));
    assert_eq!(parse_line(r#"data: {"type":"error","reason":"cap"}"#), Some(Wire::Error("cap".into())));
}

#[test]
fn anything_else_is_ignored() {
    for line in ["", ": keep-alive", "event: message", "data: not json", r#"data: {"type":"weird"}"#, r#"data: {"type":"delta"}"#, r#"data: {"type":"handoff","dept":"tech"}"#] {
        assert_eq!(parse_line(line), None, "{line}");
    }
}

#[test]
fn lines_are_rebuilt_across_chunks_even_inside_a_character() {
    let mut l = Lines::default();
    let line = "data: {\"type\":\"delta\",\"text\":\"مرحبا\"}\n";
    let bytes = line.as_bytes();
    // cut in the middle of an Arabic letter
    let cut = line.find('م').unwrap() + 1;
    assert_eq!(l.push(&bytes[..cut]).len(), 0);
    let got = l.push(&[&bytes[cut..], b"data: {\"type\":\"done\"}\n\ndata: tail"].concat());
    assert_eq!(parse_line(&got[0]), Some(Wire::Delta("مرحبا".into())));
    assert_eq!(parse_line(&got[1]), Some(Wire::Done));
    assert_eq!(got.len(), 3, "{got:?}");
    assert!(l.push(b"\n").iter().any(|s| s == "data: tail"));
}

#[test]
fn the_request_body_is_the_contract() {
    let v: serde_json::Value = serde_json::from_str(&request_body(&req("ar"))).unwrap();
    assert_eq!(v["text"], "what is next");
    assert_eq!(v["lang"], "ar");
    assert_eq!(v["dept"], "tech");
    assert!(v.get("repo").is_none(), "an unset field is left out, never null: {v}");
    assert!(v.get("sub").is_none() && v.get("block").is_none());
    assert_eq!(v["history"][1], serde_json::json!({ "role": "assistant", "text": "hello" }));
}

#[test]
fn the_local_prompt_is_spoken_style_in_the_persons_language() {
    let m = local_messages(&req("ar"));
    assert_eq!(m[0]["role"], "system");
    let sys = m[0]["content"].as_str().unwrap();
    assert!(sys.contains("Arabic") && sys.contains("no markdown"), "{sys}");
    assert!(local_messages(&req("en"))[0]["content"].as_str().unwrap().contains("English"));
    assert_eq!(m.len(), 4);
    assert_eq!(m[3], serde_json::json!({ "role": "user", "content": "what is next" }));
    assert_eq!(m[2]["role"], "assistant");
}

#[test]
fn no_place_set_sends_only_text_lang_and_history() {
    let mut r = req("en");
    r.dept = None;
    let v: serde_json::Value = serde_json::from_str(&request_body(&r)).unwrap();
    let mut keys: Vec<&str> = v.as_object().unwrap().keys().map(String::as_str).collect();
    keys.sort_unstable();
    assert_eq!(keys, ["history", "lang", "text"]);
    assert!(!request_body(&r).contains("null"));
}

#[test]
fn every_place_set_is_sent_as_text() {
    let mut r = req("en");
    (r.repo, r.sub, r.block) = (Some("machine".into()), Some("desktop".into()), Some("voice".into()));
    let v: serde_json::Value = serde_json::from_str(&request_body(&r)).unwrap();
    assert_eq!((&v["dept"], &v["repo"], &v["sub"], &v["block"]), (&"tech".into(), &"machine".into(), &"desktop".into(), &"voice".into()));
}

#[test]
fn the_warm_body_leaves_unset_places_out_too() {
    let v = with_place(serde_json::json!({ "lang": "ar" }), [&Some("video".to_owned()), &None, &None, &None]);
    assert_eq!(v, serde_json::json!({ "lang": "ar", "dept": "video" }));
}

#[test]
fn the_video_note_goes_in_the_body_only_when_it_is_ready() {
    let mut r = req("en");
    let plain = request_body(&r);
    assert!(!plain.contains("\"now\""), "{plain}");
    r.now = Some("Open film: intro (hogwarts). Next stage: edit.".into());
    let v: serde_json::Value = serde_json::from_str(&request_body(&r)).unwrap();
    assert_eq!(v["now"], "Open film: intro (hogwarts). Next stage: edit.");
    assert_eq!(v["text"], "what is next");
    r.now = Some(String::new());
    assert_eq!(request_body(&r), plain);
}

#[test]
fn the_note_is_set_once_and_read_without_waiting() {
    let n = NowNote::default();
    assert_eq!(n.get(), None);
    n.set("a".into());
    n.set("b".into());
    assert_eq!(n.clone().get().as_deref(), Some("a"));
}

/// The whole road, by hand: `cargo test --lib voice::talk::tests::live -- --ignored --nocapture`. It asks kun one short
/// question with this computer's own token, from a chat with nothing selected (the turn that was refused: machine#216).
#[test]
#[ignore = "calls kun with this computer's token and spends a little of the voice budget"]
fn live_a_turn_asked_from_nowhere_is_answered() {
    let ask = BrainRequest { text: "Say hello in five words.".into(), history: Vec::new(), dept: None, ..req("en") };
    let mut events = Vec::new();
    let asked = std::time::Instant::now();
    TalkBrain.run(&ask, &mut |e| events.push((asked.elapsed().as_millis(), e)));
    println!("{events:#?}");
    assert!(events.iter().any(|(_, e)| matches!(e, BrainEvent::Delta(_))), "no words");
    assert!(matches!(events.last(), Some((_, BrainEvent::Done(ReplySource::Haiku)))), "not answered by kun");
    assert!(!events.iter().any(|(_, e)| matches!(e, BrainEvent::Error { .. })));
}

#[test]
fn the_computer_signal_carries_no_words_and_is_offered_only_when_ready() {
    assert_eq!(parse_line(r#"data: {"type":"computer","text":"delete it"}"#), Some(Wire::Computer));
    assert!(!request_body(&req("en")).contains("computer"));
    let body: Value = serde_json::from_str(&request_body(&BrainRequest { computer: true, ..req("en") })).unwrap();
    assert_eq!(body["computer"], json!(true));
}
