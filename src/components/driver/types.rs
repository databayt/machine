use serde::{Deserialize, Serialize};
use serde_json::Value;
use ts_rs::TS;

/// Which agent CLI runs the job.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "driver/types.ts")]
pub enum DriverKind {
    Claude,
    Codex,
    Opencode,
    /// Google Antigravity CLI.
    Agy,
    /// Hermes agent, one-shot mode only.
    Hermes,
    /// kun's free lane (`f`, `kun-free.sh`): Claude Code's CLI on a free model, same stream-json.
    Free,
    /// A web seat (a chat site driven inside the app, see the `web` feature): no binary, no argv. The
    /// seat is `Job::seat`; the spec form is `web:<id>` (see [`DriverKind::parse_spec`]).
    Web,
    /// Kun's own agent loop (`agent/`) on free/open models, in-process: no binary, no argv. Never a rung of the
    /// fallback ladder; only an explicit pick (the spec string `native`) chooses it.
    Native,
}

impl DriverKind {
    /// The drivers that are programs on disk. `Web` and `Native` are not, so they are never detected.
    pub const ALL: [Self; 6] = [
        Self::Claude,
        Self::Codex,
        Self::Opencode,
        Self::Agy,
        Self::Hermes,
        Self::Free,
    ];

    #[must_use]
    pub fn binary(self) -> &'static str {
        match self {
            Self::Claude => "claude",
            Self::Codex => "codex",
            Self::Opencode => "opencode",
            Self::Agy => "agy",
            Self::Hermes => "hermes",
            Self::Free => "kun-free.sh",
            Self::Web => "web",
            Self::Native => "native",
        }
    }

    /// Reads a driver spec as a task's `driver=` or a caller writes it: a CLI name (`claude`, `free`, …) or a
    /// web seat (`web:chatgpt`). The seat id is a short lowercase word; anything else is `None`.
    #[must_use]
    pub fn parse_spec(spec: &str) -> Option<(Self, Option<String>)> {
        let spec = spec.trim().to_lowercase();
        if let Some(seat) = spec.strip_prefix("web:") {
            return crate::brainstorm::valid_seat_id(seat).then(|| (Self::Web, Some(seat.to_owned())));
        }
        if spec == "native" {
            return Some((Self::Native, None));
        }
        let kind: Self = serde_json::from_value(Value::String(spec)).ok()?;
        Self::ALL.contains(&kind).then_some((kind, None))
    }

    /// Other names the same program is installed under (the `f` launcher for `kun-free.sh`).
    #[must_use]
    pub fn aliases(self) -> &'static [&'static str] {
        match self {
            Self::Free => &["f"],
            _ => &[],
        }
    }

    /// Whether the job speaks Claude Code's flags and stream-json events.
    #[must_use]
    pub fn claude_like(self) -> bool {
        matches!(self, Self::Claude | Self::Free)
    }
}


/// Whether a driver is usable on this machine.
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "driver/types.ts")]
pub struct DriverStatus {
    pub kind: DriverKind,
    pub installed: bool,
    pub path: Option<String>,
}

/// How much an agent may do on its own in a run. `Plan` makes the first answer a plan. `ReadOnly` is what the
/// chat bus asks of a reviewing agent: it may read and never change anything (Claude and Antigravity plan mode,
/// Codex `--sandbox read-only`, opencode's plan agent; Hermes has no such mode and refuses it).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "driver/types.ts")]
#[serde(rename_all = "lowercase")]
pub enum PermissionMode {
    #[default]
    Auto,
    Plan,
    ReadOnly,
}

impl PermissionMode {
    /// The allow-list for what the UI sends: `"plan"` and `"auto"`; anything else is auto.
    #[must_use]
    pub fn parse(raw: Option<&str>) -> Self {
        match raw {
            Some("plan") => Self::Plan,
            _ => Self::Auto,
        }
    }

    #[must_use]
    pub const fn flag(self) -> &'static str {
        match self {
            Self::Auto => "auto",
            Self::Plan | Self::ReadOnly => "plan",
        }
    }

    /// Whether the run may not change anything.
    #[must_use]
    pub const fn read_only(self) -> bool {
        matches!(self, Self::ReadOnly)
    }
}

