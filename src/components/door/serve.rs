use std::{
    collections::HashSet,
    path::{Path, PathBuf},
    sync::{
        LazyLock, Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    time::SystemTime,
};

use super::{
    asker::{Asker, WebAsker},
    bus,
    config::{BEAT_EVERY, POLL_EVERY, TARGETS_EVERY},
    files::{claim, clean_stale, ensure_dirs, finish, listing, now_ms, read_bus, read_request, sub, write_alive, write_out},
    queries::{door_dir, reply_from},
    types::{Reply, Request},
};

/// Seats with a request being asked: one request per seat at a time.
static RUNNING: LazyLock<Mutex<HashSet<String>>> = LazyLock::new(Mutex::default);
static STARTED: AtomicBool = AtomicBool::new(false);

pub(super) fn running() -> std::sync::MutexGuard<'static, HashSet<String>> {
    RUNNING.lock().unwrap_or_else(PoisonError::into_inner)
}

/// A claimed request: a web seat's, or the bus's.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Work {
    Seat(Request),
    Bus(bus::BusRequest),
}

/// One pass over `in/`: claims what can run (oldest first, one per seat), answers what is invalid, and
/// returns the claimed seat requests. A request for a seat that is already being asked stays in `in/`.
/// Bus requests (they name a `target`) are not touched: see [`take_work`].
#[must_use]
pub fn take_requests(dir: &Path, seats: &[String]) -> Vec<Request> {
    scan(dir, seats, false)
        .into_iter()
        .filter_map(|w| match w {
            Work::Seat(r) => Some(r),
            Work::Bus(_) => None,
        })
        .collect()
}

/// [`take_requests`] and the bus requests too. A bus request is never held back by a busy seat, and a seat
/// request never by the bus: the bus's limits are checked when it is served.
#[must_use]
pub fn take_work(dir: &Path, seats: &[String]) -> Vec<Work> {
    scan(dir, seats, true)
}

fn scan(dir: &Path, seats: &[String], with_bus: bool) -> Vec<Work> {
    let mut taken = Vec::new();
    for (stem, _) in listing(dir, "in") {
        let text = std::fs::read_to_string(sub(dir, "in").join(format!("{stem}.json"))).ok();
        if text.as_deref().is_some_and(bus::is_bus_text) {
            if !with_bus || !matches!(claim(dir, &stem), Ok(true)) {
                continue;
            }
            match read_bus(dir, &stem) {
                Ok(req) => taken.push(Work::Bus(req)),
                Err(why) => {
                    let _ = write_out(dir, &Reply::failure(&stem, why));
                    finish(dir, &stem);
                }
            }
            continue;
        }
        // Peek first so a request for a busy seat is left alone, then claim and judge the claimed copy.
        let peek = text.and_then(|t| serde_json::from_str::<Request>(&t).ok());
        if let Some(p) = &peek
            && running().contains(&p.seat)
        {
            continue;
        }
        if !matches!(claim(dir, &stem), Ok(true)) {
            continue;
        }
        match read_request(dir, &stem, seats) {
            Ok(req) => {
                if running().insert(req.seat.clone()) {
                    taken.push(Work::Seat(req));
                } else {
                    // Another request took the seat during this pass: put it back for the next one.
                    let _ = std::fs::rename(sub(dir, "work").join(format!("{stem}.json")), sub(dir, "in").join(format!("{stem}.json")));
                }
            }
            Err(why) => {
                let _ = write_out(dir, &Reply::failure(&stem, why));
                finish(dir, &stem);
            }
        }
    }
    taken
}

/// Asks one claimed request, writes its answer and frees its seat.
pub(super) async fn serve<A: Asker>(dir: &Path, asker: &A, req: Request) {
    // A chat site never gets a key or a password, whatever the agent that asks has put in its question.
    let events = asker.ask(&req.seat, &crate::gate::redact::redact(&req.prompt).0).await;
    let reply = reply_from(&req.id, &events);
    if let Err(e) = write_out(dir, &reply) {
        tracing::warn!("door: could not write the answer for {}: {e}", req.id);
    }
    finish(dir, &req.id);
    running().remove(&req.seat);
}

/// Asks one claimed seat request after the bus's rule for a `from`: a request with none is the old one and
/// runs as ever; one naming an unknown or private run is refused, and its seat is freed.
async fn serve_seat<A: Asker>(dir: &Path, bus: &bus::Bus, asker: &A, req: Request) {
    match bus.check_seat(req.from.as_deref()) {
        Ok(()) => serve(dir, asker, req).await,
        Err(why) => {
            let _ = write_out(dir, &Reply::failure(&req.id, why));
            finish(dir, &req.id);
            running().remove(&req.seat);
        }
    }
}

/// Opens the door: cleans up, then looks at `in/` every second and keeps `alive` fresh.
pub(super) async fn run<A: Asker + bus::Runner + Clone>(dir: PathBuf, asker: A) {
    if let Err(e) = ensure_dirs(&dir) {
        tracing::warn!("door: {} is not usable: {e}", dir.display());
        return;
    }
    let cleaned = clean_stale(&dir, SystemTime::now());
    if cleaned > 0 {
        tracing::info!("door: {cleaned} interrupted request(s) answered");
    }
    // The targets first: a client that sees `alive` with `bus` finds them.
    {
        let (dir, asker) = (dir.clone(), asker.clone());
        let _ = tokio::task::spawn_blocking(move || bus::write_targets(&dir, &asker)).await;
    }
    write_alive(&dir, now_ms());
    let mut last_beat = tokio::time::Instant::now();
    let mut last_targets = tokio::time::Instant::now();
    let bus = bus::global().clone();
    loop {
        tokio::time::sleep(POLL_EVERY).await;
        if last_targets.elapsed() >= TARGETS_EVERY {
            let (dir, asker) = (dir.clone(), asker.clone());
            tokio::task::spawn_blocking(move || bus::write_targets(&dir, &asker));
            last_targets = tokio::time::Instant::now();
        }
        if last_beat.elapsed() >= BEAT_EVERY {
            write_alive(&dir, now_ms());
            last_beat = tokio::time::Instant::now();
        }
        let scan = {
            let dir = dir.clone();
            tokio::task::spawn_blocking(move || {
                if listing(&dir, "in").is_empty() {
                    return Vec::new();
                }
                let seats: Vec<String> = crate::brainstorm::seat_infos().into_iter().filter(|s| s.adapter).map(|s| s.id).collect();
                take_work(&dir, &seats)
            })
            .await
        };
        for work in scan.unwrap_or_default() {
            let (dir, asker, bus) = (dir.clone(), asker.clone(), bus.clone());
            tauri::async_runtime::spawn(async move {
                match work {
                    Work::Seat(req) => serve_seat(&dir, &bus, &asker, req).await,
                    Work::Bus(req) => bus.serve_bus(&dir, &asker, req).await,
                }
            });
        }
    }
}

/// Starts the door once for the whole app, however many windows there are.
pub(super) fn start() {
    if STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    let Some(dir) = door_dir() else {
        tracing::warn!("door: there is no home folder, so the door stays shut");
        return;
    };
    tauri::async_runtime::spawn(run(dir, WebAsker));
}
