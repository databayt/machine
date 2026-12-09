//! Events between the page's shapes and iCalendar text (`mailcraft-ical`).
//!
//! The library keeps an event's times as the wall clock of one display zone. This feature picks
//! that zone to be UTC, so every stored time is an instant read straight off the clock and the page
//! converts to the viewer's zone. An event made in another zone keeps it in `start_zone`, and is
//! written in it (`DTSTART;TZID=…` plus its `VTIMEZONE`); a UTC event is written as `…Z`, never
//! floating.

use mailcraft_ical::parse_events;
use mailcraft_model::{Address, Event, Response};
use mailcraft_time::{Date, DateTime, Timestamp};

use super::model::{Answer, CalEvent, Guest, Invite, Person};

/// The display zone is UTC: stored wall-clock times are UTC.
pub(super) fn utc(_: Timestamp) -> i32 {
    0
}

/// A parsed resource: its events (a series, then any changed occurrences) and the `METHOD`.
pub struct Parsed {
    pub events: Vec<Event>,
    pub method: String,
}

/// Reads an `.ics`. Nothing in it panics us; what is not an event is skipped.
#[must_use]
pub fn parse(text: &str, max_events: usize) -> Parsed {
    let file = parse_events(text, &utc, max_events);
    Parsed { events: file.events, method: file.method }
}

/// `2026-12-20T09:00:00Z` (or without seconds or the `Z`) as an instant.
#[must_use]
pub fn parse_instant(text: &str) -> Option<Timestamp> {
    let t = text.trim().trim_end_matches(['Z', 'z']);
    let (day, clock) = t.split_once(['T', 't'])?;
    let date = Date::parse_iso(day)?;
    let (h, m, s) = mailcraft_time::parse_time(clock)?;
    Some(DateTime::new(date, h, m, s)?.to_timestamp(0))
}

/// An instant as `2026-12-20T09:00:00Z`.
#[must_use]
pub fn format_instant(ts: Timestamp) -> String {
    let w = DateTime::from_timestamp(ts, 0);
    format!("{}T{:02}:{:02}:{:02}Z", w.date.iso(), w.hour, w.minute, w.second)
}

/// The day an all-day value names (`2026-12-20`, or the day part of an instant).
pub(super) fn parse_day(text: &str) -> Option<Date> {
    Date::parse_iso(text.trim().get(..10)?)
}

fn answer_of(r: Response) -> Answer {
    match r {
        Response::None => Answer::None,
        Response::Accepted => Answer::Accepted,
        Response::Tentative => Answer::Tentative,
        Response::Declined => Answer::Declined,
    }
}

fn person(a: &Address) -> Person {
    Person { name: a.name.clone(), addr: a.email.clone() }
}

fn guests(e: &Event) -> Vec<Guest> {
    e.attendees
        .iter()
        .map(|a| Guest { name: a.address.name.clone(), addr: a.address.email.clone(), answer: answer_of(a.response), optional: a.optional })
        .collect()
}

pub(super) fn same(a: &str, b: &str) -> bool {
    a.trim().eq_ignore_ascii_case(b.trim())
}

/// This mailbox's own answer, when it is a guest.
#[must_use]
pub fn mine(e: &Event, me: &str) -> Option<Answer> {
    e.attendees.iter().find(|a| same(&a.address.email, me)).map(|a| answer_of(a.response))
}

/// Where a resource lives, for the DTO.
pub struct Home<'a> {
    pub calendar: &'a str,
    pub href: &'a str,
    pub etag: Option<&'a str>,
    pub me: &'a str,
    /// More than one event in the resource: a series with changed occurrences.
    pub complex: bool,
}

fn base(e: &Event, h: &Home<'_>) -> CalEvent {
    CalEvent {
        uid: e.uid.clone(),
        calendar: h.calendar.to_owned(),
        href: h.href.to_owned(),
        etag: h.etag.map(str::to_owned),
        title: e.title.clone(),
        location: e.location.clone(),
        description: e.description.clone(),
        start: String::new(),
        end: String::new(),
        all_day: e.all_day,
        zone: if e.all_day { String::new() } else { e.start_zone.clone() },
        recurring: e.recurrence.is_some(),
        complex: h.complex,
        cancelled: e.cancelled,
        organizer: e.organizer.as_ref().filter(|o| !o.email.is_empty()).map(person),
        guests: guests(e),
        mine: mine(e, h.me),
    }
}

/// The event itself (a series: its first occurrence), for `get`.
#[must_use]
pub fn to_event(e: &Event, h: &Home<'_>) -> CalEvent {
    let mut out = base(e, h);
    if e.all_day {
        out.start = e.start.date.iso();
        out.end = e.end.date.iso();
    } else {
        let (s, f) = e.instants(&utc);
        out.start = format_instant(s);
        out.end = format_instant(f);
    }
    out
}

/// Every occurrence of `events` that overlaps `[from, to)` (instants), in order: a series is expanded
/// here, so the page never reads a rule. Timed ones by instant, all-day ones by day.
#[must_use]
pub fn expand(events: &[Event], h: &Home<'_>, from: Timestamp, to: Timestamp) -> Vec<CalEvent> {
    let (d_from, d_to) = (DateTime::from_timestamp(from, 0).date, DateTime::from_timestamp(to - 1, 0).date);
    let mut out = Vec::new();
    for e in events {
        for o in e.occurrences_in(d_from, d_to, &utc) {
            let mut c = base(e, h);
            if e.all_day {
                c.start = o.start.date.iso();
                c.end = o.end.date.iso();
                // An occurrence must cover a whole day at least.
                if c.end <= c.start {
                    c.end = o.start.date.add_days(1).iso();
                }
            } else {
                let (s, f) = (o.start.to_timestamp(0), o.end.to_timestamp(0));
                if !(s < to && (f > from || s >= from)) {
                    continue;
                }
                c.start = format_instant(s);
                c.end = format_instant(f);
            }
            out.push(c);
        }
    }
    out
}

/// An invitation card's facts. `me` is the mailbox the mail came to.
#[must_use]
pub fn invite(text: &str, me: &str) -> Option<Invite> {
    let p = parse(text, 1);
    let e = p.events.first()?;
    let h = Home { calendar: "", href: "", etag: None, me, complex: false };
    let c = to_event(e, &h);
    Some(Invite {
        uid: c.uid,
        method: p.method,
        title: c.title,
        start: c.start,
        end: c.end,
        all_day: c.all_day,
        zone: c.zone,
        location: c.location,
        organizer: c.organizer,
        guests: c.guests,
        invited: c.mine.is_some(),
        mine: c.mine,
    })
}

pub use super::{
    answer::set_answer,
    draft::{build, new_uid, write},
};
