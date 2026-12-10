use std::time::Duration;

use super::types::Rect;

/// At least this long between the starts of two asks on one seat.
pub const MIN_GAP: Duration = Duration::from_secs(45);
/// The gap for an ask that carries a thread: a home chat turn paced by a person, not a script.
pub const THREAD_GAP: Duration = Duration::from_secs(10);
/// After a navigation the old page may still answer for a moment: wait this long before polling the new one.
pub(super) const NAV_SETTLE: Duration = if cfg!(test) { Duration::ZERO } else { Duration::from_secs(2) };
/// An answer must hold still this long (and the seat be idle) before it is the answer.
pub const STABLE_FOR: Duration = Duration::from_secs(3);
/// An ask gives up after this long.
pub const ASK_TIMEOUT: Duration = Duration::from_mins(3);
/// A freshly created seat has this long to load, with its adapter ready, before the ask fails.
pub(super) const LOAD_TIMEOUT: Duration = Duration::from_mins(1);
pub(super) const POLL_EVERY: Duration = Duration::from_secs(1);
/// One evaluation that never calls back (a page still loading) is abandoned after this.
pub(super) const EVAL_TIMEOUT: Duration = Duration::from_secs(8);
/// The largest prompt a seat is given (the door checks the same limit).
pub const MAX_PROMPT_BYTES: usize = 64 * 1024;
pub(super) const MAX_ADAPTER_BYTES: u64 = 256 * 1024;
/// Where a background seat lives while it is hidden: off-screen, so creating it never flashes.
pub(super) const PARKED: Rect = Rect { x: -5000.0, y: -5000.0, width: 1100.0, height: 760.0 };
/// A browser the sign-in pages of the four sites accept (WKWebView's own user agent has no `Safari/` token).
pub(super) const SAFARI_UA: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";

/// The one site the in-app pages (Help, Mathematics) may show.
pub(super) const PAGE_HOST: &str = "kun.databayt.org";

/// The gap between two asks of a seat: [`THREAD_GAP`] for a thread's turn, [`MIN_GAP`] for everything else.
#[must_use]
pub(super) const fn gap_for(thread: bool) -> Duration {
    if thread { THREAD_GAP } else { MIN_GAP }
}
