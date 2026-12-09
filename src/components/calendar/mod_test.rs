//! No network, no Keychain: the glue runs on fixtures and an in-memory wire and store.
#![allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right; the lint's `assert_eq!(x, [] as [T; 0])` needs Debug + PartialEq on every element type
#![allow(clippy::unused_async_trait_impl)] // the fakes implement async trait methods, so `async` is forced and nothing awaits

use std::{collections::HashMap, sync::Mutex};

use mailcraft_time::Zone;

use super::{
    ics::{self, Home},
    model::{Answer, CalError, Draft, valid_uid},
    service,
    wire::{Req, Resp, Wire},
};
use crate::{messages::model::secret_account, profile::SecretStore};

const HI: &str = "hi@databayt.org";
const SECRET: &str = "s3cret-pass";
const HOME: &str = "/dav.php/calendars/hi@databayt.org/";

// ---- fakes ----

#[derive(Default)]
struct Store(Mutex<HashMap<String, String>>);

impl Store {
    fn with(address: &str) -> Self {
        let s = Self::default();
        s.set(&secret_account(address), SECRET).unwrap();
        s
    }
}

impl SecretStore for Store {
    fn set(&self, account: &str, value: &str) -> Result<(), String> {
        self.0.lock().unwrap().insert(account.to_owned(), value.to_owned());
        Ok(())
    }
    fn get(&self, account: &str) -> Result<Option<String>, String> {
        Ok(self.0.lock().unwrap().get(account).cloned())
    }
}

/// Answers in order; records what it was asked.
struct FakeWire {
    answers: Mutex<Vec<Result<Resp, CalError>>>,
    seen: Mutex<Vec<Req>>,
}

impl FakeWire {
    fn new(answers: Vec<Result<Resp, CalError>>) -> Self {
        let mut a = answers;
        a.reverse();
        Self { answers: Mutex::new(a), seen: Mutex::default() }
    }
    fn seen(&self) -> Vec<Req> {
        self.seen.lock().unwrap().clone()
    }
}

impl Wire for FakeWire {
    async fn send(&self, req: &Req) -> Result<Resp, CalError> {
        self.seen.lock().unwrap().push(req.clone());
        self.answers.lock().unwrap().pop().unwrap_or(Err(CalError::Failed))
    }
}

#[allow(clippy::unnecessary_wraps)] // the fake's queue holds `Result`s
fn resp(status: u16, body: &str) -> Result<Resp, CalError> {
    Ok(Resp { status, etag: None, body: body.as_bytes().to_vec() })
}

#[allow(clippy::unnecessary_wraps)]
fn resp_etag(status: u16, etag: &str, body: &str) -> Result<Resp, CalError> {
    Ok(Resp { status, etag: Some(etag.to_owned()), body: body.as_bytes().to_vec() })
}

fn header<'a>(r: &'a Req, name: &str) -> Option<&'a str> {
    r.headers.iter().find(|(n, _)| n.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
}

// ---- fixtures ----

const CALENDARS_XML: &str = r#"<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/" xmlns:a="http://apple.com/ns/ical/">
 <d:response><d:href>/dav.php/calendars/hi@databayt.org/</d:href>
  <d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
 <d:response><d:href>/dav.php/calendars/hi@databayt.org/31/</d:href>
  <d:propstat><d:prop><d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:displayname>Databayt</d:displayname>
   <a:calendar-color>#3366CC</a:calendar-color>
   <c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
 <d:response><d:href>/dav.php/calendars/hi@databayt.org/inbox/</d:href>
  <d:propstat><d:prop><d:resourcetype><d:collection/><c:schedule-inbox/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
 <d:response><d:href>/dav.php/calendars/hi@databayt.org/outbox/</d:href>
  <d:propstat><d:prop><d:resourcetype><d:collection/><c:schedule-outbox/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
</d:multistatus>"#;

fn listing(hrefs: &[&str]) -> String {
    let rows: String = hrefs
        .iter()
        .map(|h| format!("<d:response><d:href>{h}</d:href><d:propstat><d:prop><d:getetag>\"e1\"</d:getetag></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>"))
        .collect::<Vec<_>>()
        .concat();
    format!("<?xml version=\"1.0\"?><d:multistatus xmlns:d=\"DAV:\" xmlns:c=\"urn:ietf:params:xml:ns:caldav\">{rows}</d:multistatus>")
}

