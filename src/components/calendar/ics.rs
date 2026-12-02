//! Events between the page's shapes and iCalendar text (`mailcraft-ical`).
//!
//! The library keeps an event's times as the wall clock of one display zone. This feature picks
//! that zone to be UTC, so every stored time is an instant read straight off the clock and the page
//! converts to the viewer's zone. An event made in another zone keeps it in `start_zone`, and is
//! written in it (`DTSTART;TZID=…` plus its `VTIMEZONE`); a UTC event is written as `…Z`, never
//! floating.

use mailcraft_ical::{WriteOptions, parse_events, write_in};
use mailcraft_model::{Address, Attendee, Event, Response, is_valid_email};
use mailcraft_time::{Date, DateTime, Timestamp, Zone};

use super::model::{
    Answer, CalError, CalEvent, Draft, Guest, Invite, MAX_ATTENDEES, MAX_DESCRIPTION, MAX_LOCATION, MAX_TITLE, PRODID, Person,
};

/// The display zone is UTC: stored wall-clock times are UTC.
fn utc(_: Timestamp) -> i32 {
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
fn parse_day(text: &str) -> Option<Date> {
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

fn same(a: &str, b: &str) -> bool {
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

fn clean(text: &str, max: usize) -> Result<String, CalError> {
    let t: String = text.trim().chars().filter(|c| !c.is_control() || matches!(c, '\n' | '\t')).collect();
    if t.chars().count() > max {
        return Err(CalError::Invalid);
    }
    Ok(t)
}

/// The guests' addresses, checked, without repeats and without the mailbox itself.
fn guest_list(list: &[String], me: &str) -> Result<Vec<String>, CalError> {
    let mut out: Vec<String> = Vec::new();
    for raw in list {
        let a = raw.trim();
        if a.is_empty() {
            continue;
        }
        if !is_valid_email(a) {
            return Err(CalError::Invalid);
        }
        if !same(a, me) && !out.iter().any(|o| same(o, a)) {
            out.push(a.to_owned());
        }
    }
    if out.len() > MAX_ATTENDEES {
        return Err(CalError::Invalid);
    }
    Ok(out)
}

/// A fresh, unguessable id for a new event (`<32 hex>@databayt.org`).
#[must_use]
pub fn new_uid(seed: &str) -> String {
    use std::{
        fmt::Write as _,
        sync::atomic::{AtomicU64, Ordering},
    };

    use sha2::{Digest, Sha256};
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, Ordering::Relaxed);
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    let mut h = Sha256::new();
    h.update(format!("{seed}|{now}|{n}|{}", std::process::id()));
    let hex = h.finalize().iter().take(16).fold(String::new(), |mut acc, b| {
        let _ = write!(acc, "{b:02x}");
        acc
    });
    format!("{hex}@databayt.org")
}

/// Applies a draft to `existing` (a change) or to a new event (`uid`), as mailbox `me`.
///
/// # Errors
/// `invalid` for no title, an end that is not after the start, a time that is not one, a guest
/// that is not an address, or text over its limit; `forbidden` when the event has guests and `me`
/// is not its organizer.
pub fn build(draft: &Draft, me: &str, uid: &str, existing: Option<&Event>) -> Result<Event, CalError> {
    let title = clean(&draft.title, MAX_TITLE)?;
    if title.is_empty() {
        return Err(CalError::Invalid);
    }
    let mut e = existing.cloned().unwrap_or_else(|| Event { uid: uid.to_owned(), ..Event::default() });
    if let Some(o) = existing.and_then(|x| x.organizer.as_ref()).filter(|o| !o.email.is_empty())
        && !same(&o.email, me)
        && !e.attendees.is_empty()
    {
        return Err(CalError::Forbidden);
    }
    e.title = title;
    e.location = clean(&draft.location, MAX_LOCATION)?;
    e.description = clean(&draft.description, MAX_DESCRIPTION)?;
    e.all_day = draft.all_day;
    if draft.all_day {
        let (s, f) = (parse_day(&draft.start).ok_or(CalError::Invalid)?, parse_day(&draft.end).ok_or(CalError::Invalid)?);
        e.start = DateTime::at_midnight(s);
        e.end = DateTime::at_midnight(if f > s { f } else { s.add_days(1) });
        e.start_zone.clear();
        e.end_zone.clear();
    } else {
        let (s, f) = (parse_instant(&draft.start).ok_or(CalError::Invalid)?, parse_instant(&draft.end).ok_or(CalError::Invalid)?);
        if f <= s {
            return Err(CalError::Invalid);
        }
        e.set_instants(s, f, &utc);
        // A real zone, or none: never "UTC" as a zone of its own (the writer would float it).
        e.start_zone = Zone::named(draft.zone.trim()).filter(|z| *z != Zone::UTC && !z.is_local()).map(Zone::id).unwrap_or_default();
        e.end_zone.clear();
    }
    let wanted = guest_list(&draft.guests, me)?;
    // Keep the answers of those who stay; the rest start unanswered.
    let kept: Vec<Attendee> = wanted
        .iter()
        .map(|a| {
            e.attendees.iter().find(|x| same(&x.address.email, a)).cloned().unwrap_or_else(|| Attendee {
                address: Address::new("", a.as_str()),
                optional: false,
                response: Response::None,
            })
        })
        .collect();
    e.attendees = kept;
    if e.attendees.is_empty() {
        e.organizer = None;
    } else if e.organizer.as_ref().is_none_or(|o| o.email.is_empty()) {
        e.organizer = Some(Address::new("", me));
    }
    Ok(e)
}

/// The text to PUT: one event, in its zone, signed with our own PRODID.
#[must_use]
pub fn write(e: &Event, now: Timestamp) -> String {
    let opts = WriteOptions { method: String::new(), now };
    let text = write_in(&[e], &[], &opts, Some(Zone::UTC));
    text.replacen("PRODID:-//MailCraft//MailCraft//EN", &format!("PRODID:{PRODID}"), 1)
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

// ---- answering by editing the text, so nothing else in the event is lost ----

/// The logical lines of an `.ics` (folded lines joined).
fn unfold(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for raw in text.split('\n') {
        let line = raw.strip_suffix('\r').unwrap_or(raw);
        if let Some(rest) = line.strip_prefix([' ', '\t'])
            && let Some(last) = out.last_mut()
        {
            last.push_str(rest);
        } else {
            out.push(line.to_owned());
        }
    }
    while out.last().is_some_and(String::is_empty) {
        out.pop();
    }
    out
}

/// Folds a line at 75 octets on char boundaries.
fn fold_line(line: &str, out: &mut String) {
    let mut width = 0;
    for c in line.chars() {
        let n = c.len_utf8();
        if width + n > 74 {
            out.push_str("\r\n ");
            width = 1;
        }
        out.push(c);
        width += n;
    }
    out.push_str("\r\n");
}

/// Splits at the first `sep` outside double quotes.
fn split_outside(s: &str, sep: char) -> Option<(&str, &str)> {
    let mut quoted = false;
    for (i, c) in s.char_indices() {
        if c == '"' {
            quoted = !quoted;
        } else if c == sep && !quoted {
            return Some((&s[..i], &s[i + c.len_utf8()..]));
        }
    }
    None
}

fn partstat(a: Answer) -> &'static str {
    match a {
        Answer::None => "NEEDS-ACTION",
        Answer::Accepted => "ACCEPTED",
        Answer::Tentative => "TENTATIVE",
        Answer::Declined => "DECLINED",
    }
}

/// Sets `address`'s `PARTSTAT` on every `ATTENDEE` line that names it, and drops `METHOD` (a stored
/// calendar object must not carry one, RFC 4791 §4.1). `None` when the text names no such guest.
#[must_use]
pub fn set_answer(text: &str, address: &str, answer: Answer) -> Option<String> {
    let mut hit = false;
    let mut out = String::new();
    for line in unfold(text) {
        let upper = line.to_ascii_uppercase();
        if upper.starts_with("METHOD:") {
            continue;
        }
        if (upper.starts_with("ATTENDEE;") || upper.starts_with("ATTENDEE:"))
            && let Some((head, value)) = split_outside(&line, ':')
            && value.to_ascii_lowercase().strip_prefix("mailto:").is_some_and(|a| same(a, address))
        {
            let mut params: Vec<String> = Vec::new();
            let mut rest = head;
            let mut first = true;
            while !rest.is_empty() {
                let (one, more) = split_outside(rest, ';').unwrap_or((rest, ""));
                if first {
                    params.push(one.to_owned());
                    first = false;
                } else if !one.to_ascii_uppercase().starts_with("PARTSTAT=") {
                    params.push(one.to_owned());
                }
                rest = more;
            }
            params.push(format!("PARTSTAT={}", partstat(answer)));
            hit = true;
            fold_line(&format!("{}:{value}", params.join(";")), &mut out);
            continue;
        }
        fold_line(&line, &mut out);
    }
    hit.then_some(out)
}
