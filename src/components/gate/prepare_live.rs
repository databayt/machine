//! `prepare`'s reads and writes on this computer: the packs and categories (kept for two minutes, as the page kept them),
//! Rust's reader, the pack's data class and the ledger.

use std::{
    sync::{Mutex, PoisonError, atomic::Ordering},
    time::{Duration, Instant},
};

use serde_json::{Value, json};

use super::{
    lanes::LaneTable,
    ledger::{self, Entry, Line},
    prepare::Deps,
    queries::{categories_in, lanes_in, packs_now},
    state::{DIRTY, KICK, login, machine},
    types::GatePack,
};
use crate::{
    intent::{self, Reading, Request},
    pack::{self, DataClass, station},
    settings::{self, LaneModels},
};

const TTL: Duration = Duration::from_mins(2);

static PACKS: Mutex<Option<(Instant, Vec<GatePack>)>> = Mutex::new(None);
static CATEGORIES: Mutex<Option<(Instant, Value)>> = Mutex::new(None);
static LANES: Mutex<Option<(Instant, LaneTable)>> = Mutex::new(None);

/// A value read at most every [`TTL`]; one that came back empty is read again at once (a file that was not there yet).
fn kept<T: Clone>(slot: &Mutex<Option<(Instant, T)>>, empty: impl Fn(&T) -> bool, read: impl FnOnce() -> T) -> T {
    let mut held = slot.lock().unwrap_or_else(PoisonError::into_inner);
    if let Some((at, value)) = held.as_ref()
        && at.elapsed() < TTL
        && !empty(value)
    {
        return value.clone();
    }
    let value = read();
    *held = Some((Instant::now(), value.clone()));
    value
}

pub struct Live;

impl Deps for Live {
    fn packs(&self) -> Vec<GatePack> {
        kept(&PACKS, Vec::is_empty, || packs_now().unwrap_or_default())
    }

    fn categories(&self) -> Value {
        let none = || json!({ "version": 1, "fallback": null, "categories": [] });
        kept(&CATEGORIES, |v| v["categories"].as_array().is_none_or(Vec::is_empty), || pack::kun_dir().ok().and_then(|k| categories_in(&k).ok()).unwrap_or_else(none))
    }

    fn lanes(&self) -> LaneTable {
        kept(&LANES, LaneTable::is_empty, || pack::kun_dir().map(|k| lanes_in(&k)).unwrap_or_default())
    }

    // Read every time: a lane's model changed in Settings counts from the next new chat, not two minutes later.
    fn lane_models(&self) -> LaneModels {
        settings::load().map(|s| s.lane_models).unwrap_or_default()
    }

    fn read(&self, request: &Request) -> Option<Reading> {
        intent::read_now(request).ok()
    }

    fn owns_data(&self, dept: &str) -> bool {
        pack::kun_dir().ok().and_then(|k| pack::info_in(&k, dept).ok()).is_some_and(|p| p.data == DataClass::Own)
    }

    fn record(&self, line: Line) -> Option<Line> {
        let done = ledger::complete(line, &login(), station::iso_utc_ms(station::now_ms())).ok()?;
        ledger::append(&ledger::path_in(&machine().ok()?), &Entry::Line(done.clone())).ok()?;
        DIRTY.store(true, Ordering::SeqCst);
        KICK.notify_one();
        Some(done)
    }
}