fn with_data(items: &[(&str, &str, &str)]) -> String {
    let rows: String = items
        .iter()
        .map(|(h, etag, ics)| {
            format!(
                "<d:response><d:href>{h}</d:href><d:propstat><d:prop><d:getetag>{etag}</d:getetag><c:calendar-data><![CDATA[{ics}]]></c:calendar-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>"
            )
        })
        .collect::<Vec<_>>()
        .concat();
    format!("<?xml version=\"1.0\"?><d:multistatus xmlns:d=\"DAV:\" xmlns:c=\"urn:ietf:params:xml:ns:caldav\">{rows}</d:multistatus>")
}

const ONCE: &str = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//x//y//EN\r\nBEGIN:VEVENT\r\nUID:one@x\r\nDTSTAMP:20261201T000000Z\r\n\
DTSTART:20261220T090000Z\r\nDTEND:20261220T100000Z\r\nSUMMARY:Standup\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

const WEEKLY: &str = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//x//y//EN\r\nBEGIN:VEVENT\r\nUID:weekly@x\r\nDTSTAMP:20261201T000000Z\r\n\
DTSTART:20261207T090000Z\r\nDTEND:20261207T093000Z\r\nRRULE:FREQ=WEEKLY\r\nSUMMARY:Sync\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

const ALLDAY: &str = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//x//y//EN\r\nBEGIN:VEVENT\r\nUID:day@x\r\nDTSTAMP:20261201T000000Z\r\n\
DTSTART;VALUE=DATE:20261222\r\nDTEND;VALUE=DATE:20261224\r\nSUMMARY:Retreat\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

const DUBAI: &str = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//x//y//EN\r\nBEGIN:VTIMEZONE\r\nTZID:Asia/Dubai\r\nBEGIN:STANDARD\r\n\
TZOFFSETFROM:+0400\r\nTZOFFSETTO:+0400\r\nTZNAME:+04\r\nDTSTART:19700101T000000\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\nBEGIN:VEVENT\r\n\
UID:dxb@x\r\nDTSTAMP:20261201T000000Z\r\nDTSTART;TZID=Asia/Dubai:20261220T130000\r\nDTEND;TZID=Asia/Dubai:20261220T140000\r\nSUMMARY:Gulf call\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

const INVITE: &str = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//x//y//EN\r\nMETHOD:REQUEST\r\nBEGIN:VEVENT\r\nUID:inv@ext\r\nDTSTAMP:20261201T000000Z\r\n\
DTSTART:20261221T120000Z\r\nDTEND:20261221T130000Z\r\nSUMMARY:Pilot review\r\nLOCATION:Meet\r\nORGANIZER;CN=\"Ada, L\":mailto:ada@school.example\r\n\
ATTENDEE;CN=\"Hi: Databayt\";ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:Hi@Databayt.org\r\n\
ATTENDEE;PARTSTAT=ACCEPTED:mailto:ada@school.example\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

/// The text with its folded lines joined, as a reader sees it.
fn flat(text: &str) -> String {
    text.replace("\r\n ", "")
}

fn day(s: &str) -> i64 {
    ics::parse_instant(s).unwrap()
}

fn home(me: &str) -> Home<'_> {
    Home { calendar: "/c/", href: "/c/e.ics", etag: Some("\"e\""), me, complex: false }
}

fn draft(zone: &str) -> Draft {
    Draft {
        title: "Planning".into(),
        start: "2026-12-20T09:00:00Z".into(),
        end: "2026-12-20T10:30:00Z".into(),
        all_day: false,
        zone: zone.into(),
        location: "Room 1".into(),
        description: "Agenda; items, \"quoted\"".into(),
        guests: vec!["ada@school.example".into()],
        uid: None,
    }
}

// ---- time ----

#[test]
fn instants_round_trip_and_reject_junk() {
    let t = day("2026-12-20T09:05:07Z");
    assert_eq!(ics::format_instant(t), "2026-12-20T09:05:07Z");
    assert_eq!(day("2026-12-20T09:05Z"), t - 7);
    for bad in ["", "2026-12-20", "2026-13-01T00:00:00Z", "2026-12-20T25:00:00Z", "not a date"] {
        assert_eq!(ics::parse_instant(bad), None, "{bad}");
    }
}

