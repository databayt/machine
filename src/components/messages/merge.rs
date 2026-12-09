//! One list over several mailboxes: page N of each folder merged newest first, and its conversations. The page reads each
//! folder with `list` and hands the answers here, so what it draws is already in order and grouped. Moved from the page
//! (`pure.ts`); `threads.fixture.json` holds what its version answered.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::{
    model::MailPage,
    threads::{MailRow, Thread, threads_across},
};

/// One page of one folder of one mailbox, as `list` answered it.
#[derive(Debug, Clone, Deserialize)]
pub(super) struct Part {
    pub address: String,
    pub folder: String,
    pub page: MailPage,
}

/// The merged rows (newest first), their total, whether any folder has an older page, and the conversations they form.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "messages/types.ts")]
pub(super) struct Merged {
    pub items: Vec<MailRow>,
    pub total: u32,
    pub has_more: bool,
    pub threads: Vec<Thread>,
}

/// Page N of each mailbox's folder, merged newest first (a tie in time and uid goes to the address); `has_more` when any of
/// them has an older page.
#[must_use]
pub(super) fn merge_pages(parts: Vec<Part>) -> Merged {
    let total = parts.iter().fold(0_u32, |n, p| n.saturating_add(p.page.total));
    let has_more = parts.iter().any(|p| p.page.has_more);
    let mut items: Vec<MailRow> = parts
        .into_iter()
        .flat_map(|p| {
            let (address, folder) = (p.address, p.folder);
            p.page.items.into_iter().map(move |summary| MailRow { summary, address: address.clone(), folder: folder.clone() })
        })
        .collect();
    items.sort_by(|a, b| super::threads::newest_first(&a.summary, &b.summary).then_with(|| a.address.cmp(&b.address)));
    let threads = threads_across(&items);
    Merged { items, total, has_more, threads }
}

#[cfg(test)]
#[path = "merge_test.rs"]
mod tests;
