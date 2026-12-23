/// A keyword of the pack is worth this much.
pub const KEYWORD_POINTS: f64 = 3.0;

/// A skill or agent of the pack's items named in the text.
pub const ITEM_POINTS: f64 = 2.0;

/// A repo of the pack named in the text.
pub const REPO_POINTS: f64 = 1.0;

/// A formula trigger phrase of the pack named in the text (once per formula).
pub const FORMULA_POINTS: f64 = 3.0;

/// A prompt addressed to a door sub (`script: ...`): more than any words of the rest of the sentence can add.
pub(super) const ADDRESS_POINTS: f64 = 100.0;

/// A misroute subtracts this much from the department that got it wrong.
pub const MISROUTE_POINTS: f64 = 3.0;

/// The most a single learned word may add.
pub const SINGLE_WORD_MAX: f64 = 3.0;

/// A pick needs at least this score...
pub const PICK_MIN_SCORE: f64 = 2.0;

/// ...and this lead over the second.
pub const PICK_MIN_MARGIN: f64 = 1.0;

/// How much more a sentence must read like the department on the screen for one word not to take it away. Chosen on the train
/// half of kun's bank; on the holdout (23 Dec 2026) 261 of 284 stayed right where 254 did, and 384 of 568 still left when they should.
pub(super) const LEAN_HOME: f64 = 1.0;

/// The text must have at least this many words before it is routed.
pub const PROBE_MIN_WORDS: usize = 3;

/// The lowest score at which a skill is offered or underlined.
pub const SKILL_MIN_SCORE: f64 = 2.0;

/// How the assumption about a hand-picked department starts.
pub const HAND_PICKED: &str = "The department is ";