// ---- reading and expanding ----

#[test]
fn a_one_off_event_shows_only_in_its_window() {
    let p = ics::parse(ONCE, 10);
    let h = home(HI);
    let hit = ics::expand(&p.events, &h, day("2026-12-20T00:00:00Z"), day("2026-12-21T00:00:00Z"));
    assert_eq!(hit.len(), 1);
    assert_eq!((hit[0].start.as_str(), hit[0].end.as_str()), ("2026-12-20T09:00:00Z", "2026-12-20T10:00:00Z"));
    assert_eq!((hit[0].title.as_str(), hit[0].uid.as_str(), hit[0].recurring), ("Standup", "one@x", false));
    assert!(ics::expand(&p.events, &h, day("2026-12-21T00:00:00Z"), day("2026-12-22T00:00:00Z")).is_empty());
    // The end instant is exclusive: an event that ends at the window's start is not in it.
    assert!(ics::expand(&p.events, &h, day("2026-12-20T10:00:00Z"), day("2026-12-20T11:00:00Z")).is_empty());
}

#[test]
fn a_weekly_series_is_expanded_for_display() {
    let p = ics::parse(WEEKLY, 10);
    let got = ics::expand(&p.events, &home(HI), day("2026-12-01T00:00:00Z"), day("2026-12-31T00:00:00Z"));
    let starts: Vec<&str> = got.iter().map(|e| e.start.as_str()).collect();
    assert_eq!(starts, ["2026-12-07T09:00:00Z", "2026-12-14T09:00:00Z", "2026-12-21T09:00:00Z", "2026-12-28T09:00:00Z"]);
    assert!(got.iter().all(|e| e.recurring && e.end.ends_with("09:30:00Z")));
}

#[test]
fn an_all_day_event_keeps_its_days_and_an_exclusive_end() {
    let p = ics::parse(ALLDAY, 10);
    let got = ics::expand(&p.events, &home(HI), day("2026-12-23T00:00:00Z"), day("2026-12-24T00:00:00Z"));
    assert_eq!(got.len(), 1);
    assert_eq!((got[0].start.as_str(), got[0].end.as_str(), got[0].all_day), ("2026-12-22", "2026-12-24", true));
    assert!(ics::expand(&p.events, &home(HI), day("2026-12-24T00:00:00Z"), day("2026-12-25T00:00:00Z")).is_empty());
}

#[test]
fn an_event_in_another_zone_is_an_instant_with_its_zone_named() {
    let p = ics::parse(DUBAI, 10);
    let e = ics::to_event(&p.events[0], &home(HI));
    // 13:00 in Dubai (+04) is 09:00 UTC.
    assert_eq!((e.start.as_str(), e.end.as_str()), ("2026-12-20T09:00:00Z", "2026-12-20T10:00:00Z"));
    assert_eq!(e.zone, "Asia/Dubai");
}

// ---- writing ----

#[test]
fn a_new_event_is_written_in_its_zone_and_signed_by_us() {
    let me = HI;
    let e = ics::build(&draft("Asia/Dubai"), me, "u1@databayt.org", None).unwrap();
    let text = flat(&ics::write(&e, 1_800_000_000));
    assert!(text.contains("PRODID:-//Databayt//Kun Machine//EN"), "{text}");
    assert!(!text.to_ascii_lowercase().contains("mailcraft"), "{text}");
    assert!(text.contains("DTSTART;TZID=Asia/Dubai:20261220T130000"), "{text}");
    assert!(text.contains("BEGIN:VTIMEZONE"), "{text}");
    assert!(text.contains("ORGANIZER:mailto:hi@databayt.org"), "{text}");
    assert!(text.contains("PARTSTAT=NEEDS-ACTION") && text.contains("mailto:ada@school.example"), "{text}");
    // Reading it back gives the same instants and the same zone.
    let back = ics::to_event(&ics::parse(&text, 10).events[0], &home(me));
    assert_eq!((back.start.as_str(), back.end.as_str(), back.zone.as_str()), ("2026-12-20T09:00:00Z", "2026-12-20T10:30:00Z", "Asia/Dubai"));
    assert_eq!((back.title.as_str(), back.location.as_str(), back.description.as_str()), ("Planning", "Room 1", "Agenda; items, \"quoted\""));
}

