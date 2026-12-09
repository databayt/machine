//! Side-by-side columns for the events of one day: overlapping events share the width, an event that ends before the next
//! begins starts a new cluster. Moved from the page (`pure.ts`); `columns.fixture.json` holds what its version answered.

use std::cmp::Ordering;

/// What to place: an id and the minutes of the day it covers.
#[derive(Debug, Clone)]
pub(super) struct Item {
    pub id: String,
    pub start_min: u32,
    pub end_min: u32,
}

/// Where an item goes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Placed {
    pub id: String,
    /// The column it takes, from 0.
    pub col: u32,
    /// How many columns its cluster of overlapping events has.
    pub cols: u32,
}

/// The order of two texts as a person reads them: letters without regard to case, a lower-case one first when only the case
/// differs. The page used the browser's `localeCompare`; for the ids and titles seen here the two agree.
#[must_use]
pub(super) fn collate(a: &str, b: &str) -> Ordering {
    a.to_lowercase().cmp(&b.to_lowercase()).then_with(|| b.cmp(a))
}

/// Places the items. An item counts as at least `min_len` minutes long, since that is how tall it is drawn.
#[must_use]
pub(super) fn layout_day(items: &[Item], min_len: u32) -> Vec<Placed> {
    let mut sorted: Vec<(&Item, u32)> = items.iter().map(|i| (i, i.end_min.max(i.start_min + min_len))).collect();
    sorted.sort_by(|(a, ae), (b, be)| a.start_min.cmp(&b.start_min).then_with(|| be.cmp(ae)).then_with(|| collate(&a.id, &b.id)));
    let mut out: Vec<Placed> = Vec::with_capacity(sorted.len());
    let mut cluster: Vec<Placed> = Vec::new();
    let mut columns: Vec<u32> = Vec::new();
    let mut cluster_end: i64 = -1;
    let flush = |cluster: &mut Vec<Placed>, columns: &mut Vec<u32>, out: &mut Vec<Placed>| {
        let n = u32::try_from(columns.len()).unwrap_or(u32::MAX);
        for p in cluster.iter_mut() {
            p.cols = n;
        }
        out.append(cluster);
        columns.clear();
    };
    for (it, end) in sorted {
        if !cluster.is_empty() && i64::from(it.start_min) >= cluster_end {
            flush(&mut cluster, &mut columns, &mut out);
        }
        let col = columns.iter().position(|&e| e <= it.start_min).unwrap_or(columns.len());
        if col == columns.len() {
            columns.push(end);
        } else {
            columns[col] = end;
        }
        cluster_end = cluster_end.max(i64::from(end));
        cluster.push(Placed { id: it.id.clone(), col: u32::try_from(col).unwrap_or(0), cols: 1 });
    }
    flush(&mut cluster, &mut columns, &mut out);
    out
}
