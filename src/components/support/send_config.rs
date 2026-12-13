use std::time::Duration;

/// A preview runs `send.mjs --check` (up to its own 120 s limit).
pub(super) const PREVIEW_TIMEOUT: Duration = Duration::from_secs(150);

/// Approve, take back and clear only touch two small files.
pub(super) const QUICK_TIMEOUT: Duration = Duration::from_mins(1);

/// `outgoing` spawns `send --go` (180 s): never cut a press short.
pub(super) const OUTGOING_TIMEOUT: Duration = Duration::from_mins(4);

/// The dry run reads the school database.
pub(super) const DRY_TIMEOUT: Duration = Duration::from_mins(2);

/// Apply: the write, and for `first-login` a 120 s child.
pub(super) const APPLY_TIMEOUT: Duration = Duration::from_mins(4);

/// The biggest proposal or mask the app reads, in bytes.
pub(super) const MAX_FILE_BYTES: u64 = 256 * 1024;

/// The biggest draft text a preview carries to the screen, in characters.
pub(super) const MAX_PREVIEW_CHARS: usize = 4000;

/// The longest name or chat title shown, in characters.
pub(super) const MAX_NAME_CHARS: usize = 80;

/// The words an error to the screen can be. The web view maps each to a sentence; anything else reads as `failed`.
pub const WORDS: [&str; 10] =
    ["bad-input", "not-here", "not-ready", "busy", "changed", "unknown-send", "refused", "timeout", "failed", "no-proposal"];

/// Why `send.mjs --check` may refuse (its `REASONS`), plus `other` for a word this app does not know.
pub const CHECK_REASONS: [&str; 31] = [
    "no-school", "no-text-file", "no-reply-chat", "read-only-chat", "empty-text", "too-long", "unfilled-tag", "pin-like", "db-error",
    "no-chat-title", "duplicate-title", "lock-held", "locked", "user-active", "not-running", "cannot-read-title", "cannot-read-composer",
    "wrong-chat-open", "cannot-open-chat", "composer-not-empty", "title-changed", "fill-failed", "composer-mismatch", "submit-failed",
    "row-not-confirmed", "wrong-chat", "no-access", "no-result", "attach-missing", "attach-not-allowed", "other",
];

/// Why a send ended unknown or is in flight (`sendUnknown.reason`): the check reasons plus `in-flight`.
pub(super) const IN_FLIGHT: &str = "in-flight";

/// The fix verbs, as `fix.mjs` names them.
pub const FIX_VERBS: [&str; 4] = ["place-student", "move-classes", "set-role", "first-login"];

/// What `fix.mjs` may refuse with (its `REFUSALS`); `other` for a word this app does not know.
pub const FIX_REFUSALS: [&str; 34] = [
    "bad-args", "unknown-school", "unknown-verb", "no-mask", "unknown-tag", "wrong-kind", "not-found", "ambiguous", "window-closed", "live-class",
    "need-expect", "hash-mismatch", "rolled-back", "backup-failed", "db-error", "no-grade", "already-placed", "grade-has-no-section",
    "needs-section", "section-not-in-grade", "same-teacher", "target-inactive", "section-not-found", "nothing-to-move", "splits-combined-class",
    "clash", "role-not-supported", "already-that-role", "suspended", "no-login", "already-has-login", "inactive", "issue-login-failed", "other",
];