#[test]
fn a_utc_event_is_written_as_an_instant_never_floating() {
    for zone in ["", "UTC", "Etc/UTC", "Not/AZone"] {
        let e = ics::build(&draft(zone), HI, "u2@databayt.org", None).unwrap();
        let text = ics::write(&e, 1_800_000_000);
        assert!(text.contains("DTSTART:20261220T090000Z"), "{zone}: {text}");
        assert!(text.contains("DTEND:20261220T103000Z"), "{zone}: {text}");
    }
}

#[test]
fn an_all_day_event_is_written_as_dates() {
    let d = Draft { all_day: true, start: "2026-12-22".into(), end: "2026-12-24".into(), zone: "Asia/Dubai".into(), guests: vec![], ..draft("") };
    let text = ics::write(&ics::build(&d, HI, "u3@databayt.org", None).unwrap(), 1_800_000_000);
    assert!(text.contains("DTSTART;VALUE=DATE:20261222") && text.contains("DTEND;VALUE=DATE:20261224"), "{text}");
    assert!(!text.contains("ORGANIZER") && !text.contains("ATTENDEE"), "{text}");
}

#[test]
fn drafts_that_cannot_be_events_are_refused() {
    let bad = |d: Draft| ics::build(&d, HI, "u@databayt.org", None).unwrap_err();
    assert_eq!(bad(Draft { title: "  ".into(), ..draft("") }), CalError::Invalid);
    assert_eq!(bad(Draft { end: "2026-12-20T09:00:00Z".into(), ..draft("") }), CalError::Invalid);
    assert_eq!(bad(Draft { start: "tomorrow".into(), ..draft("") }), CalError::Invalid);
    assert_eq!(bad(Draft { guests: vec!["not an address".into()], ..draft("") }), CalError::Invalid);
    assert_eq!(bad(Draft { title: "x".repeat(400), ..draft("") }), CalError::Invalid);
    // The mailbox itself and repeats are not guests.
    let e = ics::build(&Draft { guests: vec![HI.into(), "A@x.org".into(), "a@x.org".into()], ..draft("") }, HI, "u@databayt.org", None).unwrap();
    assert_eq!(e.attendees.len(), 1);
}

#[test]
fn editing_keeps_the_answers_of_guests_who_stay() {
    let mut existing = ics::parse(INVITE, 1).events.remove(0);
    existing.organizer = Some(mailcraft_model::Address::new("", HI));
    let d = Draft { guests: vec!["ada@school.example".into(), "new@x.org".into()], ..draft("") };
    let e = ics::build(&d, HI, "inv@ext", Some(&existing)).unwrap();
    let ada = e.attendees.iter().find(|a| a.address.email == "ada@school.example").unwrap();
    assert_eq!(ada.response, mailcraft_model::Response::Accepted);
    assert_eq!(e.attendees.iter().find(|a| a.address.email == "new@x.org").unwrap().response, mailcraft_model::Response::None);
    // A guest of someone else's meeting cannot rewrite it.
    let theirs = ics::parse(INVITE, 1).events.remove(0);
    assert_eq!(ics::build(&d, HI, "inv@ext", Some(&theirs)).unwrap_err(), CalError::Forbidden);
}

// ---- answering ----

#[test]
fn answering_changes_only_our_partstat_and_drops_method() {
    let raw = ics::set_answer(INVITE, HI, Answer::Tentative).unwrap();
    assert!(raw.lines().all(|l| l.len() <= 76), "{raw}");
    let out = flat(&raw);
    assert!(!out.contains("METHOD"), "{out}");
    assert!(out.contains("PARTSTAT=TENTATIVE:mailto:Hi@Databayt.org"), "{out}");
    assert!(out.contains("CN=\"Hi: Databayt\"") && out.contains("RSVP=TRUE"), "{out}");
    assert!(out.contains("ATTENDEE;PARTSTAT=ACCEPTED:mailto:ada@school.example"), "{out}");
    assert!(out.contains("LOCATION:Meet") && out.contains("CN=\"Ada, L\""), "{out}");
    assert_eq!(ics::set_answer(INVITE, "sales@databayt.org", Answer::Accepted), None);
}

