//! A read-only look at the readiness state for the chat: the cards, the failing steps with their one-line detail, and the
//! ids the catalog knows. It reads the files the setup screen already reads (no probe runs, no command is spawned).

use super::{
    cards,
    catalog::{Scope, ordered},
    model::{CardHealth, Catalog, ReadinessState, StepStatus},
    state::load_all,
};

/// What the chat may say about this computer's setup.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Snapshot {
    /// Every launcher lane and web seat, with its level and the steps it waits on.
    pub cards: Vec<CardHealth>,
    /// `(step id, detail)` of the steps that fail, are blocked or wait for a person, in catalog order. The detail is the
    /// runner's own text: untrusted.
    pub failing: Vec<(String, String)>,
    /// The ids of the steps that apply to this person on this computer: the only ids a fix marker may name.
    pub step_ids: Vec<String>,
}

/// The health of every card from the latest state alone (no probe runs).
pub(super) fn cards_now(catalog: &Catalog, state: Option<&ReadinessState>, scope: &Scope) -> Vec<CardHealth> {
    let seats: Vec<String> = crate::brainstorm::seat_infos().into_iter().filter(|s| s.adapter).map(|s| s.id).collect();
    cards::card_view(catalog, state, scope, &crate::agents::lanes_ready(), &seats)
}

/// [`snapshot`] over what was loaded. Pure.
pub(super) fn snapshot_of(catalog: &Catalog, state: Option<&ReadinessState>, scope: &Scope, cards: Vec<CardHealth>) -> Snapshot {
    let step_ids: Vec<String> = ordered(catalog, scope).into_iter().map(|s| s.id).collect();
    let failing = state
        .map(|s| {
            step_ids
                .iter()
                .filter_map(|id| s.steps.iter().find(|x| &x.id == id))
                .filter(|x| matches!(x.status, StepStatus::Fail | StepStatus::Blocked | StepStatus::Human))
                .map(|x| (x.id.clone(), x.detail.clone()))
                .collect()
        })
        .unwrap_or_default();
    Snapshot { cards, failing, step_ids }
}

/// The snapshot of this computer. Blocking: reads files. No catalog on disk gives an empty one.
#[must_use]
pub fn snapshot() -> Snapshot {
    let (catalog, state) = load_all();
    let Some(catalog) = catalog else { return Snapshot::default() };
    let scope = Scope::current();
    let cards = cards_now(&catalog, state.as_ref(), &scope);
    snapshot_of(&catalog, state.as_ref(), &scope, cards)
}
