use std::{sync::{LazyLock, Mutex, PoisonError}, time::Duration};

use super::{gather::f, resource_types::Internet};

/// A small public file, fetched with a range so it is always about 2 MB, for the speed reading.
pub const SPEED_URL: &str = "https://cdn.databayt.org/hogwarts/story.mp4";

const SPEED_BYTES: u64 = 2 * 1024 * 1024;

/// The speed is measured at most this often.
pub const SPEED_EVERY_SECS: u64 = 3600;

/// What the last pass learned about the line.
#[derive(Debug, Clone, Default)]
pub struct NetState {
    pub latency_ms: Option<f64>,
    pub mbps_down: Option<f64>,
    pub measured_at: Option<String>,
    /// Unix second of the last speed reading.
    pub measured_unix: u64,
    /// Whether the last heartbeat reached kun.
    pub reached: Option<bool>,
}

pub static NET: LazyLock<Mutex<NetState>> = LazyLock::new(|| Mutex::new(NetState::default()));

#[must_use]
pub fn internet_now() -> Internet {
    let n = NET.lock().unwrap_or_else(PoisonError::into_inner).clone();
    Internet { online: n.reached.unwrap_or(true), latency_ms: n.latency_ms, mbps_down: n.mbps_down, measured_at: n.measured_at }
}

/// Megabits a second for `bytes` in `secs`.
#[must_use]
pub fn mbps(bytes: u64, secs: f64) -> Option<f64> {
    (bytes > 0 && secs > 0.0).then(|| (f(bytes) * 8.0 / secs / 1e6 * 10.0).round() / 10.0)
}

/// Times a 2 MB ranged download; `None` on any failure.
pub async fn measure_mbps() -> Option<f64> {
    let client = reqwest::Client::builder().timeout(Duration::from_secs(20)).user_agent(concat!("kun-machine/", env!("CARGO_PKG_VERSION"))).build().ok()?;
    let start = std::time::Instant::now();
    let res = client.get(SPEED_URL).header(reqwest::header::RANGE, format!("bytes=0-{}", SPEED_BYTES - 1)).send().await.ok()?;
    if !res.status().is_success() {
        return None;
    }
    let bytes = res.bytes().await.ok()?.len() as u64;
    mbps(bytes, start.elapsed().as_secs_f64())
}

/// Takes the hourly speed reading when it is due; `now_unix` and `now_iso` stamp it.
pub async fn refresh_speed(now_unix: u64, now_iso: &str) {
    let due = {
        let n = NET.lock().unwrap_or_else(PoisonError::into_inner);
        now_unix.saturating_sub(n.measured_unix) >= SPEED_EVERY_SECS
    };
    if !due {
        return;
    }
    let got = measure_mbps().await;
    let mut n = NET.lock().unwrap_or_else(PoisonError::into_inner);
    // A failed reading is retried next pass, but only after a short pause, not every 10 minutes forever hot.
    n.measured_unix = now_unix;
    if let Some(v) = got {
        n.mbps_down = Some(v);
        n.measured_at = Some(now_iso.to_owned());
    }
}

/// Records the heartbeat round trip (or its failure).
pub fn note_heartbeat(latency_ms: Option<f64>, reached: bool) {
    let mut n = NET.lock().unwrap_or_else(PoisonError::into_inner);
    n.reached = Some(reached);
    if latency_ms.is_some() {
        n.latency_ms = latency_ms;
    }
}
