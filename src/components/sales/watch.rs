//! The live reads of the Sales screens: while a window holds a lease, Rust reads again every minute (the pages' old
//! interval) and sends `<name>://live` only when the value changed (see `ttl::live`). Each producer runs the same function
//! as the screen's own command; a failed read sends nothing and keeps the last value.

use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Runtime};

use super::{
    actions::{sales_crm_list, sales_funding, sales_jobs_list, sales_mkan, sales_state},
    line_cmd::{sales_chats, sales_line},
};
use crate::ttl::live::{key, live};

const EVERY: Duration = Duration::from_mins(1);
/// 2.5 intervals: one missed renewal is forgiven.
const LEASE: Duration = Duration::from_secs(150);
/// The Mkan feeds the page reads.
const MKAN_VIEWS: [&str; 3] = ["funnel", "viewings", "brokers"];
/// The longest repo or sub a name is made of; a longer one is not watched (the page still loads it once).
const MOST: usize = 80;

/// A read's answer as the page's value: `None` for a failed read (nothing is sent).
fn value<T: Serialize, E>(read: Result<T, E>) -> Option<Value> {
    read.ok().and_then(|v| serde_json::to_value(v).ok())
}

pub(super) fn state<R: Runtime>(app: &AppHandle<R>, on: bool) {
    if !on {
        return live().stop("sales");
    }
    live().watch_app(app, "sales", EVERY, LEASE, || async { value(sales_state().await) });
}

pub(super) fn funding<R: Runtime>(app: &AppHandle<R>, on: bool) {
    if !on {
        return live().stop("sales-funding");
    }
    live().watch_app(app, "sales-funding", EVERY, LEASE, || async { value(sales_funding().await) });
}

pub(super) fn jobs<R: Runtime>(app: &AppHandle<R>, on: bool) {
    if !on {
        return live().stop("sales-jobs");
    }
    live().watch_app(app, "sales-jobs", EVERY, LEASE, || async { value(sales_jobs_list().await) });
}

/// The outreach line (`sales-line`).
pub(super) fn line<R: Runtime>(app: &AppHandle<R>, on: bool) {
    if !on {
        return live().stop("sales-line");
    }
    live().watch_app(app, "sales-line", EVERY, LEASE, || async { value(sales_line().await) });
}

/// The live chats (`sales-chats`).
pub(super) fn chats<R: Runtime>(app: &AppHandle<R>, on: bool) {
    if !on {
        return live().stop("sales-chats");
    }
    live().watch_app(app, "sales-chats", EVERY, LEASE, || async { value(sales_chats().await) });
}

/// One producer per feed (`sales-mkan/<view>`).
pub(super) fn mkan<R: Runtime>(app: &AppHandle<R>, on: bool, view: String) {
    if !MKAN_VIEWS.contains(&view.as_str()) {
        return;
    }
    let name = key("sales-mkan", &[&view]);
    if !on {
        return live().stop(&name);
    }
    live().watch_app(app, &name, EVERY, LEASE, move || {
        let view = view.clone();
        async move { value(sales_mkan(view).await) }
    });
}

/// The live name of one board: repo and sub, so each board has its own producer and event. A search is not watched (the page
/// asks it once per query).
fn crm_name(repo: &str, sub: &str) -> Option<String> {
    let fits = |s: &str| !s.is_empty() && s.chars().count() <= MOST;
    (fits(repo) && fits(sub)).then(|| key("sales-crm", &[repo, sub]))
}

/// One producer per board: the unfiltered list.
pub(super) fn crm<R: Runtime>(app: &AppHandle<R>, on: bool, repo: String, sub: String) {
    let Some(name) = crm_name(&repo, &sub) else { return };
    if !on {
        return live().stop(&name);
    }
    live().watch_app(app, &name, EVERY, LEASE, move || {
        let (repo, sub) = (repo.clone(), sub.clone());
        async move { value(sales_crm_list(repo, sub, None).await) }
    });
}

#[cfg(test)]
mod tests {
    use super::crm_name;

    #[test]
    fn a_board_has_one_name() {
        assert_eq!(crm_name("hogwarts", "schools").as_deref(), Some("sales-crm/hogwarts/schools"));
        assert_ne!(crm_name("hogwarts", "schools"), crm_name("mkan", "schools"));
        assert_eq!(crm_name("", "schools"), None);
        assert_eq!(crm_name("hogwarts", &"x".repeat(81)), None);
    }
}
