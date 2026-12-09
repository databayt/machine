//! What a wave says about itself: its number, whether it is still open, how many schools got their message, and the market a
//! school is in. Moved from the page (`pure.ts`'s `openWaves`, `sentIn`, `waveNumber` and `marketOf`); `waves.fixture.json`
//! holds what the page answered for each case.

use super::types::Wave;

/// "2" of `w2`, else the id as written.
#[must_use]
pub(super) fn number_of(id: &str) -> String {
    match id.strip_prefix(['w', 'W']) {
        Some(n) if !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()) => n.to_owned(),
        _ => id.to_owned(),
    }
}

/// `gulf-B` gives `gulf`: the market is what a person needs, the tier is the loop's own.
#[must_use]
pub(super) fn market_of(segment: &str) -> String {
    segment.split('-').next().unwrap_or_default().to_lowercase()
}

/// Counts the sent schools and decides whether the wave is still to approve or to finish sending. Run again after the sent flags change.
pub(super) fn tally(wave: &mut Wave) {
    let sent = wave.rows.iter().filter(|r| r.sent).count();
    wave.sent = u32::try_from(sent).unwrap_or(u32::MAX);
    wave.open = wave.approved.is_none() || sent < wave.rows.len();
}

#[cfg(test)]
#[path = "waves_test.rs"]
mod tests;
