//! The prompt ledger: `~/.kun/machine/prompts.jsonl`, append-only.
//!
//! Three kinds of line share the file and are folded by `id` when it is read:
//! - `line` — one prompt, written once by `record`;
//! - `finish` — how the run ended (`ok` | `fail` | `fallback`) and how long it took;
//! - `synced` — the hub has seen revision `rev` of that prompt (`accepted`), or refused it for good
//!   (`rejected`).
//!
//! A `finish` that arrives after a `synced` marker makes the prompt unsynced again (the hub upserts by
//! hash), except for a rejected prompt, which is never retried. The local file keeps the original text:
//! redaction happens only on the copy that is uploaded.

pub use super::entries::{
    Entry, Folded, Line, MAX_ASSUMPTION, MAX_ASSUMPTIONS, MAX_RAW, MAX_STAGE_MS, MAX_TRACE,
    MAX_WORD, Stages, bounded_trace, edit_entry, reject_entry, valid_outcome,
};
pub use super::store::{append, complete, fold, hash_of, load, path_in, read_entries};


