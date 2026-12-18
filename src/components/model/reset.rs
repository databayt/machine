//! When a usage limit lifts, from the CLI's own words (`9pm (Asia/Riyadh)`, `10:30am`). Pure.

use mailcraft_time::Zone;

/// How long a fallback holds when the reset time cannot be read: one usage window.
pub const WINDOW_SECS: i64 = 5 * 3600;
const DAY_SECS: i64 = 86_400;

/// The next instant (seconds since 1970) the clock in `resets` shows, after `now`. The zone in brackets counts; without one,
/// `local` (minutes east of UTC) does. `None` when the words are not a time of day.
#[must_use]
pub fn reset_at(resets: &str, now: i64, local: i32) -> Option<i64> {
    let (clock, zone) = match resets.split_once('(') {
        Some((c, z)) => (c, Zone::named(z.trim_end_matches([')', ' ']).trim()).map(|z| z.offset_at(now))),
        None => (resets, None),
    };
    let clock = clock.trim().to_ascii_lowercase();
    let clock = clock.as_str();
    let offset = i64::from(zone.unwrap_or(local)) * 60;
    let (digits, half) = match clock.strip_suffix("am").or_else(|| clock.strip_suffix("pm")) {
        Some(d) => (d.trim(), Some(clock.ends_with("pm"))),
        None => (clock, None),
    };
    let (h, m) = digits.split_once(':').unwrap_or((digits, "0"));
    let (mut h, m): (i64, i64) = (h.parse().ok()?, m.parse().ok()?);
    if !(0..60).contains(&m) || !(0..24).contains(&h) || (half.is_some() && !(1..=12).contains(&h)) {
        return None;
    }
    if let Some(pm) = half {
        h = h % 12 + if pm { 12 } else { 0 };
    }
    let today = (now + offset).div_euclid(DAY_SECS) * DAY_SECS - offset;
    let at = today + h * 3600 + m * 60;
    Some(if at <= now { at + DAY_SECS } else { at })
}