/// One unit of work: a prompt, where to run it, and which session to resume.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "driver/types.ts")]
pub struct Job {
    pub job_id: String,
    pub driver: DriverKind,
    pub prompt: String,
    pub cwd: String,
    pub session: Option<String>,
    pub timeout_secs: Option<u32>,
    /// Extra flags, already paired as `[flag, value, flag, value…]`. Only an allow-listed few
    /// are accepted (`--add-dir`, `--settings`, claude only); see [`args_for`].
    #[serde(default)]
    pub extra_args: Vec<String>,
    /// Environment for this one run (a profile's secrets). Never sent to or from JS.
    #[serde(default)]
    pub env: Vec<(String, String)>,
    /// Claude's `--permission-mode`; the other drivers ignore it.
    #[serde(default)]
    pub permission_mode: PermissionMode,
    /// The web seat a [`DriverKind::Web`] job asks (`chatgpt`, `deepseek`, `glm`, `gemini`, …).
    #[serde(default)]
    #[ts(optional)]
    pub seat: Option<String>,
    /// The home chat's thread on that seat: the seat keeps one conversation per thread (see `brainstorm`).
    #[serde(default)]
    #[ts(optional)]
    pub thread: Option<crate::brainstorm::ThreadAsk>,
}

/// What the UI sees while a job runs. Normalized across drivers.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "lowercase")]
#[ts(export, export_to = "driver/types.ts")]
pub enum Event {
    Started {
        session: String,
    },
    Text {
        text: String,
    },
    /// A piece of the text block being written; the whole block follows as `Text`, which replaces the pieces.
    Delta {
        text: String,
    },
    Tool {
        /// The call's id: its `ToolResult` carries the same one. Absent where a driver names none.
        id: Option<String>,
        /// The sub-agent call this step belongs to.
        parent: Option<String>,
        name: String,
        /// A short, credential-redacted argument (path, command head, url…), ≤120 chars.
        summary: Option<String>,
    },
    /// What a tool call returned: the head of it, credential-redacted.
    ToolResult {
        id: String,
        ok: bool,
        preview: String,
        /// Lines of the whole result (of the file, for a read), so the row can say how many are not shown.
        lines: u32,
        /// `preview` is a change: its lines start with `+`, `-` or a space.
        diff: bool,
    },
    /// Which route one turn took: written by `chat::ask` right before the spawn.
    Route {
        driver: String,
        route: Option<String>,
        lane: Option<String>,
        model: Option<String>,
        effort: Option<String>,
        agent: Option<String>,
        permission: Option<String>,
        data_class: Option<String>,
        context: Option<String>,
    },
    /// What the CLI reported on start (claude `system/init`).
    Init {
        model: Option<String>,
        tools: Vec<String>,
        mcp: Vec<String>,
    },
    /// A rung of the fallback ladder was left for the next one.
    Fallback {
        from: String,
        to: String,
        reason: String,
    },
    /// Tokens, cost and time of the run; `null` where the driver does not report it.
    Usage {
        #[ts(type = "number | null")]
        input_tokens: Option<u64>,
        #[ts(type = "number | null")]
        output_tokens: Option<u64>,
        cost_usd: Option<f64>,
        #[ts(type = "number | null")]
        turns: Option<u64>,
        #[ts(type = "number | null")]
        ms: Option<u64>,
    },
    Done {
        session: Option<String>,
        ok: bool,
        result: Option<String>,
    },
    Error {
        message: String,
    },
}

#[derive(Debug, thiserror::Error)]
pub enum DriverError {
    #[error("{0} is not installed or not on PATH")]
    NotInstalled(&'static str),
    #[error("job is invalid: {0}")]
    Invalid(&'static str),
    #[error("could not start {0}: {1}")]
    Spawn(&'static str, std::io::Error),
    #[error("timed out after {0}s")]
    Timeout(u32),
}

impl Serialize for DriverError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}


/// One model a driver can run: the id its CLI takes after `--model` / `-m`, and a name to show.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "driver/types.ts")]
pub struct ModelRow {
    pub id: String,
    pub name: String,
}

/// The models a driver offers (`driver_models`). `free_text`: the list is not the whole story (an agent
/// with its own providers, or one whose list could not be read), so the person may type a model.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "driver/types.ts")]
pub struct DriverModels {
    pub kind: DriverKind,
    pub models: Vec<ModelRow>,
    pub free_text: bool,
    /// The effort levels the driver takes after `--effort`; empty when it has none.
    pub efforts: Vec<String>,
}
