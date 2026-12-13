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

/// Windows only (machine#198): Google refuses to sign in from an embedded browser, so on the sites' sign-in pages the
/// "Continue with Google" button is hidden and one line points to the email code instead. Text-matched, so it
/// survives the sites' markup changes; it touches nothing but those buttons.
pub(super) const NO_GOOGLE_JS: &str = r#"(function(){
  if (window.__kunNoGoogle) return; window.__kunNoGoogle = true;
  var ar = (document.documentElement.lang || navigator.language || "").indexOf("ar") === 0;
  var note = ar
    ? "تسجيل الدخول عبر Google لا يعمل داخل التطبيق على ويندوز. اكتب بريدك (نفس بريد Google) واضغط متابعة، وسيصلك رمز على البريد."
    : "Google sign-in does not work inside the app on Windows. Type your email (the same Google address) and press Continue: a code comes by email.";
  function sweep(){
    var hid = false;
    document.querySelectorAll("button, a[role=button], a[href*='google']").forEach(function(b){
      if (b.dataset.kunNoGoogle) return;
      var t = (b.textContent || "") + " " + (b.getAttribute("aria-label") || "") + " " + (b.getAttribute("href") || "");
      if (!/google/i.test(t)) return;
      b.dataset.kunNoGoogle = "1"; b.style.display = "none"; hid = true;
      if (!document.getElementById("kun-no-google")) {
        var p = document.createElement("p");
        p.id = "kun-no-google"; p.dir = "auto"; p.textContent = note;
        p.style.cssText = "margin:12px 0;padding:10px 12px;border-radius:10px;background:#fff4d6;color:#5a4400;font:14px/1.5 system-ui,sans-serif;";
        b.parentNode && b.parentNode.insertBefore(p, b);
      }
    });
    return hid;
  }
  function start(){ sweep(); new MutationObserver(sweep).observe(document.documentElement, { childList: true, subtree: true }); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();"#;

/// The one site the in-app pages (Help, Mathematics) may show.
pub(super) const PAGE_HOST: &str = "kun.databayt.org";

/// The gap between two asks of a seat: [`THREAD_GAP`] for a thread's turn, [`MIN_GAP`] for everything else.
#[must_use]
pub(super) const fn gap_for(thread: bool) -> Duration {
    if thread { THREAD_GAP } else { MIN_GAP }
}
