#![allow(clippy::unused_async_trait_impl)] // the `Api` mock implements async trait methods that never await

use std::sync::Mutex;

use super::{suggest::*, types::SalesError, words::*};
use crate::network::api::{Api, ApiError};

const ID: &str = "123e4567-e89b-12d3-a456-426614174000";

/// A canned kun: answers by `METHOD path`, records every call with its body.
struct Mock {
    answers: Vec<(String, Result<String, ApiError>)>,
    calls: Mutex<Vec<(String, String)>>,
}

impl Mock {
    fn new(answers: Vec<(&str, Result<&str, ApiError>)>) -> Self {
        Self { answers: answers.into_iter().map(|(k, v)| (k.to_owned(), v.map(str::to_owned))).collect(), calls: Mutex::new(Vec::new()) }
    }
    #[allow(clippy::needless_pass_by_value)]
    fn call(&self, key: String, body: String) -> Result<String, ApiError> {
        self.calls.lock().unwrap().push((key.clone(), body));
        match self.answers.iter().find(|(k, _)| *k == key) {
            Some((_, Ok(t))) => Ok(t.clone()),
            Some((_, Err(ApiError::Status { status, body }))) => Err(ApiError::Status { status: *status, body: body.clone() }),
            Some((_, Err(e))) => Err(ApiError::Transport(e.to_string())),
            None => Err(ApiError::Status { status: 404, body: "{}".to_owned() }),
        }
    }
    fn sent(&self) -> Vec<String> {
        self.calls.lock().unwrap().iter().map(|(k, _)| k.clone()).collect()
    }
}

impl Api for Mock {
    async fn get(&self, path: &str) -> Result<String, ApiError> {
        self.call(format!("GET {path}"), String::new())
    }
    async fn post(&self, path: &str, body: String) -> Result<String, ApiError> {
        self.call(format!("POST {path}"), body)
    }
    async fn patch(&self, path: &str, body: String) -> Result<String, ApiError> {
        self.call(format!("PATCH {path}"), body)
    }
    async fn delete(&self, path: &str, body: String) -> Result<String, ApiError> {
        self.call(format!("DELETE {path}"), body)
    }
}

fn block_on<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(f)
}

