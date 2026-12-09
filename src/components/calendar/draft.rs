use mailcraft_ical::{WriteOptions, write_in};
use mailcraft_model::{Address, Attendee, Event, Response, is_valid_email};
use mailcraft_time::{DateTime, Timestamp, Zone};

use super::{
    ics::{parse_day, parse_instant, same, utc},
    model::{CalError, Draft, MAX_ATTENDEES, MAX_DESCRIPTION, MAX_LOCATION, MAX_TITLE, PRODID},
};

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
