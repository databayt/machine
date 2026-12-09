//! What the time grid and the month draw: for each visible day, the events that touch it in order (all-day first, then by
//! start, then by title), each with the minutes it covers that day and its column among the events beside it. The page used to
//! work this out from the events; it now asks, and `columns.fixture.json` holds what its version answered.

use std::collections::HashMap;

use serde::Serialize;
use ts_rs::TS;

use super::{
    civil::parse_day,
    layout::{Item, collate, layout_day},
    model::CalEvent,
    span::{Span, span_of, zone_of},
};

/// One event on one day. `index` is its place in the list the page sent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "calendar/types.ts")]
pub(super) struct Slot {
    pub index: u32,
    /// The part of the day it covers, in minutes from midnight (all-day: 0 to 1440).
    pub start_min: u32,
    pub end_min: u32,
    /// The column it takes beside the others, from 0, and how many columns its cluster has (a timed event only).
    pub col: u32,
    pub cols: u32,
}

/// A day and the events on it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "calendar/types.ts")]
pub(super) struct Column {
    pub day: String,
    pub slots: Vec<Slot>,
}

/// A key for an occurrence that is stable across renders (a series' occurrences share `href`).
fn key_of(ev: &CalEvent) -> String {
    format!("{}@{}", if ev.href.is_empty() { &ev.uid } else { &ev.href }, ev.start)
}

/// The columns of `days` (`YYYY-MM-DD`) for `events`, read in `zone`. An event is counted at least `min_len` minutes long
/// when its columns are shared.
#[must_use]
pub(super) fn columns(events: &[CalEvent], days: &[String], zone: &str, min_len: u32) -> Vec<Column> {
    let zone = zone_of(zone);
    let spans: Vec<Option<Span>> = events.iter().map(|e| span_of(e, zone)).collect();
    days.iter()
        .map(|text| {
            let Some(day) = parse_day(text) else {
                return Column { day: text.clone(), slots: Vec::new() };
            };
            let mut here: Vec<(usize, Span)> = spans.iter().enumerate().filter_map(|(i, s)| s.filter(|s| s.occurs_on(day)).map(|s| (i, s))).collect();
            here.sort_by(|(a, _), (b, _)| {
                let (a, b) = (&events[*a], &events[*b]);
                b.all_day.cmp(&a.all_day).then_with(|| a.start.cmp(&b.start)).then_with(|| collate(&a.title, &b.title))
            });
            let timed: Vec<Item> = here
                .iter()
                .filter(|(i, _)| !events[*i].all_day)
                .map(|(i, s)| {
                    let (start_min, end_min) = s.clip_to(day);
                    Item { id: key_of(&events[*i]), start_min, end_min }
                })
                .collect();
            // Two events with one key share the last one's place, as the page's map did.
            let at: HashMap<String, (u32, u32)> = layout_day(&timed, min_len).into_iter().map(|p| (p.id, (p.col, p.cols))).collect();
            let slots = here
                .iter()
                .map(|(i, s)| {
                    let (start_min, end_min) = s.clip_to(day);
                    let (col, cols) = if events[*i].all_day { (0, 1) } else { at.get(&key_of(&events[*i])).copied().unwrap_or((0, 1)) };
                    Slot { index: u32::try_from(*i).unwrap_or(u32::MAX), start_min, end_min, col, cols }
                })
                .collect();
            Column { day: text.clone(), slots }
        })
        .collect()
}

#[cfg(test)]
#[path = "columns_test.rs"]
mod tests;
