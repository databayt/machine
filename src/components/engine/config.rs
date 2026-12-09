use std::time::Duration;

pub(super) const GIT_TIMEOUT: Duration = Duration::from_secs(30);

pub(super) const PULL_TIMEOUT: Duration = Duration::from_mins(2);

pub(super) const HEALTH_TIMEOUT: Duration = Duration::from_mins(3);

pub(super) const MAX_OUTPUT: usize = 64 * 1024;

/// Where the setup step `mirror-agents.mjs` writes copies of `.claude/skills` (relative to the kun clone).
pub(super) const MIRROR: &str = ".agents/skills";

pub(super) const MIRROR_SOURCE: &str = ".claude/skills";
