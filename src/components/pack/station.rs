//! The station: the departure board, the switch and the conductor of kun's `station.mjs`.
//!
//! Three commands run `node <kun>/.claude/scripts/station.mjs …` with no shell and return typed
//! answers: `board` (at most three home options), `fill` (one formula turned into a prompt) and
//! `match_text` (typed text to a formula id). The script is pure and fast (about 0.1 s); every
//! failure here degrades to an empty answer, never a crash and never a blocked home. The log
//! (`station-log.jsonl`) is what the script reads back to score the board.

pub use super::config::{
    BOARD_TIMEOUT, FILL_TIMEOUT, MATCH_TIMEOUT, MAX_OPTIONS, QUICK_OUTPUT_CAP, QUICK_TIMEOUT,
    SCRIPT, STAGE_KEYS,
};
pub use super::station_types::{
    Board, BoardOption, BoardSprint, FillUpload, Filled, Match, Question, QuestionOption,
    Questions, SprintTask, StationFocus, Words,
};
pub use super::station_args::{
    board_args, clean_text, fill_args, match_args, questions_args, valid_formula_id,
    valid_issue_ref,
};
pub use super::station_film::{
    plan, plan_args, settings, settings_args, stage, stage_args, valid_film_id,
};
pub use super::station_parse::{
    parse_board, parse_board_all, parse_fill, parse_match, parse_questions,
};
pub use super::station_run::{board, fill, match_text, questions, with_all};
pub use super::station_log::{
    LogEvent, RunClock, Slots, iso_utc, iso_utc_ms, log_event, log_event_at, log_line, log_line_at, log_path, log_run, now_ms,
    run_line,
};
pub use super::station_quick::{
    QuickRun, cap_output, quick_argv_checked, quick_exec_argv, run_quick,
};
pub use super::station_compose::{compose, compose_args};

#[cfg(test)]
#[path = "station_test.rs"]
mod tests;
