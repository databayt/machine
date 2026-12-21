#![allow(clippy::unused_async_trait_impl)] // the `Api` mock implements async trait methods that never await

use std::sync::Mutex;

use super::{new_today::*, out::*, remote::parse_remote_state, types::SalesError};
use crate::network::api::{Api, ApiError};

const ID: &str = "123e4567-e89b-12d3-a456-426614174000";

struct Mock {
    get: Result<String, ApiError>,
    calls: Mutex<Vec<String>>,
}

impl Api for Mock {
    async fn get(&self, path: &str) -> Result<String, ApiError> {
        self.calls.lock().unwrap().push(path.to_owned());
        match &self.get {
            Ok(t) => Ok(t.clone()),
            Err(ApiError::Status { status, body }) => Err(ApiError::Status { status: *status, body: body.clone() }),
            Err(e) => Err(ApiError::Transport(e.to_string())),
        }
    }
    async fn post(&self, _path: &str, _body: String) -> Result<String, ApiError> {
        Err(ApiError::Transport("no post".to_owned()))
    }
}

fn mock(get: Result<&str, ApiError>) -> Mock {
    Mock { get: get.map(str::to_owned), calls: Mutex::new(Vec::new()) }
}

fn block_on<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(f)
}

fn status(code: u16) -> ApiError {
    ApiError::Status { status: code, body: format!(r#"{{"error":"x{code}"}}"#) }
}

fn out_doc() -> String {
    format!(
        r#"{{"asOf":"2026-12-21T08:00:00Z","tz":"Africa/Khartoum","day":"2026-12-21","lanes":[
 {{"brand":"hogwarts","lane":"schools","channel":"email","on":true,"cap":3,"sentToday":1,
   "status":{{"do":"wait","why":"the cap is reached","needsPerson":false,"at":"2026-12-21T07:00:00Z"}},
   "sent":[{{"companyId":"{ID}","variant":"email-ar@4","kind":"opener","at":"2026-12-21T06:00:00Z","status":"sent"}},
           {{"companyId":"not an id","variant":"x","kind":"opener","at":"t","status":"sent"}}],
   "next":[{{"companyId":"{ID}","variant":"email-ar@4","kind":"followup","phone":"+000"}}],"ready":12}},
 {{"brand":"hogwarts","lane":"schools","channel":"whatsapp","on":false,"cap":0,"sentToday":0,"status":null,"sent":[],"next":[]}},
 {{"brand":"bad brand!","lane":"x","channel":"email"}}]}}"#
    )
}