#[test]
fn an_invitation_card_reads_the_facts() {
    let i = service::invite("hi@databayt.org", INVITE).unwrap();
    assert_eq!((i.title.as_str(), i.method.as_str(), i.location.as_str()), ("Pilot review", "REQUEST", "Meet"));
    assert_eq!((i.start.as_str(), i.end.as_str()), ("2026-12-21T12:00:00Z", "2026-12-21T13:00:00Z"));
    assert_eq!(i.organizer.unwrap().addr, "ada@school.example");
    assert!(i.invited);
    assert_eq!(i.mine, Some(Answer::None));
    assert_eq!(service::invite("hi@databayt.org", "nothing here").unwrap_err(), CalError::Invalid);
    assert_eq!(service::invite("who@databayt.org", INVITE).unwrap_err(), CalError::BadAddress);
    let other = service::invite("sales@databayt.org", INVITE).unwrap();
    assert!(!other.invited);
    assert_eq!(Zone::named("UTC"), Some(Zone::UTC));
}

// ---- the service on a fake wire ----

#[tokio::test]
async fn calendars_are_the_collections_that_hold_events() {
    let wire = FakeWire::new(vec![resp(207, CALENDARS_XML)]);
    let got = service::calendars(&Store::with(HI), &wire, HI).await.unwrap();
    assert_eq!(got.len(), 1, "{got:?}");
    assert_eq!((got[0].name.as_str(), got[0].color.as_deref(), got[0].read_only), ("Databayt", Some("#3366CC"), false));
    assert!(got[0].href.ends_with("/dav.php/calendars/hi@databayt.org/31/"), "{}", got[0].href);
    let seen = wire.seen();
    assert_eq!(seen[0].method, "PROPFIND");
    assert!(seen[0].url.starts_with("https://dav.privateemail.com/dav.php/calendars/hi@databayt.org/"));
    // Basic auth with the mailbox login, and nothing else in the request carries it.
    assert!(header(&seen[0], "authorization").unwrap().starts_with("Basic "));
    assert!(!String::from_utf8_lossy(&seen[0].body).contains(SECRET));
}

#[tokio::test]
async fn events_ask_the_range_then_fetch_what_matched() {
    let href = "/dav.php/calendars/hi@databayt.org/31/one.ics";
    let wire = FakeWire::new(vec![
        resp(207, CALENDARS_XML),
        resp(207, &listing(&[href])),
        resp(207, &with_data(&[(href, "\"e1\"", ONCE)])),
    ]);
    let got = service::events(&Store::with(HI), &wire, HI, "2026-12-14T00:00:00Z", "2026-12-28T00:00:00Z").await.unwrap();
    assert_eq!(got.len(), 1);
    assert_eq!((got[0].title.as_str(), got[0].etag.as_deref()), ("Standup", Some("\"e1\"")));
    assert!(got[0].href.ends_with("/31/one.ics") && got[0].calendar.ends_with("/31/"));
    let seen = wire.seen();
    assert_eq!(seen[1].method, "REPORT");
    let q = String::from_utf8_lossy(&seen[1].body);
    assert!(q.contains("time-range start=\"20261214T000000Z\" end=\"20261228T000000Z\""), "{q}");
    assert!(String::from_utf8_lossy(&seen[2].body).contains("calendar-multiget"));
}

#[tokio::test]
async fn a_window_that_is_not_one_is_refused_before_any_request() {
    let wire = FakeWire::new(vec![]);
    let store = Store::with(HI);
    for (from, to) in [("2026-12-20T00:00:00Z", "2026-12-19T00:00:00Z"), ("2026-01-01T00:00:00Z", "2028-01-01T00:00:00Z"), ("x", "y")] {
        assert_eq!(service::events(&store, &wire, HI, from, to).await.unwrap_err(), CalError::Invalid);
    }
    assert!(wire.seen().is_empty());
}

