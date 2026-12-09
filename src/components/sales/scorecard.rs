//! How many programs of the wave sit in each counted status. Moved from the page (`pure.ts`'s `scorecard`);
//! `scorecard.fixture.json` holds what the page answered for each case.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::funding::{FundingProgram, FundingState};

/// The wave's programs by status.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(default)]
pub struct Scorecard {
    pub submitted: u32,
    pub interview: u32,
    pub accepted: u32,
    pub claimed: u32,
}

/// The programs of the wave only, counted by status.
#[must_use]
pub fn scorecard(programs: &[FundingProgram]) -> Scorecard {
    let mut out = Scorecard::default();
    for p in programs.iter().filter(|p| p.in_wave) {
        match p.status.as_str() {
            "SUBMITTED" => out.submitted += 1,
            "INTERVIEW" => out.interview += 1,
            "ACCEPTED" => out.accepted += 1,
            "CLAIMED" => out.claimed += 1,
            _ => {}
        }
    }
    out
}

/// The board with its scorecard filled in (whoever built it, Twenty or kun).
#[must_use]
pub fn scored(mut state: FundingState) -> FundingState {
    state.scorecard = scorecard(&state.programs);
    state
}

#[cfg(test)]
#[path = "scorecard_test.rs"]
mod tests;
