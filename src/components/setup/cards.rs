use super::{
    catalog::{Scope, ordered},
    model::{CardHealth, CardKind, CardLevel, CardMissing, Catalog, ReadinessState, Step, StepStatus},
    verdict::blocks_card,
};

/// What one step says to its card.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Say {
    Pass,
    Unknown,
    Orange,
    Red,
}

fn say(step_id: &str, state: Option<&ReadinessState>) -> Say {
    let status = state
        .and_then(|s| s.steps.iter().find(|x| x.id == step_id))
        .map_or(StepStatus::Pending, |x| x.status);
    match status {
        StepStatus::Pass | StepStatus::Skip | StepStatus::Fixed | StepStatus::Updated | StepStatus::UpdateAvailable => Say::Pass,
        StepStatus::Pending | StepStatus::Unknown | StepStatus::Fixing | StepStatus::Removing => Say::Unknown,
        StepStatus::Fail | StepStatus::Blocked | StepStatus::Human | StepStatus::Removed => {
            if blocks_card(step_id) { Say::Red } else { Say::Orange }
        }
    }
}

/// The ids of a seat's steps (`seat.<id>.*`) that apply to this person, in catalog order.
pub(super) fn seat_step_ids(catalog: &Catalog, scope: &Scope, seat: &str) -> Vec<String> {
    let prefix = format!("seat.{seat}.");
    ordered(catalog, scope).into_iter().filter(|s| s.id.starts_with(&prefix)).map(|s| s.id).collect()
}

/// The health of one card from the steps it owns.
fn card_of(id: &str, kind: CardKind, steps: &[Step], state: Option<&ReadinessState>) -> CardHealth {
    let mut worst = Say::Pass;
    let mut missing = Vec::new();
    for step in steps {
        let said = say(&step.id, state);
        if said == Say::Pass {
            continue;
        }
        worst = match (worst, said) {
            (Say::Red, _) | (_, Say::Red) => Say::Red,
            (Say::Orange, _) | (_, Say::Orange) => Say::Orange,
            _ => Say::Unknown,
        };
        missing.push(CardMissing { id: step.id.clone(), title: step.title.clone(), stage: step.stage.clone() });
    }
    // A card with no steps has nothing to say: unknown, not green.
    let level = match worst {
        _ if steps.is_empty() => CardLevel::Unknown,
        Say::Pass => CardLevel::Green,
        Say::Unknown => CardLevel::Unknown,
        Say::Orange => CardLevel::Orange,
        Say::Red => CardLevel::Red,
    };
    CardHealth { id: id.to_owned(), kind, level, missing }
}

/// The health of every launcher lane and web seat from the latest state alone: no probe runs. A lane's
/// steps are its `ready` list, a seat's are every step named `seat.<id>.*`; both keep only the steps
/// that apply to this computer and person. A step not run yet counts as unknown, `skip` as a pass; the
/// worst card level wins (red, orange, unknown, green). Lanes first, then seats, each in the order given.
pub(super) fn card_view(
    catalog: &Catalog,
    state: Option<&ReadinessState>,
    scope: &Scope,
    lanes_ready: &[(String, Vec<String>)],
    seat_ids: &[String],
) -> Vec<CardHealth> {
    let applicable = ordered(catalog, scope);
    let lanes = lanes_ready.iter().map(|(lane, ready)| {
        let steps: Vec<Step> = applicable.iter().filter(|s| ready.contains(&s.id)).cloned().collect();
        card_of(lane, CardKind::Lane, &steps, state)
    });
    let seats = seat_ids.iter().map(|seat| {
        let prefix = format!("seat.{seat}.");
        let steps: Vec<Step> = applicable.iter().filter(|s| s.id.starts_with(&prefix)).cloned().collect();
        card_of(seat, CardKind::Seat, &steps, state)
    });
    lanes.chain(seats).collect()
}

pub(super) fn version_text(v: &serde_json::Value) -> String {
    match v {
        serde_json::Value::String(s) => s.clone(),
        serde_json::Value::Number(n) => n.to_string(),
        _ => String::new(),
    }
}
