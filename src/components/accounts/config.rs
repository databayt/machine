use std::time::Duration;

/// kun's account script, relative to its checkout.
pub(super) const SCRIPT: &str = ".claude/skills/account/scripts/account.mjs";
/// The public recipe catalog, relative to the checkout: one `<id>.json` per service.
pub(super) const RECIPES: &str = ".claude/accounts/services";
/// `status` probes every recipe's CLI (about nine seconds on a full ledger); without probes it is instant.
pub(super) const STATUS_TIMEOUT: Duration = Duration::from_secs(90);
/// `plan` only reads files.
pub(super) const PLAN_TIMEOUT: Duration = Duration::from_secs(30);
/// The longest an agent run may take, in seconds.
pub(super) const AGENT_TIMEOUT_SECS: u32 = 1800;

/// The longest text of an entity field, in characters.
pub(super) const FIELD_MAX: usize = 80;
/// The longest plan text handed to the page, in characters.
pub(super) const TEXT_MAX: usize = 600;

/// What the agent may and may not do, after the sentence that names the account.
pub(super) const GUARDRAILS: &str =
    "Never print a key, password or code; store a key with the keychain skill and record only its pointer.";

/// The states the page draws; anything else reads as `unknown`.
pub(super) const STATES: [&str; 4] = ["ok", "missing", "expiring", "unrecorded"];
