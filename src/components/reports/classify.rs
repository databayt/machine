//! The two readers of a report: the 2B on this computer first, Haiku on kun's server unless the 2B is sure the report can only
//! be held (`feature`, `unclear`, `destructive`). Each answer is `None` when that reader could not help; the judge then holds.
//! What is sent is redacted first and is only the words, the page's path and the role.

use super::{config::LOCAL_SURE, types::Label};
use crate::{
    front::{self, Reply, Request},
    gate::redact::redact,
    ondevice,
};

/// Whether the 2B's answer settles it without Haiku: a sure `feature`, `unclear` or `destructive` can only be a hold.
fn settles(local: Option<&Label>) -> bool {
    local.is_some_and(|l| l.answer.confidence >= LOCAL_SURE && matches!(l.answer.class.as_str(), "feature" | "unclear" | "destructive"))
}

async fn local(text: &str) -> Option<Label> {
    match ondevice::local_report(text).await {
        Reply::Report { report, .. } => Some(report.into()),
        _ => None,
    }
}

/// Haiku, when the person's setting allows it and kun's server answers.
async fn haiku(text: &str) -> Option<Label> {
    let (api, mode) = front::live()?;
    let req = Request { op: "report".into(), text: text.to_owned(), dept: None, repo: None };
    match front::call_with(&api, mode, &req, front::LIMIT).await {
        Reply::Report { report, .. } => Some(report.into()),
        _ => None,
    }
}

/// `(2B, Haiku)` for the model text.
pub async fn classify(text: &str) -> (Option<Label>, Option<Label>) {
    let (text, _) = redact(text);
    let two_b = local(&text).await;
    let big = if settles(two_b.as_ref()) { None } else { haiku(&text).await };
    (two_b, big)
}
