//! The live reads of the tasks screens: while a window holds a lease, Rust recomputes on the page's old interval and sends
//! `<name>://live` only when the value changed (see `ttl::live`).

use std::time::Duration;

use tauri::{AppHandle, Runtime};

use super::{ghissues, gh_args::valid_repo, outbox};
use crate::ttl::live::{key, live};

/// How often the Issues tab asked `gh` (it is a GitHub call), and the lease: 2.5 intervals.
const ISSUES_EVERY: Duration = Duration::from_mins(2);
const ISSUES_LEASE: Duration = Duration::from_mins(5);
/// How often the receipts outbox was read, and the lease.
const RECEIPTS_EVERY: Duration = Duration::from_secs(30);
const RECEIPTS_LEASE: Duration = Duration::from_secs(75);

/// The live name of one lane's issues, `None` for a repo that is not a name or a department too long to be one (the
/// department may be empty: that is every department). The read itself takes both as it always did.
/// A sub-department adds a third part; none keeps the two-part name.
fn issues_name(department: &str, repo: &str, sub: &str) -> Option<String> {
    let ok = department.chars().count() <= 64 && sub.chars().count() <= 64 && (repo.is_empty() || valid_repo(repo));
    ok.then(|| {
        let mut parts = vec![department, repo];
        if !sub.is_empty() {
            parts.push(sub);
        }
        key("tasks-issues", &parts)
    })
}

/// Grants or renews the lease on one lane's issues (`on`), or ends it. One producer per lane.
pub(super) fn issues<R: Runtime>(app: &AppHandle<R>, on: bool, department: String, repo: String, sub: String) {
    let Some(name) = issues_name(&department, &repo, &sub) else { return };
    if !on {
        live().stop(&name);
        return;
    }
    live().watch_app(app, &name, ISSUES_EVERY, ISSUES_LEASE, move || {
        let (department, sub, repos) = (department.clone(), sub.clone(), (!repo.is_empty()).then(|| vec![repo.clone()]));
        async move { serde_json::to_value(ghissues::issues(&department, &sub, repos).await).ok() }
    });
}

/// Grants or renews the lease on the receipts outbox (`on`), or ends it.
pub(super) fn receipts<R: Runtime>(app: &AppHandle<R>, on: bool) {
    if !on {
        live().stop("receipts");
        return;
    }
    live().watch_app(app, "receipts", RECEIPTS_EVERY, RECEIPTS_LEASE, || async {
        let views = tokio::task::spawn_blocking(|| outbox::dir().map(|d| outbox::views(&d)).unwrap_or_default()).await.ok()?;
        serde_json::to_value(views).ok()
    });
}

#[cfg(test)]
mod tests {
    use super::issues_name;

    #[test]
    fn a_lane_has_one_name_and_a_bad_one_none() {
        assert_eq!(issues_name("tech", "kun", "").as_deref(), Some("tasks-issues/tech/kun"));
        assert_eq!(issues_name("tech", "", "").as_deref(), Some("tasks-issues/tech/"));
        assert_eq!(issues_name("tech", "a.b", "").as_deref(), Some("tasks-issues/tech/a_2e_b"));
        assert_eq!(issues_name("", "kun", "").as_deref(), Some("tasks-issues//kun"));
        assert_eq!(issues_name("sales", "kun", "leads").as_deref(), Some("tasks-issues/sales/kun/leads"));
        assert_eq!(issues_name("tech", "a b", ""), None);
    }
}
