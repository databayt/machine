//! The funnel's numbers as the page reads them: a share as "26%", an interval as "10–50%", a bar's width. Moved from the page
//! (`pure.ts`'s `pct`, `interval`, `convLine`, `rateLine`, `barWidth` and `stepRate`); `figures.fixture.json` holds what the
//! page answered for each case, rounding and dashes included.

use super::metrics::Conv;

/// `Math.round`: halves go up, so -2.5 is -2 (Rust's `round` sends it to -3).
fn js_round(x: f64) -> f64 {
    if (x.fract() + 0.5).abs() < f64::EPSILON { x.ceil() } else { x.round() }
}

/// A number as JavaScript writes it in a template string: no trailing ".0", no "-0".
fn plain(x: f64) -> String {
    format!("{}", if x == 0.0 { 0.0 } else { x })
}

/// 0.256 gives "26%" (one decimal under 10%: "4.5%"); nothing, or not a number, gives "—".
#[must_use]
pub fn pct(rate: Option<f64>) -> String {
    let Some(rate) = rate.filter(|r| r.is_finite()) else { return "—".to_owned() };
    let p = rate * 100.0;
    let shown = if p < 10.0 && p > 0.0 { js_round(p * 10.0) / 10.0 } else { js_round(p) };
    format!("{}%", plain(shown))
}

/// An interval as "10–50%"; either end missing gives "—".
#[must_use]
pub fn interval(lo: Option<f64>, hi: Option<f64>) -> String {
    match (lo.filter(|v| v.is_finite()), hi.filter(|v| v.is_finite())) {
        (Some(lo), Some(hi)) => format!("{}–{}", pct(Some(lo)).replace('%', ""), pct(Some(hi))),
        _ => "—".to_owned(),
    }
}

/// "25% [10–50%] n=8".
#[must_use]
pub fn conv_line(conv: &Conv) -> String {
    format!("{} [{}] n={}", pct(Some(conv.rate)), interval(Some(conv.lo), Some(conv.hi)), conv.n)
}

/// A variant's reply rate with its interval: "20% [10–35%]"; no sends yet gives "—".
#[must_use]
pub fn rate_line(rate: Option<f64>, lo: Option<f64>, hi: Option<f64>) -> String {
    rate.map_or_else(|| "—".to_owned(), |r| format!("{} [{}]", pct(Some(r)), interval(lo, hi)))
}

/// A bar's width in percent of the biggest count; a step with any count shows at least 2%.
#[must_use]
pub fn bar_width(count: u32, max: u32) -> u32 {
    if max == 0 || count == 0 {
        return 0;
    }
    // A percentage of a u32 ratio is far below 2^53, so the float round is exact.
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
    let width = js_round(f64::from(count) / f64::from(max) * 100.0) as u32;
    width.max(2)
}

/// A step's share of the one before: "20%" once measured, "~6.8%" while it is an assumption, "" for a step without one.
#[must_use]
pub fn step_rate(rate: Option<&Conv>, expected: Option<f64>) -> String {
    match (rate, expected) {
        (Some(c), _) => pct(Some(c.rate)),
        (None, Some(e)) => format!("~{}", pct(Some(e))),
        (None, None) => String::new(),
    }
}

#[cfg(test)]
#[path = "figures_test.rs"]
mod tests;
