use std::time::Duration;

use crate::driver::DriverKind;

/// The bus version `alive` announces.
pub const BUS_VERSION: u8 = 1;

/// How often the folder is looked at.
pub(super) const POLL_EVERY: Duration = Duration::from_secs(1);
/// How often `alive` is rewritten.
pub(super) const BEAT_EVERY: Duration = Duration::from_secs(10);
/// A `work/` file older than this at start-up was cut off.
pub const STALE_AFTER: Duration = Duration::from_mins(5);
/// The longest a request file may be (the prompt limit plus the envelope).
pub(super) const MAX_REQUEST_BYTES: u64 = crate::brainstorm::MAX_PROMPT_BYTES as u64 + 4 * 1024;

/// How often `targets.json` is refreshed.
pub(super) const TARGETS_EVERY: Duration = Duration::from_mins(1);

/// Why a message that cites private data gets no picture.
pub(super) const PRIVATE_IMAGE: &str = "refused: this message cites private data (a CRM record), so it never goes to a picture seat";

/// The environment name of a run's token.
pub const BUS_ENV: &str = "KUN_BUS_RUN";
/// Agent runs at once, in the whole app.
pub const MAX_AGENT_RUNS: usize = 2;
/// How long one agent run may take.
pub const AGENT_SECS: u32 = 15 * 60;
/// How long one picture may take.
pub const IMAGE_LIMIT: Duration = Duration::from_mins(10);
/// The longest answer text a reply carries.
pub const REPLY_MAX: usize = 64 * 1024;
/// The longest text of a `bus://result` event.
pub const EVENT_TEXT_MAX: usize = 16 * 1024;
/// The largest picture `bus_picture` reads.
pub const PICTURE_MAX: u64 = 12 * 1024 * 1024;
/// The event name the chat listens to.
pub const EVENT: &str = "bus://result";
/// The picture seats and ratios, the same lists as kun's `scripts/bus/image.mjs`.
pub const IMAGE_SEATS: [&str; 2] = ["gemini", "chatgpt"];
/// The paid seat: kun draws through `OpenRouter` with the team's money, so it is only for the person's own /image.
/// Never add it to [`IMAGE_SEATS`], which agents, packs and `targets.json` use.
pub const HUB_SEAT: &str = "openrouter";
/// Why an agent's request never reaches [`HUB_SEAT`].
pub(super) const HUB_PERSON_ONLY: &str = "OpenRouter spends team money, so it draws only for a person's own /image";
pub const RATIOS: [&str; 8] = ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"];
/// The agents the bus can call, with the name `targets.json` gives them.
pub const AGENTS: [(DriverKind, &str); 5] = [
    (DriverKind::Claude, "Claude Code"),
    (DriverKind::Codex, "Codex"),
    (DriverKind::Agy, "Antigravity"),
    (DriverKind::Opencode, "opencode"),
    (DriverKind::Hermes, "Hermes"),
];
