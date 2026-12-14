//! The ledger as this Mac holds it: one `produce list --json` and one `video-jobs.mjs gates --json`. The Queue tab, the voice's
//! `now` note and the film mirror all read it here, so none of them fetches on its own. Never `produce readiness` (30 s).

use serde_json::Value;

use super::{
    config::{GATES_SCRIPT, GATES_TIMEOUT, LIST_TIMEOUT},
    list::{FilmSummary, parse_list},
    produce::{json_of, list_args, run_kun_script, run_produce},
    types::ProductionError,
};

/// What the two calls answered. `raw` is the list as kun printed it (an array); `gates` is none on an older kun that has no
/// `video-jobs.mjs`.
#[derive(Debug, Clone)]
pub struct Ledger {
    pub raw: Value,
    pub films: Vec<FilmSummary>,
    pub gates: Option<Value>,
}

/// The ledger of a repo (`""` for every film). The gates are never narrowed here: callers filter.
///
/// # Errors
/// A bad repo name, or the film list failing while there are no gates to show either (no kun checkout, no node, no produce).
pub async fn load(repo: &str) -> Result<Ledger, ProductionError> {
    let args = list_args(repo)?;
    let list = run_produce(args, LIST_TIMEOUT).await.and_then(|out| {
        json_of(&out).filter(Value::is_array).ok_or_else(|| ProductionError::Run("produce printed something that is not a list".to_owned()))
    });
    let gates = run_kun_script(GATES_SCRIPT, vec!["gates".to_owned(), "--json".to_owned()], GATES_TIMEOUT).await.ok().and_then(|out| json_of(&out));
    match list {
        Ok(raw) => Ok(Ledger { films: parse_list(&raw), raw, gates }),
        Err(e) if gates.is_none() => Err(e),
        Err(_) => Ok(Ledger { raw: Value::Array(Vec::new()), films: Vec::new(), gates }),
    }
}
