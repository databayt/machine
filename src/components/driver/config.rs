use std::time::Duration;

pub(super) const DEFAULT_TIMEOUT_SECS: u32 = 30 * 60;
/// A run with no limit of its own ends after this long without a line of output; working, it may take as long as it needs.
pub(super) const SILENCE: Duration = Duration::from_mins(30);
pub(crate) const MAX_PROMPT_BYTES: usize = 64 * 1024;
pub(super) const MAX_EXTRA_ARGS: usize = 48;
/// The only flags a caller may add, each with one value.
pub(super) const EXTRA_FLAGS: [&str; 11] = [ALLOW_BYPASS, SETTING_SOURCES, "--strict-mcp-config", "--add-dir", "--settings", "--mcp-config", "--model", "--effort", "--agent", "--append-system-prompt", "--permission-prompt-tool"];
/// Which settings files Claude Code reads (`user`, `project`, `local`).
pub(crate) const SETTING_SOURCES: &str = "--setting-sources";
/// A flag with no value: the app passes it as a pair with `on`, and only the flag reaches the command line.
pub(crate) const STRICT_MCP: &str = "--strict-mcp-config";
/// A run that plans may go on in bypass once its plan is accepted. It does not start there.
pub(crate) const ALLOW_BYPASS: &str = "--allow-dangerously-skip-permissions";
pub(super) const SWITCHES: [&str; 2] = [STRICT_MCP, ALLOW_BYPASS];
/// The one flag whose value is prose: it may run over several lines, up to this many bytes.
pub(super) const PROSE_FLAG: &str = "--append-system-prompt";
pub(crate) const PROSE_MAX: usize = 24 * 1024;
/// Environment names a run may never override.
pub(super) const PROTECTED_ENV: [&str; 6] = [
    "PATH",
    "HOME",
    "USERPROFILE",
    "SHELL",
    "NODE_OPTIONS",
    "CLAUDE_CONFIG_DIR",
];

/// The markers a running Claude Code session puts in its children's environment. When the app is
/// started from inside one (a terminal, the provision one-liner, an updater relaunch), every agent it
/// spawned inherited them: the agent took itself for a child session (transcript saving off) and was
/// handed the parent's messaging socket and token. No run of the app is anyone's child session.
pub(super) const SESSION_MARKERS: [&str; 13] = [
    "CLAUDECODE",
    "CLAUDE_PID",
    "CLAUDE_EFFORT",
    "CLAUDE_CLIENT_PRESENCE_FILE",
    "CLAUDE_CODE_ENTRYPOINT",
    "CLAUDE_CODE_EXECPATH",
    "CLAUDE_CODE_SESSION_ID",
    "CLAUDE_CODE_SESSION_ATTENDED",
    "CLAUDE_CODE_CHILD_SESSION",
    "CLAUDE_CODE_CHILD_NOTES_DIR",
    "CLAUDE_CODE_BRIDGE_SESSION_ID",
    "CLAUDE_CODE_MESSAGING_SOCKET",
    "CLAUDE_CODE_MESSAGING_TOKEN",
];

/// The longest summary a tool event carries.
pub(super) const SUMMARY_MAX: usize = 120;
/// A shell command is cut shorter: it is the likeliest place for a pasted secret.
pub(super) const COMMAND_MAX: usize = 80;
/// How much of a command line Rust keeps for itself (`Event::Tool::line`).
pub(super) const LINE_MAX: usize = 16 * 1024;

/// How much of a tool's result is looked at, and how much of it the UI gets after the redaction. The second cut is far
/// inside the first, so a secret split by the first one is never shown.
pub(super) const RESULT_READ: usize = 64 * 1024;
pub(super) const RESULT_MAX: usize = 4 * 1024;

/// The most stderr kept from an agent that printed nothing on stdout.
pub(super) const STDERR_KEEP: u64 = 4 * 1024;

/// Longest message that can be one of the CLI's own availability lines (a long body is a real answer).
pub(super) const UNAVAILABLE_MAX_CHARS: usize = 400;

/// A streamed answer is shown once it is this long (bytes) and does not read as a failure line.
pub(super) const DRAFT_HOLD: usize = 160;

/// Claude's effort levels (`--effort`); Antigravity takes the same words.
pub(super) const EFFORTS: [&str; 5] = ["low", "medium", "high", "xhigh", "max"];
/// How long a read model list stands, and how long one CLI may take to print it.
pub(super) const MODELS_TTL: Duration = Duration::from_hours(1);
pub(super) const MODELS_TIMEOUT: Duration = Duration::from_secs(15);
