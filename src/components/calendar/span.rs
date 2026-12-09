//! Where an event sits on the viewer's calendar: the days it touches and the minutes of its first and last day. Instants
//! are read in the viewer's zone (an IANA name; one we do not know reads as UTC). Moved from the page (`pure.ts`);
//! `columns.fixture.json` holds what its version answered, clock changes included.

use mailcraft_time::Zone;

use super::{civil::parse_day, model::CalEvent};

const DAY_SECS: i64 = 86_400;

/// The days (as day numbers) and minutes an event covers.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Span {
    pub start_day: i64,
    /// The last day it touches (inclusive).
    pub end_day: i64,
    pub start_min: u32,
    pub end_min: u32,
}

/// The zone the page names; UTC when it is empty or unknown.
#[must_use]
pub(super) fn zone_of(name: &str) -> Zone {
    Zone::named(name).unwrap_or(Zone::UTC)
}

/// The day and minute of day an instant (seconds) shows in `zone`.
fn local_parts(at: i64, zone: Zone) -> (i64, u32) {
    let shifted = at + i64::from(zone.offset_at(at)) * 60;
    (shifted.div_euclid(DAY_SECS), u32::try_from(shifted.rem_euclid(DAY_SECS) / 60).unwrap_or(0))
}

fn instant(text: &str) -> Option<i64> {
    mailcraft_time::iso_to_timestamp(text, 0)
}

/// Where the event sits. An event that ends at midnight ends the day before. `None` for an event whose times cannot be read.
#[must_use]
pub(super) fn span_of(ev: &CalEvent, zone: Zone) -> Option<Span> {
    if ev.all_day {
        let start_day = parse_day(&ev.start)?;
        let last = parse_day(&ev.end)? - 1;
        return Some(Span { start_day, end_day: last.max(start_day), start_min: 0, end_min: 1440 });
    }
    let start = instant(&ev.start)?;
    let end = instant(&ev.end)?.max(start);
    let (sd, sm) = local_parts(start, zone);
    let (ed, em) = local_parts(end, zone);
    if em == 0 && ed > sd {
        return Some(Span { start_day: sd, end_day: ed - 1, start_min: sm, end_min: 1440 });
    }
    Some(Span { start_day: sd, end_day: ed, start_min: sm, end_min: if ed == sd { em.max(sm) } else { em } })
}

impl Span {
    /// Whether the span touches `day`.
    #[must_use]
    pub(super) fn occurs_on(self, day: i64) -> bool {
        self.start_day <= day && day <= self.end_day
    }

    /// The part of the span that falls on `day`, as minutes of that day.
    #[must_use]
    pub(super) fn clip_to(self, day: i64) -> (u32, u32) {
        (if self.start_day < day { 0 } else { self.start_min }, if self.end_day > day { 1440 } else { self.end_min })
    }
}
