//! The contract's report turned into what the page draws: ordered, with the red duration worked out.

use super::types::{DeliveryReport, DeliveryView, MainState, RepoView};
use crate::needs::epoch_of;

/// Hours between `since` (ISO) and `now` (epoch seconds), one decimal, never negative; `None` when `since` is unreadable.
fn hours_since(since: &str, now: u64) -> Option<f64> {
    let at = epoch_of(since);
    if at == 0 {
        return None;
    }
    let secs = u32::try_from(now.saturating_sub(at)).unwrap_or(u32::MAX);
    Some((f64::from(secs) / 360.0).round() / 10.0)
}

/// Red repos first, then by name (case-insensitive, then exact so the order never flickers).
#[must_use]
pub(super) fn view_of(report: DeliveryReport, now: u64) -> DeliveryView {
    let mut repos: Vec<RepoView> = report
        .repos
        .into_iter()
        .map(|delivery| {
            let red_for_hours = match (delivery.main.state, delivery.main.since.as_deref()) {
                (MainState::Red, Some(since)) => hours_since(since, now),
                _ => None,
            };
            RepoView { delivery, red_for_hours }
        })
        .collect();
    repos.sort_by_cached_key(|r| (r.delivery.main.state != MainState::Red, r.delivery.repo.to_lowercase(), r.delivery.repo.clone()));
    let red = u32::try_from(repos.iter().filter(|r| r.delivery.main.state == MainState::Red).count()).unwrap_or(u32::MAX);
    DeliveryView { generated_at: report.generated_at, window_days: report.window_days, repos, red }
}
