use std::time::Duration;

/// The stages of a case, in the order they run.
pub const STAGES: [&str; 9] = ["ingest", "triage", "diagnose", "draft", "fix", "review", "send", "kb", "done"];

/// The lanes a stage can run on (and be pinned to).
pub const LANES: [&str; 8] = ["script", "server", "open", "hermes", "free", "haiku", "claude", "human"];

/// The support jobs ("support:<job>" in the run ledger).
pub const JOBS: [&str; 6] = ["ingest", "sla", "promote", "digest", "ledger", "bench"];

/// Who may close a case (`loop.mjs close <id> <by>`).
pub const CLOSERS: [&str; 3] = ["ali", "ali+agent", "abdout"];

/// Abdout's quality marks (`loop.mjs mark <id> <mark>`).
pub const MARKS: [&str; 2] = ["up", "down"];

pub(super) const LOOP: &str = "loop.mjs";

pub(super) const KB: &str = "kb.mjs";

pub(super) const STATUS_TIMEOUT: Duration = Duration::from_secs(20);

pub(super) const ACT_TIMEOUT: Duration = Duration::from_mins(1);

pub(super) const RUN_TIMEOUT: Duration = Duration::from_mins(10);

/// The biggest draft the app reads, in bytes.
pub(super) const MAX_DRAFT_BYTES: u64 = 64 * 1024;

/// The longest closing note, in characters.
pub(super) const MAX_NOTE: usize = 500;

/// The biggest guide index the app reads, in bytes.
pub(super) const MAX_INDEX_BYTES: u64 = 8 * 1024 * 1024;

/// The biggest reading or formula the app shows, in bytes.
pub(super) const MAX_READING_BYTES: u64 = 256 * 1024;
