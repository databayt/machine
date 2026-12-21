//! intent — the page's message reader, in Rust: department scoring, formula and sub-department matching,
//! route, skills, the structured task (`gate/pure.ts`, `gate/task.ts`, `chat/keywords.ts`).
//!
//! A port, not a redesign: the same inputs give the same JSON, which `parity.fixture.json` checks case by case.
//! The packs, vocabulary, categories and catalog are folded once into an [`Engine`]; a read only folds the text.

pub use super::points::{
    FORMULA_POINTS, HAND_PICKED, ITEM_POINTS, KEYWORD_POINTS, MISROUTE_POINTS, PICK_MIN_MARGIN,
    PICK_MIN_SCORE, PROBE_MIN_WORDS, REPO_POINTS, SINGLE_WORD_MAX, SKILL_MIN_SCORE,
};
pub use super::inputs::{Pack, PackFormula, PackSub, Route, SkillItem, Terms};
pub use super::folded::{FPack, FVocab, Taught};
pub use super::shapes::{Gate, GateInput, Scores, SkillMatch};
pub use super::categories::{
    ATTACHMENT_SATISFIES, Categories, Category, Missing, Require, classify, missing_info,
    sane_categories,
};
pub use super::task::{
    TaskCategory, TaskDepartment, TaskFormula, TaskInput, TaskRepo, TaskSource, TaskSpec,
};
pub use super::engine::Engine;
pub use super::route::{asks_to_act, asks_to_plan, merge_spans};

#[cfg(test)]
#[path = "read_test.rs"]
mod unit;