#[test]
fn out_is_rebuilt_field_by_field() {
    let o = parse_out(&serde_json::from_str(&out_doc()).unwrap()).unwrap();
    assert_eq!((o.tz.as_str(), o.day.as_str(), o.lanes.len()), ("Africa/Khartoum", "2026-12-21", 2));
    let l = &o.lanes[0];
    assert_eq!((l.cap, l.sent_today, l.ready, l.on), (3, 1, 12, Some(true)));
    assert_eq!(l.status.as_ref().map(|s| (s.r#do.as_str(), s.needs_person)), Some(("wait", false)));
    assert_eq!(l.sent.len(), 1, "a row with no company id is dropped");
    assert_eq!((l.next.len(), l.next[0].kind.as_str()), (1, "followup"));
    assert!(o.lanes[1].status.is_none() && o.lanes[1].on == Some(false));
    let json = serde_json::to_string(&o).unwrap();
    assert!(!json.contains("phone") && json.contains(r#""do":"wait""#) && json.contains(r#""sentToday":1"#));
}

#[test]
fn out_keeps_at_most_twenty_next_and_forty_lanes() {
    let next: Vec<String> = (0..30).map(|_| format!(r#"{{"companyId":"{ID}","variant":"v","kind":"opener"}}"#)).collect();
    let lanes: Vec<String> = (0..50).map(|i| format!(r#"{{"brand":"mkan","lane":"l{i}","channel":"email","next":[{}]}}"#, next.join(","))).collect();
    let o = parse_out(&serde_json::from_str(&format!(r#"{{"lanes":[{}]}}"#, lanes.join(","))).unwrap()).unwrap();
    assert_eq!((o.lanes.len(), o.lanes[0].next.len()), (40, 20));
}

#[test]
fn the_pushed_state_carries_out_or_nothing() {
    let with = format!(r#"{{"today":{{}},"out":{}}}"#, out_doc());
    assert_eq!(parse_remote_state(&with).out.map(|o| o.lanes.len()), Some(2));
    assert!(parse_remote_state(r#"{"today":{}}"#).out.is_none());
    assert!(parse_remote_state(r#"{"out":"broken"}"#).out.is_none());
}

#[test]
fn sales_out_reads_the_state_and_tolerates_an_older_kun() {
    let m = mock(Ok(&format!(r#"{{"out":{}}}"#, out_doc())));
    assert_eq!(block_on(out(&m)).unwrap().map(|o| o.day), Some("2026-12-21".to_owned()));
    assert_eq!(m.calls.lock().unwrap().as_slice(), ["/api/machine/sales/state"]);
    assert_eq!(block_on(out(&mock(Ok(r#"{"today":{}}"#)))).unwrap(), None);
    assert_eq!(block_on(out(&mock(Err(status(404))))).unwrap(), None);
    assert!(block_on(out(&mock(Err(status(500))))).is_err());
}

const NEW: &str = r#"{"asOf":"2026-12-21T08:00:00Z","days":2,"brands":[
 {"brand":"hogwarts","total":3,"byDay":[{"day":"2026-12-21","n":2},{"day":"2026-12-20","n":1}],
  "bySource":[{"source":"unknown","n":1},{"source":"facebook","n":2}],"reachable":2,
  "rows":[{"id":"a","name":"A School","stage":"NEW","source":"facebook","city":null,"createdAt":"2026-12-20T10:00:00Z","reachable":false},
          {"id":"b","name":"B School","stage":"NEW","source":"facebook","city":"Kigali","createdAt":"2026-12-21T10:00:00Z","reachable":true},
          {"id":"","name":"no id"}],"capped":false,"error":null},
 {"brand":"mkan","total":0,"byDay":[],"bySource":[],"reachable":0,"rows":[],"capped":false,"error":"the CRM did not answer"}]}"#;

#[test]
fn new_today_is_sorted_and_one_failed_workspace_stays_visible() {
    let n = parse_new(NEW).unwrap();
    assert_eq!((n.days, n.brands.len()), (2, 2));
    let h = &n.brands[0];
    assert_eq!(h.by_day.iter().map(|d| d.day.as_str()).collect::<Vec<_>>(), ["2026-12-20", "2026-12-21"]);
    assert_eq!(h.by_source[0].source, "facebook");
    assert_eq!((h.rows.len(), h.rows[0].id.as_str(), h.rows[0].city.as_deref()), (2, "b", Some("Kigali")));
    assert_eq!(n.brands[1].error.as_deref(), Some("the CRM did not answer"));
    assert!(parse_new("[]").is_none());
}

#[test]
fn sales_new_checks_the_days_and_says_when_kun_lacks_the_route() {
    let m = mock(Ok(NEW));
    assert!(matches!(block_on(new_today(&m, 0)), Err(SalesError::Bad(_))));
    assert!(matches!(block_on(new_today(&m, 15)), Err(SalesError::Bad(_))));
    assert!(m.calls.lock().unwrap().is_empty(), "a bad number never leaves the app");
    assert_eq!(block_on(new_today(&m, 14)).unwrap().brands.len(), 2);
    assert_eq!(m.calls.lock().unwrap().as_slice(), ["/api/machine/sales/new?days=14"]);
    assert_eq!(block_on(new_today(&mock(Err(status(404))), 1)).unwrap_err().to_string(), "kun does not have this yet");
    assert!(block_on(new_today(&mock(Ok("nope")), 1)).is_err());
}