fn status(code: u16, error: &str) -> ApiError {
    ApiError::Status { status: code, body: format!(r#"{{"error":"{error}"}}"#) }
}

fn opener() -> SuggestTarget {
    SuggestTarget::Opener { id: "email-ar@4".to_owned() }
}

fn waiting(target: &str) -> String {
    format!(r#"{{"id":"{ID}","target":{target},"before":"Hello {{school}}","body":"Hi {{school}}, see {{video}}","note":null,"by":"sara","at":"2026-12-20T10:00:00Z","state":"waiting","decidedBy":null,"decidedAt":null,"reason":null}}"#)
}

const OPENER_TARGET: &str = r#"{"kind":"opener","id":"email-ar@4"}"#;
const FUNNEL_TARGET: &str = r#"{"kind":"funnel","brand":"hogwarts","path":"first.silence.0.ar"}"#;

fn list_of(items: &[String]) -> String {
    format!(r#"{{"suggestions":[{}]}}"#, items.join(","))
}

#[test]
fn a_target_goes_over_the_wire_as_kun_writes_it() {
    assert_eq!(serde_json::to_string(&opener()).unwrap(), OPENER_TARGET);
    let t: SuggestTarget = serde_json::from_str(FUNNEL_TARGET).unwrap();
    assert_eq!(t, SuggestTarget::Funnel { brand: "hogwarts".to_owned(), path: "first.silence.0.ar".to_owned() });
}

#[test]
fn a_suggestion_is_checked_before_it_leaves() {
    let ok = |t: &SuggestTarget, body: &str| check_new(t, "before", body, None);
    assert!(ok(&opener(), "Hi {school}, {video} and {deck}").is_ok());
    assert!(ok(&opener(), "Hi {name}").is_err(), "only the three blanks");
    assert!(ok(&opener(), "   ").is_err());
    assert!(ok(&opener(), &"x".repeat(4001)).is_err());
    assert!(ok(&opener(), "bell\u{7}").is_err());
    assert!(ok(&opener(), "two\nlines").is_ok());
    assert!(ok(&SuggestTarget::Opener { id: "../x".into() }, "a").is_err());
    let funnel = |brand: &str, path: &str| SuggestTarget::Funnel { brand: brand.into(), path: path.into() };
    assert!(ok(&funnel("hogwarts", "first.ar"), "a {name} blank is kun's to judge").is_ok());
    assert!(ok(&funnel("acme", "first.ar"), "a").is_err());
    assert!(ok(&funnel("kun", "first..ar"), "a").is_err());
    assert!(ok(&funnel("kun", "../first"), "a").is_err());
    assert!(check_new(&opener(), "b", "a", Some(&"n".repeat(501))).is_err());
}

#[test]
fn suggest_posts_and_reads_back_the_suggestion() {
    let answer = format!(r#"{{"ok":true,"suggestion":{}}}"#, waiting(OPENER_TARGET));
    let m = Mock::new(vec![("POST /api/machine/sales/suggestions", Ok(&answer))]);
    let s = block_on(suggest(&m, &opener(), "Hello {school}", "Hi {school}, see {video}", Some(" shorter "))).unwrap();
    assert_eq!((s.id.as_str(), s.state.as_str(), s.by.as_str()), (ID, "waiting", "sara"));
    let body: serde_json::Value = serde_json::from_str(&m.calls.lock().unwrap()[0].1).unwrap();
    assert_eq!(body["target"]["kind"], "opener");
    assert_eq!(body["note"], "shorter");
    let m = Mock::new(vec![]);
    assert!(block_on(suggest(&m, &opener(), "b", "Hi {nope}", None)).is_err());
    assert!(m.sent().is_empty());
    assert_eq!(block_on(suggest(&m, &opener(), "b", "Hi", None)).unwrap_err().to_string(), "kun does not have this yet");
}

#[test]
fn the_list_is_newest_first_and_drops_what_it_cannot_read() {
    let newer = waiting(FUNNEL_TARGET).replace("2026-12-20", "2026-12-21").replace(ID, "223e4567-e89b-12d3-a456-426614174000");
    let junk = waiting(OPENER_TARGET).replace(ID, "not-a-uuid");
    let odd = waiting(r#"{"kind":"funnel","brand":"acme","path":"x"}"#);
    let all = parse_list(&list_of(&[waiting(OPENER_TARGET), newer, junk, odd]));
    assert_eq!(all.iter().map(|s| s.id.as_str()).collect::<Vec<_>>(), ["223e4567-e89b-12d3-a456-426614174000", ID]);
    assert!(parse_list("nope").is_empty());
}

async fn no_edit(_: String, _: String) -> Result<(), SalesError> {
    Err(SalesError::Run("the edit must not run".to_owned()))
}

#[test]
fn accepting_an_opener_edits_first_then_tells_kun() {
    let patched = waiting(OPENER_TARGET).replace("waiting", "accepted");
    let m = Mock::new(vec![
        ("GET /api/machine/sales/suggestions", Ok(&list_of(&[waiting(OPENER_TARGET)]))),
        ("PATCH /api/machine/sales/suggestions", Ok(&format!(r#"{{"ok":true,"suggestion":{patched}}}"#))),
    ]);
    let edits = Mutex::new(Vec::new());
    let s = block_on(decide(&m, false, ID, true, None, |_| true, |id, body| {
        edits.lock().unwrap().push((id, body));
        async { Ok(()) }
    }))
    .unwrap();
    assert_eq!(s.state, "accepted");
    assert_eq!(edits.lock().unwrap().as_slice(), [("email-ar@4".to_owned(), "Hi {school}, see {video}".to_owned())], "the edit uses kun's stored words");
    assert_eq!(m.sent(), ["GET /api/machine/sales/suggestions", "PATCH /api/machine/sales/suggestions"]);
    assert!(m.calls.lock().unwrap()[1].1.contains(r#""state":"accepted""#));
}

#[test]
fn an_opener_of_kuns_own_files_is_only_recorded() {
    let target = r#"{"kind":"opener","id":"hosts-en@1"}"#;
    let done = format!(r#"{{"ok":true,"suggestion":{}}}"#, waiting(target).replace("waiting", "accepted"));
    let m = Mock::new(vec![("GET /api/machine/sales/suggestions", Ok(&list_of(&[waiting(target)]))), ("PATCH /api/machine/sales/suggestions", Ok(&done))]);
    let s = block_on(decide(&m, false, ID, true, None, |_| false, no_edit)).unwrap();
    assert_eq!(s.state, "accepted");
    assert_eq!(m.sent().last().map(String::as_str), Some("PATCH /api/machine/sales/suggestions"));
    assert!(variant_listed(r#"{"variants":[{"id":"wa-ar@1"}]}"#, "wa-ar@1"));
    assert!(!variant_listed(r#"{"variants":[{"id":"wa-ar@1"}]}"#, "hosts-en@1"));
    assert!(!variant_listed("nope", "wa-ar@1"));
}

#[test]
fn kuns_refusal_codes_are_plain_sentences() {
    let says = |code: u16, body: &str| {
        let m = Mock::new(vec![("PATCH /api/machine/sales/suggestions", Err(ApiError::Status { status: code, body: body.to_owned() }))]);
        block_on(decide(&m, false, ID, false, None, |_| true, no_edit)).unwrap_err().to_string()
    };
    assert!(says(409, r#"{"error":"stale_before"}"#).contains("changed"));
    assert!(says(400, r#"{"error":"bad_blank","blank":"name"}"#).contains("{name}"));
    assert!(says(503, r#"{"error":"busy"}"#).contains("busy"));
    assert!(says(404, r#"{"error":"not_found"}"#).contains("not in the list"));
}

#[test]
fn a_failed_edit_or_another_computer_never_reaches_kun() {
    let m = Mock::new(vec![("GET /api/machine/sales/suggestions", Ok(&list_of(&[waiting(OPENER_TARGET)])))]);
    let e = block_on(decide(&m, false, ID, true, None, |_| true, no_edit)).unwrap_err();
    assert_eq!(e.to_string(), "the edit must not run");
    let e = block_on(decide(&m, true, ID, true, None, |_| true, no_edit)).unwrap_err();
    assert_eq!(e.to_string(), "an opener is accepted on the Mac that sends it");
    assert!(m.sent().iter().all(|c| c.starts_with("GET")), "no PATCH after a failed edit");
}

#[test]
fn declining_and_funnel_parts_need_no_local_edit() {
    let done = |state: &str, t: &str| format!(r#"{{"ok":true,"suggestion":{}}}"#, waiting(t).replace("waiting", state));
    let m = Mock::new(vec![("PATCH /api/machine/sales/suggestions", Ok(&done("declined", OPENER_TARGET)))]);
    let s = block_on(decide(&m, true, ID, false, Some(" too long "), |_| true, no_edit)).unwrap();
    assert_eq!(s.state, "declined");
    assert_eq!(m.sent(), ["PATCH /api/machine/sales/suggestions"], "a decline does not even read the list");
    assert!(m.calls.lock().unwrap()[0].1.contains(r#""reason":"too long""#));
    let m = Mock::new(vec![
        ("GET /api/machine/sales/suggestions", Ok(&list_of(&[waiting(FUNNEL_TARGET)]))),
        ("PATCH /api/machine/sales/suggestions", Ok(&done("accepted", FUNNEL_TARGET))),
    ]);
    assert_eq!(block_on(decide(&m, true, ID, true, None, |_| true, no_edit)).unwrap().state, "accepted");
}

#[test]
fn decide_says_why_kun_refused() {
    let m = Mock::new(vec![("PATCH /api/machine/sales/suggestions", Err(status(403, "forbidden")))]);
    assert_eq!(block_on(decide(&m, false, ID, false, None, |_| true, no_edit)).unwrap_err().to_string(), "only the owner's Mac may decide a suggestion");
    let m = Mock::new(vec![("PATCH /api/machine/sales/suggestions", Err(status(409, "not_waiting")))]);
    assert_eq!(block_on(decide(&m, false, ID, false, None, |_| true, no_edit)).unwrap_err().to_string(), "that suggestion is not waiting any more");
    let gone = Mock::new(vec![("GET /api/machine/sales/suggestions", Ok(&list_of(&[])))]);
    assert!(block_on(decide(&gone, false, ID, true, None, |_| true, no_edit)).is_err());
    assert!(matches!(block_on(decide(&gone, false, "nope", true, None, |_| true, no_edit)), Err(SalesError::Bad(_))));
    assert!(matches!(block_on(decide(&gone, false, ID, false, Some(&"r".repeat(501)), |_| true, no_edit)), Err(SalesError::Bad(_))));
}

#[test]
fn remove_sends_the_id_and_nothing_else() {
    let m = Mock::new(vec![("DELETE /api/machine/sales/suggestions", Ok(r#"{"ok":true}"#))]);
    block_on(remove(&m, ID)).unwrap();
    assert_eq!(m.calls.lock().unwrap()[0].1, format!(r#"{{"id":"{ID}"}}"#));
    assert!(matches!(block_on(remove(&m, "../x")), Err(SalesError::Bad(_))));
    assert_eq!(m.sent().len(), 1);
}

#[test]
fn the_funnel_and_the_openers_are_read_as_given() {
    let funnel = r#"{"brands":[{"brand":"hogwarts","version":2,"stages":[{"id":"first","goal":{"ar":"أ","en":"Reply"},"owner":"loop",
      "parts":[{"path":"first.ar","label":{"ar":"نص","en":"Text"},"lang":"ar","text":"Hi {school}"},{"path":"","text":"x"}]}]},
      {"brand":"acme","version":1,"stages":[]}]}"#;
    let m = Mock::new(vec![("GET /api/machine/sales/funnel", Ok(funnel))]);
    let f = block_on(super::words::funnel(&m)).unwrap();
    assert_eq!((f.len(), f[0].version, f[0].stages[0].parts.len(), f[0].stages[0].goal.en.as_str()), (1, 2, 1, "Reply"));
    assert_eq!(block_on(super::words::funnel(&Mock::new(vec![]))).unwrap_err().to_string(), "kun does not have this yet");
    let items = r#"{"items":[{"brand":"mkan","lane":"hosts","id":"h1","lang":"en","channel":"whatsapp","angle":null,"active":false,"text":"b"},
      {"brand":"mkan","lane":"hosts","id":"h2","lang":"en","channel":"whatsapp","angle":"price","active":true,"text":"a"},
      {"brand":"mkan","lane":"hosts","id":"h3","lang":"en","channel":"email","active":null,"text":"c"}]}"#;
    let m = Mock::new(vec![("GET /api/machine/sales/openers?brand=mkan", Ok(items)), ("GET /api/machine/sales/openers", Ok(items))]);
    let o = block_on(openers(&m, Some("mkan"))).unwrap();
    assert_eq!(o.iter().map(|x| x.id.as_str()).collect::<Vec<_>>(), ["h2", "h1", "h3"], "the ones in use first");
    assert_eq!(o[0].angle.as_deref(), Some("price"));
    assert_eq!(block_on(openers(&m, None)).unwrap().len(), 3);
    assert!(matches!(block_on(openers(&m, Some("a&b=c"))), Err(SalesError::Bad(_))));
    assert_eq!(m.sent(), ["GET /api/machine/sales/openers?brand=mkan", "GET /api/machine/sales/openers"]);
}

#[test]
fn me_carries_the_persons_login_as_kun_knows_it() {
    use super::{actions::me_of, types::Me};
    assert_eq!(me_of("moed".to_owned(), true), Me { login: "moed".to_owned(), teammate: true });
    let kun = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(kun.path().join("machines")).unwrap();
    std::fs::write(kun.path().join("machines/moed.json"), r#"{"login":"moed","github":"moedck","departments":[]}"#).unwrap();
    let r = crate::profile::resolve_in(kun.path(), "moedck", crate::driver::DriverKind::Claude).unwrap();
    assert_eq!(me_of(r.profile.login, false).login, "moed", "an aliased computer is its person");
}