#[tokio::test]
async fn errors_are_codes_and_never_the_password() {
    let store = Store::with(HI);
    // No password kept: no request at all.
    let wire = FakeWire::new(vec![]);
    assert_eq!(service::calendars(&Store::default(), &wire, HI).await.unwrap_err(), CalError::NotConnected);
    assert_eq!(service::calendars(&store, &wire, "who@databayt.org").await.unwrap_err(), CalError::BadAddress);
    assert!(wire.seen().is_empty());
    for (status, code) in [(401, CalError::BadPassword), (403, CalError::Forbidden), (404, CalError::NotFound), (412, CalError::Changed), (500, CalError::Failed)] {
        let wire = FakeWire::new(vec![resp(status, "")]);
        assert_eq!(service::calendars(&store, &wire, HI).await.unwrap_err(), code);
    }
    let wire = FakeWire::new(vec![Err(CalError::Unreachable)]);
    assert_eq!(service::calendars(&store, &wire, HI).await.unwrap_err(), CalError::Unreachable);
    assert_eq!(CalError::Changed.code(), "changed");
    assert!(!format!("{:?}", super::model::Creds { address: HI.into(), password: SECRET.into() }).contains(SECRET));
}

#[tokio::test]
async fn create_puts_a_new_resource_and_leaves_the_invitations_to_the_server() {
    let cal = format!("https://dav.privateemail.com{HOME}31/");
    let wire = FakeWire::new(vec![resp_etag(201, "\"new\"", "")]);
    let got = service::create(&Store::with(HI), &wire, HI, &cal, &draft("Asia/Dubai")).await.unwrap();
    assert_eq!((got.title.as_str(), got.etag.as_deref()), ("Planning", Some("\"new\"")));
    assert_eq!(got.guests.len(), 1);
    assert_eq!(got.organizer.as_ref().unwrap().addr, HI);
    let seen = wire.seen();
    assert_eq!(seen.len(), 1, "one PUT: no SMTP, no scheduling request");
    assert_eq!(seen[0].method, "PUT");
    assert_eq!(header(&seen[0], "if-none-match"), Some("*"));
    assert!(seen[0].url.starts_with(&cal) && seen[0].url.to_ascii_lowercase().ends_with(".ics"), "{}", seen[0].url);
    let body = flat(&String::from_utf8_lossy(&seen[0].body));
    assert!(body.contains("ATTENDEE") && body.contains("SUMMARY:Planning") && !body.contains("METHOD"), "{body}");
    assert_eq!(got.href, seen[0].url);
}

#[tokio::test]
async fn create_uses_the_uid_the_page_chose_and_names_the_resource_after_it() {
    let cal = format!("https://dav.privateemail.com{HOME}31/");
    let wire = FakeWire::new(vec![resp_etag(201, "\"new\"", "")]);
    let uid = "0b9f3c1e-7d2a-4c55-9a1e-3f6d8b2c4e10@databayt.org";
    let d = Draft { uid: Some(uid.into()), ..draft("") };
    let got = service::create(&Store::with(HI), &wire, HI, &cal, &d).await.unwrap();
    assert_eq!(got.uid, uid);
    let seen = wire.seen();
    assert!(seen[0].url.ends_with("/0b9f3c1e-7d2a-4c55-9a1e-3f6d8b2c4e10.ics"), "{}", seen[0].url);
    assert!(flat(&String::from_utf8_lossy(&seen[0].body)).contains(&format!("UID:{uid}")));
}

#[tokio::test]
async fn an_unsafe_uid_is_refused_before_any_call() {
    let cal = format!("https://dav.privateemail.com{HOME}31/");
    let wire = FakeWire::new(vec![]);
    for bad in ["", "a b@x", "a/b@x", "../x@x", "a%2Fb@x", "a\nb@x", "@x.org", ".hidden@x", "a#1@x", &"x".repeat(256)] {
        let d = Draft { uid: Some(bad.into()), ..draft("") };
        let err = service::create(&Store::with(HI), &wire, HI, &cal, &d).await.unwrap_err();
        assert_eq!(err, CalError::Invalid, "{bad:?}");
    }
    assert!(wire.seen().is_empty());
}

#[test]
fn valid_uid_accepts_a_uuid_and_the_generated_form() {
    assert!(valid_uid("0b9f3c1e-7d2a-4c55-9a1e-3f6d8b2c4e10@databayt.org"));
    assert!(valid_uid(&ics::new_uid("hi@databayt.org")));
    assert!(!valid_uid("a@b c"));
}

