//! The language probe's summary: per clip language, how far apart the confidences and the detect-only shares are.

use serde::Serialize;

use super::ProbeRow;

/// min, median and max of some confidences.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub(in crate::voice::eval) struct Stats {
    pub(super) min: f32,
    pub(super) median: f32,
    pub(super) max: f32,
}

pub(super) fn stats(mut v: Vec<f32>) -> Stats {
    v.sort_by(f32::total_cmp);
    let n = v.len();
    let median = match n {
        0 => 0.0,
        _ if n % 2 == 1 => v[n / 2],
        _ => f32::midpoint(v[n / 2 - 1], v[n / 2]),
    };
    Stats { min: v.first().copied().unwrap_or(0.0), median, max: v.last().copied().unwrap_or(0.0) }
}

/// One clip language group: the right-language forced decode against the wrong-language one.
#[derive(Debug, Clone, Serialize)]
pub(in crate::voice::eval) struct Group {
    /// `ar`, `en` or `mixed`.
    pub(super) lang: &'static str,
    pub(super) clips: usize,
    pub(super) matching: Stats,
    pub(super) other: Stats,
    /// Clips where `detect` named the clip's own language.
    pub(super) detect_right: usize,
    /// The own language's share of `ar + en` in the detect-only pass (a clip that heard neither counts 0).
    pub(super) share: Stats,
    /// Clips with a share of at least 0.60, 0.75 and 0.90.
    pub(super) at60: usize,
    pub(super) at75: usize,
    pub(super) at90: usize,
    /// Clips where the detect-only pass heard neither language.
    pub(super) unheard: usize,
    /// Median ms of the detect-only pass, and of the forced decode in the clip's own language.
    pub(super) detect_ms: u64,
    pub(super) forced_ms: u64,
}

/// The median of some times (the middle two averaged, rounded down).
pub(super) fn median_ms(mut v: Vec<u64>) -> u64 {
    v.sort_unstable();
    match v.len() {
        0 => 0,
        n if n % 2 == 1 => v[n / 2],
        n => u64::midpoint(v[n / 2 - 1], v[n / 2]),
    }
}

/// The ms of the forced decode in the clip's own language.
fn conf_ms(r: &ProbeRow) -> u64 {
    if r.own == "en" { r.en.ms } else { r.ar.ms }
}

pub(super) fn summarize(rows: &[ProbeRow]) -> Vec<Group> {
    ["ar", "en", "mixed"]
        .into_iter()
        .filter_map(|group| {
            let sel: Vec<&ProbeRow> = rows.iter().filter(|r| r.group == group).collect();
            let conf = |r: &ProbeRow, own: bool| if (r.own == "en") == own { r.en.conf } else { r.ar.conf };
            let shares: Vec<f32> = sel.iter().map(|r| r.spot.share.unwrap_or(0.0)).collect();
            let at = |floor: f32| shares.iter().filter(|s| **s >= floor).count();
            (!sel.is_empty()).then(|| Group {
                lang: group,
                clips: sel.len(),
                matching: stats(sel.iter().map(|r| conf(r, true)).collect()),
                other: stats(sel.iter().map(|r| conf(r, false)).collect()),
                detect_right: sel.iter().filter(|r| r.detect.lang == r.own).count(),
                at60: at(0.60),
                at75: at(0.75),
                at90: at(0.90),
                unheard: sel.iter().filter(|r| r.spot.share.is_none()).count(),
                detect_ms: median_ms(sel.iter().map(|r| r.spot.ms).collect()),
                forced_ms: median_ms(sel.iter().map(|r| conf_ms(r)).collect()),
                share: stats(shares.clone()),
            })
        })
        .collect()
}

