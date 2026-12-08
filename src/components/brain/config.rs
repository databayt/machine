use std::time::Duration;

use super::types::Brain;

pub const FCC_PORT: u16 = 8082;
pub const OMNIROUTE_PORT: u16 = 20128;
/// Free Claude Code takes any non-empty token while its own proxy auth is off.
pub(super) const FCC_PLACEHOLDER_TOKEN: &str = "freecc";
pub(super) const NVIDIA_MODEL: &str = "nvidia_nim/nvidia/nemotron-3-ultra-550b-a55b";
pub(super) const OPENROUTER_MODEL: &str = "open_router/openrouter/free";
/// `OmniRoute`'s own `auto` also routes to the keyless reverse-engineered providers it pre-registers.
/// `code` is kun's ranked chain over only the providers the person connected.
pub(super) const OMNIROUTE_MODEL: &str = "code";
/// The small / background class: Claude Code's haiku and subagent models.
pub(super) const OMNIROUTE_FAST_MODEL: &str = "fast";
/// How long a freshly started proxy gets to answer.
pub(super) const START_WAIT: Duration = Duration::from_secs(20);

/// The order free routes are tried when Claude is unavailable: `OmniRoute` stacks every free tier,
/// then NVIDIA, then `OpenRouter`.
pub const FALLBACK_ORDER: [Brain; 3] = [Brain::OmniRoute, Brain::Nvidia, Brain::OpenRouter];
