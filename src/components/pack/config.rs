use std::time::Duration;

/// The built-in copy of the question protocol, used when kun has no `departments/_shared/ask.md`.
pub const ASK_FALLBACK: &str = "## Asking the person questions\n\nIn a plan-mode run, if an answer would change the result, ask before planning. End the turn with one fenced block, ```kun-questions, holding JSON: `{ \"questions\": [ { \"question\": \"...\", \"header\": \"<= 12 chars\", \"multiSelect\": false, \"options\": [ { \"label\": \"...\", \"description\": \"...\" } ] } ] }` with 1 to 4 questions and 2 to 4 options each. Write one short line of prose before it. Do not write the plan in the same turn; when the answers come back, either ask again or write the plan. Ask in the person's language and never ask what the prompt already states.";

/// The built-in copy of the brain rule, used when kun has no `departments/_shared/brain.md`.
/// `<kun>` is replaced by the real checkout path.
pub const BRAIN_FALLBACK: &str = "## The company brain — الذاكرة المشتركة\n\nThe company's shared memory is `<kun>/.claude/memory` (facts/, decisions/, the state JSON). Before you answer anything about databayt — products, clients, prices, people, decisions, processes — read the matching file there (KNOWLEDGE.md maps it) and cite its path. If the brain does not have it, say so; never invent.\n\nWhen the person tells you a new durable fact the company should remember (a decision, a client detail, a process, a price), end your reply with one fenced block ```kun-remember holding JSON {\"title\": \"...\", \"slug\": \"kebab-case\", \"type\": \"project|reference|feedback|user\", \"body\": \"one fact, a bold one-line TL;DR first\"}. One fact per block, at most one block per reply. Never put keys, passwords, tokens or private personal data in it: the brain is public. The person decides whether to propose it.";

/// How an agent closes a piece of work, used when kun has no `departments/_shared/ending.md`. `ending/block.rs` reads it.
pub(super) const ENDING_FALLBACK: &str = "## Closing a piece of work\n\nWhen you finish a piece of work and something is still open, or one next step is clear, end your reply with one fenced block ```kun-ending holding JSON {\"open\": [\"...\"], \"next\": \"...\"}. `open`: up to 5 things still to do, each one short sentence that makes sense on its own, because the person may turn it into a GitHub issue. `next`: the one step you would take now, worded as a request to you. Leave out a field that has nothing. Write both in the person's language. Do not list what you did, tests or commits there: the app reads those from the run itself. No block after small talk, a question or a plain answer. It may stand next to a ```kun-remember block. Never put client names, keys or personal data in it.";

pub(super) const VALID_EFFORT: [&str; 5] = ["low", "medium", "high", "xhigh", "max"];

/// The most routes a pack may declare.
pub const MAX_ROUTES: usize = 6;
/// The longest route suffix, in characters; a longer one drops the route.
pub const MAX_SUFFIX_CHARS: usize = 400;

/// The most entries of a pack's `constraints`, `gather` and each `keywords` list.
pub const MAX_LIST: usize = 24;
/// The longest `constraints` / `gather` entry, in characters; a longer one is dropped.
pub const MAX_LINE_CHARS: usize = 600;

/// The shortest and longest turn timeout a pack may ask for.
pub const MIN_TIMEOUT_SECS: u32 = 60;
pub const MAX_TIMEOUT_SECS: u32 = 14_400;

/// The script, relative to kun's checkout.
pub const SCRIPT: &str = ".claude/scripts/station.mjs";
/// The only folder a station script may live in.
pub(super) const SCRIPTS_DIR: &str = ".claude/scripts";
pub const BOARD_TIMEOUT: Duration = Duration::from_secs(5);
pub const MATCH_TIMEOUT: Duration = Duration::from_secs(5);
pub const FILL_TIMEOUT: Duration = Duration::from_secs(10);
/// The home shows at most this many options.
pub const MAX_OPTIONS: usize = 3;
/// The longest typed text sent to the switch, in characters.
pub(super) const MAX_TEXT_CHARS: usize = 500;
/// The longest slot value sent to `fill`, in characters.
pub(super) const MAX_SLOT_CHARS: usize = 300;

/// The longest issue title or label list handed to the station, in characters.
pub(super) const MAX_FOCUS_CHARS: usize = 200;

/// The 14 stages of a film, in order.
pub const STAGE_KEYS: [&str; 14] = [
    "request", "research", "brief", "script", "storyboard", "assets", "visual", "audio", "edit", "render", "qa",
    "approval", "cdn", "publish",
];

/// How long a quick action's script may run.
pub const QUICK_TIMEOUT: Duration = Duration::from_mins(1);
/// The most output (stdout then stderr) a quick run hands back.
pub const QUICK_OUTPUT_CAP: usize = 16 * 1024;
