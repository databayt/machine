//! The live window of events: while a window holds a lease, the mailboxes' calendars are read every five minutes (the page's
//! old interval) and `<name>://live` carries the lists when they changed (see `ttl::live`).

use std::time::Duration;

use tauri::{AppHandle, Runtime};

use super::{service, wire::RealWire};
use crate::{
    profile::OsStore,
    ttl::live::{key, live},
};

const EVERY: Duration = Duration::from_mins(5);
/// 2.5 intervals: one missed renewal is forgiven.
const LEASE: Duration = Duration::from_secs(750);
/// The most mailboxes one window reads.
const MOST: usize = 4;

/// The live name of one window: the screen (`scope`, so two screens never end each other's lease), the mailboxes, the
/// window's two instants. `None` when a part is not plausible (the read itself still validates the instants).
fn name(scope: &str, addresses: &[String], from: &str, to: &str) -> Option<String> {
    let scope_ok = !scope.is_empty() && scope.len() <= 16 && scope.chars().all(|c| c.is_ascii_alphanumeric());
    let boxes_ok = !addresses.is_empty() && addresses.len() <= MOST && addresses.iter().all(|a| !a.is_empty() && a.len() <= 254);
    (scope_ok && boxes_ok && from.len() <= 40 && to.len() <= 40).then(|| key("calendar", &[scope, &addresses.join(","), from, to]))
}

/// Grants or renews the lease (`on`), or ends it. The value is one entry per address, in order: that mailbox's events in
/// `[from, to)`, or null when its read failed (not connected, unreachable).
pub(super) fn set<R: Runtime>(app: &AppHandle<R>, on: bool, scope: &str, addresses: Vec<String>, from: String, to: String) {
    let Some(name) = name(scope, &addresses, &from, &to) else { return };
    if !on {
        live().stop(&name);
        return;
    }
    live().watch_app(app, &name, EVERY, LEASE, move || {
        let (addresses, from, to) = (addresses.clone(), from.clone(), to.clone());
        async move {
            let mut lists = Vec::with_capacity(addresses.len());
            for address in &addresses {
                lists.push(service::events(&OsStore, &RealWire, address, &from, &to).await.ok());
            }
            serde_json::to_value(lists).ok()
        }
    });
}

#[cfg(test)]
mod tests {
    use super::name;

    #[test]
    fn a_window_has_one_name_and_a_bad_one_none() {
        let boxes = vec!["hi@databayt.org".to_owned()];
        let a = name("agenda", &boxes, "2026-12-09T00:00:00Z", "2026-12-10T00:00:00Z").unwrap_or_default();
        let b = name("today", &boxes, "2026-12-09T00:00:00Z", "2026-12-10T00:00:00Z").unwrap_or_default();
        assert!(a.starts_with("calendar/agenda/") && a.chars().all(|c| c.is_ascii_alphanumeric() || "-_/".contains(c)));
        assert_ne!(a, b);
        assert_eq!(name("agenda", &[], "a", "b"), None);
        assert_eq!(name("a b", &boxes, "a", "b"), None);
    }
}
