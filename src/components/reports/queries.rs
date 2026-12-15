//! The reports a person must decide, as rows of the Needs screen. The rule is the board's: a report is held when its stage is held,
//! whether the judge held it, a person left it, or its work file says the fix needs one.

use super::{
    board::{Built, Inputs, build},
    board_data::load,
};
use crate::needs::Need;

const DETAIL_MAX: usize = 240;

fn one_line(s: &str, max: usize) -> String {
    let flat = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if flat.chars().count() <= max { flat } else { format!("{}…", flat.chars().take(max - 1).collect::<String>()) }
}

/// The Needs row of a held report; `None` for one with no issue (a person cannot act on it from here).
#[must_use]
pub fn need_of(b: &Built) -> Option<Need> {
    let r = &b.row;
    let number = r.number?;
    Some(Need {
        id: format!("report:{}#{number}", r.repo),
        kind: "report-hold".into(),
        title: r.title.clone(),
        source: format!("{}#{number}", r.repo),
        at: b.at,
        url: r.url.clone(),
        detail: Some(one_line(&b.words, DETAIL_MAX)).filter(|d| !d.is_empty()),
        page: r.page.clone(),
        role: r.role.clone(),
        score: b.score,
        reason: Some(r.why_en.clone()).filter(|s| !s.is_empty()),
        reason_ar: Some(r.why_ar.clone()).filter(|s| !s.is_empty()),
        ..Need::default()
    })
}

/// The held rows among the inputs.
#[must_use]
pub fn rows(i: &Inputs) -> Vec<Need> {
    build(i).iter().filter(|b| b.row.stage == "held").filter_map(need_of).collect()
}

/// The reports held for this person. Empty (not an error) when nothing is held.
///
/// # Errors
/// When a source failed and there is nothing to show.
pub async fn held() -> Result<Vec<Need>, String> {
    let l = load().await;
    let out = rows(&Inputs { remote: &l.remote, issues: &l.issues, log: &l.log, work: &l.work, since: l.cfg.as_ref().and_then(super::config::Config::since_epoch) });
    if out.is_empty() && !l.errors.is_empty() {
        return Err(l.errors.join("; "));
    }
    Ok(out)
}