#[tokio::test]
async fn a_calendar_outside_the_mailboxs_own_home_is_refused() {
    let wire = FakeWire::new(vec![]);
    let store = Store::with(HI);
    for cal in ["/dav.php/calendars/sales@databayt.org/31/", "https://evil.example/dav.php/calendars/hi@databayt.org/31/", "/dav.php/principals/hi@databayt.org/"] {
        let err = service::create(&store, &wire, HI, cal, &draft("")).await.unwrap_err();
        assert_eq!(err, CalError::Invalid, "{cal}");
    }
    assert!(wire.seen().is_empty());
}

#[tokio::test]
async fn update_sends_if_match_and_a_lost_race_is_changed() {
    let href = format!("{HOME}31/one.ics");
    let store = Store::with(HI);
    let wire = FakeWire::new(vec![resp_etag(200, "\"e1\"", ONCE), resp_etag(204, "\"e2\"", "")]);
    let d = Draft { title: "Standup (moved)".into(), guests: vec![], ..draft("") };
    let got = service::update(&store, &wire, HI, &href, "\"e1\"", &d).await.unwrap();
    assert_eq!((got.title.as_str(), got.etag.as_deref(), got.uid.as_str()), ("Standup (moved)", Some("\"e2\""), "one@x"));
    let seen = wire.seen();
    assert_eq!((seen[0].method.as_str(), seen[1].method.as_str()), ("GET", "PUT"));
    assert_eq!(header(&seen[1], "if-match"), Some("\"e1\""));
    assert!(String::from_utf8_lossy(&seen[1].body).contains("UID:one@x"));

    let wire = FakeWire::new(vec![resp_etag(200, "\"e1\"", ONCE), resp(412, "")]);
    assert_eq!(service::update(&store, &wire, HI, &href, "\"stale\"", &d).await.unwrap_err(), CalError::Changed);
    // A malformed ETag never reaches the wire.
    let wire = FakeWire::new(vec![resp_etag(200, "\"e1\"", ONCE)]);
    assert_eq!(service::update(&store, &wire, HI, &href, "*", &d).await.unwrap_err(), CalError::Invalid);
    assert_eq!(wire.seen().len(), 1);
}

#[tokio::test]
async fn a_series_with_changed_occurrences_is_not_edited_here() {
    let two = ONCE.replace("END:VCALENDAR", "BEGIN:VEVENT\r\nUID:one@x\r\nDTSTAMP:20261201T000000Z\r\nRECURRENCE-ID:20261227T090000Z\r\nDTSTART:20261227T100000Z\r\nDTEND:20261227T110000Z\r\nSUMMARY:Moved\r\nEND:VEVENT\r\nEND:VCALENDAR");
    let wire = FakeWire::new(vec![resp_etag(200, "\"e1\"", &two)]);
    let href = format!("{HOME}31/one.ics");
    let err = service::update(&Store::with(HI), &wire, HI, &href, "\"e1\"", &draft("")).await.unwrap_err();
    assert_eq!(err, CalError::Unsupported);
}

#[tokio::test]
async fn delete_is_if_match_and_already_gone_is_fine() {
    let href = format!("{HOME}31/one.ics");
    let store = Store::with(HI);
    let wire = FakeWire::new(vec![resp(204, "")]);
    service::delete(&store, &wire, HI, &href, "\"e1\"").await.unwrap();
    let seen = wire.seen();
    assert_eq!((seen[0].method.as_str(), header(&seen[0], "if-match")), ("DELETE", Some("\"e1\"")));
    assert!(service::delete(&store, &FakeWire::new(vec![resp(404, "")]), HI, &href, "\"e1\"").await.is_ok());
    assert_eq!(service::delete(&store, &FakeWire::new(vec![resp(412, "")]), HI, &href, "\"e1\"").await.unwrap_err(), CalError::Changed);
}

