//! The loop is driven by Tokio's paused clock: sleeping advances time instantly and deterministically.

use std::{
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
    time::Duration,
};

use serde_json::{Value, json};
use tokio::time::sleep;

use super::{Live, Watch, key};

const TICK: Duration = Duration::from_secs(10);
const LEASE: Duration = Duration::from_secs(25);

type Sent = Arc<Mutex<Vec<Value>>>;

/// A producer whose value the test sets; counts its computes.
struct Probe {
    value: Arc<Mutex<Option<Value>>>,
    computes: Arc<AtomicUsize>,
    sent: Sent,
}

impl Probe {
    fn new(v: Value) -> Self {
        Self { value: Arc::new(Mutex::new(Some(v))), computes: Arc::default(), sent: Arc::default() }
    }

    fn set(&self, v: Option<Value>) {
        *self.value.lock().unwrap() = v;
    }

    fn watch(&self, live: &Live, name: &str) -> Watch {
        let (value, computes, sent) = (self.value.clone(), self.computes.clone(), self.sent.clone());
        live.watch(
            name,
            TICK,
            LEASE,
            move |v| sent.lock().unwrap().push(v.clone()),
            move || {
                computes.fetch_add(1, Ordering::SeqCst);
                let v = value.lock().unwrap().clone();
                async move { v }
            },
        )
    }

    fn sent(&self) -> Vec<Value> {
        self.sent.lock().unwrap().clone()
    }

    fn computes(&self) -> usize {
        self.computes.load(Ordering::SeqCst)
    }
}

#[tokio::test(start_paused = true)]
async fn first_value_is_sent() {
    let (live, p) = (Live::default(), Probe::new(json!(1)));
    assert_eq!(p.watch(&live, "t"), Watch::Started);
    sleep(Duration::from_millis(1)).await;
    assert_eq!(p.sent(), vec![json!(1)]);
}

#[tokio::test(start_paused = true)]
async fn unchanged_value_is_not_resent() {
    let (live, p) = (Live::default(), Probe::new(json!({ "a": [1, 2] })));
    p.watch(&live, "t");
    for _ in 0..4 {
        sleep(TICK).await;
        p.watch(&live, "t");
    }
    assert!(p.computes() >= 4, "the loop kept computing: {}", p.computes());
    assert_eq!(p.sent().len(), 1, "same value: one event only");
}

#[tokio::test(start_paused = true)]
async fn changed_value_is_sent_and_none_keeps_the_last() {
    let (live, p) = (Live::default(), Probe::new(json!(1)));
    p.watch(&live, "t");
    sleep(Duration::from_millis(1)).await;
    p.set(Some(json!(2)));
    sleep(TICK).await;
    p.set(None);
    p.watch(&live, "t");
    sleep(TICK).await;
    p.set(Some(json!(2)));
    p.watch(&live, "t");
    sleep(TICK).await;
    assert_eq!(p.sent(), vec![json!(1), json!(2)], "None sent nothing and did not reset the last value");
}

#[tokio::test(start_paused = true)]
async fn loop_ends_when_the_lease_lapses() {
    let (live, p) = (Live::default(), Probe::new(json!(1)));
    p.watch(&live, "t");
    sleep(LEASE + TICK + TICK).await;
    assert!(!live.running("t"));
    let seen = p.computes();
    sleep(TICK * 10).await;
    assert_eq!(p.computes(), seen, "no compute after the lapse");
    // A new watcher starts a fresh loop, and its first value is sent again even if unchanged.
    assert_eq!(p.watch(&live, "t"), Watch::Started);
    sleep(Duration::from_millis(1)).await;
    assert_eq!(p.sent(), vec![json!(1), json!(1)]);
}

#[tokio::test(start_paused = true)]
async fn renewal_keeps_it_alive() {
    let (live, p) = (Live::default(), Probe::new(json!(1)));
    p.watch(&live, "t");
    for _ in 0..10 {
        sleep(TICK).await;
        assert_eq!(p.watch(&live, "t"), Watch::Renewed);
    }
    assert!(live.running("t"));
    assert!(p.computes() >= 10);
}

#[tokio::test(start_paused = true)]
async fn one_loop_per_name_with_two_watchers() {
    let (live, p) = (Live::default(), Probe::new(json!(1)));
    let other = Probe::new(json!(9));
    assert_eq!(p.watch(&live, "t"), Watch::Started);
    assert_eq!(other.watch(&live, "t"), Watch::Renewed, "the second watcher joins the first loop");
    sleep(TICK * 2 + Duration::from_millis(1)).await;
    assert_eq!(other.computes(), 0);
    assert_eq!(p.computes(), 3, "one loop: one compute per tick (0, 10, 20 s; the 25 s lease ends it at 30)");
    // A different name is its own loop.
    assert_eq!(other.watch(&live, "u"), Watch::Started);
}

#[tokio::test(start_paused = true)]
async fn stop_ends_at_once_and_a_restart_is_a_new_loop() {
    let (live, p) = (Live::default(), Probe::new(json!(1)));
    p.watch(&live, "t");
    sleep(Duration::from_millis(1)).await;
    live.stop("t");
    assert!(!live.running("t"));
    assert_eq!(p.watch(&live, "t"), Watch::Started, "a stop then a watch starts anew");
    sleep(TICK * 2 + Duration::from_millis(1)).await;
    // The first loop woke at its tick, saw it was no longer current and left: the new loop alone computes (0, 10, 20 s).
    assert_eq!(p.computes(), 1 + 3);
    assert_eq!(p.sent(), vec![json!(1), json!(1)]);
}

#[tokio::test(start_paused = true)]
async fn a_slow_compute_never_overlaps_itself() {
    let live = Live::default();
    let (active, worst) = (Arc::new(AtomicUsize::new(0)), Arc::new(AtomicUsize::new(0)));
    let (a, w) = (active.clone(), worst.clone());
    live.watch("t", TICK, LEASE, |_| {}, move || {
        let (a, w) = (a.clone(), w.clone());
        async move {
            w.fetch_max(a.fetch_add(1, Ordering::SeqCst) + 1, Ordering::SeqCst);
            sleep(TICK * 3).await;
            a.fetch_sub(1, Ordering::SeqCst);
            Some(json!(1))
        }
    });
    sleep(TICK * 8).await;
    assert_eq!(worst.load(Ordering::SeqCst), 1);
}

#[test]
fn key_is_a_valid_event_name_and_never_shared() {
    assert_eq!(key("issues", &["tech", "kun"]), "issues/tech/kun");
    assert_eq!(key("issues", &["tech", ""]), "issues/tech/");
    assert_eq!(key("issues", &["a.b"]), "issues/a_2e_b");
    assert_eq!(key("issues", &["a_b"]), "issues/a__b");
    assert_ne!(key("issues", &["a.b"]), key("issues", &["a_2e_b"]));
    assert!(key("issues", &["x y/é"]).chars().all(|c| c.is_ascii_alphanumeric() || "-_/".contains(c)));
}
