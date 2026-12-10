//! Recall: `FTS5` candidates, then a score that forgets slowly.
//!
//! `score = relevance × exp(-age_days / 60) × importance × (1 + ln(1 + uses))`. Relevance is the bm25 match scaled to
//! 0..1 against the best candidate of this query, so one weak match among strangers is not rewarded for being the
//! only one. A pinned fact is always a candidate (relevance at least [`PIN_FLOOR`]). A closed fact (`valid_to`) never
//! comes back. The facts returned have their `uses` and `last_used` bumped: being recalled is the signal that keeps
//! a fact alive.

use std::collections::HashMap;

use super::{
    MemoryError,
    normalize::terms,
    store::Store,
    types::{MemoryRow, Recalled},
};

/// The decay constant, in days.
pub const TAU_DAYS: f64 = 60.0;
/// The relevance a pinned fact gets when the query does not match it.
pub const PIN_FLOOR: f64 = 0.3;

/// `"a" OR "b"` over the query's terms; `None` when it has none. Terms hold letters and digits only, and a quote is
/// doubled anyway, so nothing a person types can reach the MATCH syntax.
#[must_use]
pub fn match_expr(query: &str) -> Option<String> {
    let t: Vec<String> = terms(query).iter().map(|w| format!("\"{}\"", w.replace('"', "\"\""))).collect();
    (!t.is_empty()).then(|| t.join(" OR "))
}

/// Whether a row is in `scopes` (all when empty) and belongs to `dept` (a row without a department belongs to all).
#[must_use]
pub fn eligible(row: &MemoryRow, scopes: &[String], dept: Option<&str>) -> bool {
    row.valid_to.is_none()
        && (scopes.is_empty() || scopes.contains(&row.scope))
        && match (row.dept.as_deref(), dept) {
            (Some(r), Some(d)) => r == d,
            _ => true,
        }
}

/// The score of one row at `now`.
#[must_use]
#[allow(clippy::cast_precision_loss, reason = "seconds and counts far below 2^52")]
pub fn score(row: &MemoryRow, relevance: f64, now: i64) -> f64 {
    let touched = row.last_used.unwrap_or(0).max(row.valid_from);
    let age_days = (now - touched).max(0) as f64 / 86_400.0;
    relevance * (-age_days / TAU_DAYS).exp() * f64::from(row.importance) * (1.0 + f64::from(row.uses).ln_1p())
}

/// The `k` best facts for `query`, best first, with their use counted.
///
/// # Errors
/// On a database error.
pub fn recall(store: &Store, query: &str, scopes: &[String], dept: Option<&str>, k: usize, now: i64) -> Result<Vec<Recalled>, MemoryError> {
    let k = k.clamp(1, 50);
    let mut relevance: HashMap<i64, f64> = HashMap::new();
    if let Some(expr) = match_expr(query) {
        for (id, bm25) in store.search(&expr, (k * 10).max(50))? {
            relevance.insert(id, -bm25);
        }
    }
    let best = relevance.values().copied().fold(0.0, f64::max);
    let mut found: Vec<Recalled> = Vec::new();
    for pinned in store.list(None, false)?.into_iter().filter(|r| r.pinned) {
        relevance.entry(pinned.id).or_insert(0.0);
    }
    for (id, raw) in relevance {
        let Some(row) = store.row(id)?.filter(|r| eligible(r, scopes, dept)) else { continue };
        let rel = if best > 0.0 { raw / best } else { 0.0 };
        let rel = if row.pinned { rel.max(PIN_FLOOR) } else { rel };
        if rel > 0.0 {
            found.push(Recalled { score: score(&row, rel, now), row });
        }
    }
    found.sort_by(|a, b| b.score.total_cmp(&a.score).then(a.row.id.cmp(&b.row.id)));
    found.truncate(k);
    store.bump(&found.iter().map(|f| f.row.id).collect::<Vec<_>>(), now)?;
    Ok(found)
}

#[cfg(test)]
#[path = "recall_test.rs"]
mod tests;