#[tokio::test]
async fn rsvp_sets_our_partstat_on_our_copy_and_puts_it_back() {
    let href = "/dav.php/calendars/hi@databayt.org/31/inv.ics";
    let held = INVITE.replace("METHOD:REQUEST\r\n", "");
    let wire = FakeWire::new(vec![resp(207, CALENDARS_XML), resp(207, &with_data(&[(href, "\"e7\"", &held)])), resp_etag(204, "\"e8\"", "")]);
    let got = service::rsvp(&Store::with(HI), &wire, HI, "inv@ext", Answer::Accepted, None).await.unwrap();
    assert_eq!((got.mine, got.etag.as_deref()), (Some(Answer::Accepted), Some("\"e8\"")));
    let seen = wire.seen();
    assert_eq!(seen.len(), 3, "calendars, find by uid, one PUT");
    assert!(String::from_utf8_lossy(&seen[1].body).contains("<c:text-match collation=\"i;octet\">inv@ext</c:text-match>"));
    assert!(header(&seen[1], "authorization").unwrap().starts_with("Basic "));
    assert_eq!((seen[2].method.as_str(), header(&seen[2], "if-match")), ("PUT", Some("\"e7\"")));
    let body = flat(&String::from_utf8_lossy(&seen[2].body));
    assert!(body.contains("PARTSTAT=ACCEPTED:mailto:Hi@Databayt.org"), "{body}");
    // The server sends the reply: nothing here mails one.
    assert!(!body.contains("METHOD"));
}

#[tokio::test]
async fn rsvp_to_an_invite_the_server_never_saw_files_our_answered_copy() {
    let empty = "<?xml version=\"1.0\"?><d:multistatus xmlns:d=\"DAV:\"></d:multistatus>";
    let wire = FakeWire::new(vec![resp(207, CALENDARS_XML), resp(207, empty), resp_etag(201, "\"n1\"", "")]);
    let got = service::rsvp(&Store::with(HI), &wire, HI, "inv@ext", Answer::Declined, Some(INVITE)).await.unwrap();
    assert_eq!(got.mine, Some(Answer::Declined));
    let seen = wire.seen();
    assert_eq!(seen[2].method, "PUT");
    assert_eq!(header(&seen[2], "if-none-match"), Some("*"));
    assert!(seen[2].url.contains("/calendars/hi@databayt.org/31/"));
    let body = flat(&String::from_utf8_lossy(&seen[2].body));
    assert!(body.contains("PARTSTAT=DECLINED") && !body.contains("METHOD"), "{body}");

    // Without the invitation's text there is nothing to file.
    let wire = FakeWire::new(vec![resp(207, CALENDARS_XML), resp(207, empty)]);
    assert_eq!(service::rsvp(&Store::with(HI), &wire, HI, "inv@ext", Answer::Accepted, None).await.unwrap_err(), CalError::NotFound);
    // A different event's text under this uid is refused.
    let wire = FakeWire::new(vec![resp(207, CALENDARS_XML), resp(207, empty)]);
    assert_eq!(service::rsvp(&Store::with(HI), &wire, HI, "other@ext", Answer::Accepted, Some(INVITE)).await.unwrap_err(), CalError::Invalid);
}

#[tokio::test]
async fn get_reads_one_event_with_its_etag() {
    let href = format!("{HOME}31/day.ics");
    let wire = FakeWire::new(vec![resp_etag(200, "\"d1\"", ALLDAY)]);
    let got = service::get(&Store::with(HI), &wire, HI, &href).await.unwrap();
    assert_eq!((got.start.as_str(), got.end.as_str(), got.etag.as_deref()), ("2026-12-22", "2026-12-24", Some("\"d1\"")));
    assert!(got.calendar.ends_with("/31"), "{}", got.calendar);
}

#[tokio::test]
async fn rsvp_answers_the_event_whose_uid_is_exact_not_one_that_contains_it() {
    let longer = INVITE.replace("UID:inv@ext", "UID:inv@ext.example.org");
    let (h1, h2) = ("/dav.php/calendars/hi@databayt.org/31/long.ics", "/dav.php/calendars/hi@databayt.org/31/inv.ics");
    let wire = FakeWire::new(vec![
        resp(207, CALENDARS_XML),
        resp(207, &with_data(&[(h1, "\"a\"", &longer), (h2, "\"b\"", INVITE)])),
        resp_etag(204, "\"c\"", ""),
    ]);
    let got = service::rsvp(&Store::with(HI), &wire, HI, "inv@ext", Answer::Accepted, None).await.unwrap();
    assert_eq!(got.uid, "inv@ext");
    let put = &wire.seen()[2];
    assert!(put.url.ends_with("/inv.ics"), "{}", put.url);
    assert_eq!(header(put, "if-match"), Some("\"b\""));
}
