//! What the judge does on GitHub. Each verdict is a plan: a list of steps, `gh` argv and one dispatch. The plans are plain data so
//! a test reads them; `run` is the only place that touches the network. Nothing here is called in shadow mode (`Config::live`
//! false) except by a human's own button (`actions`).

use std::{collections::HashSet, sync::Mutex};

use super::{
    config::{Config, kun_script},
    github::{close_args, comment_args, edit_args, gh, label_args, node},
    types::{Label, Verdict},
};

/// Every comment the judge writes carries this, so a later run (and a person) can tell it from a human's.
pub const MARKER: &str = "<!-- kun:judge -->";
/// The label and its colour; created before first use.
const LABELS: [(&str, &str); 9] = [
    ("needs-human", "d93f0b"),
    ("judged", "ededed"),
    ("accepted", "0e8a16"),
    ("auto-taken", "0e8a16"),
    ("auto-rejected", "b60205"),
    ("support", "1d76db"),
    ("type:bug", "d73a4a"),
    ("dept:tech", "5319e7"),
    ("rate:2", "fbca04"),
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Step {
    Gh(Vec<String>),
    /// A `gh` call whose failure does not matter (tidying a label that may not be there).
    Soft(Vec<String>),
    /// Hands the fix to the report agent through kun's dispatch.
    Dispatch { repo: String, number: u32 },
}

/// What the models said, for the comment.
#[derive(Debug, Clone, Default)]
pub struct Said {
    pub two_b: Option<Label>,
    pub haiku: Option<Label>,
}

impl Said {
    /// Haiku's sentences, else the 2B's.
    #[must_use]
    pub fn reasons(&self) -> (String, String) {
        self.haiku.as_ref().or(self.two_b.as_ref()).map(|l| (l.reason_en.clone(), l.reason_ar.clone())).unwrap_or_default()
    }

    fn classes(&self) -> String {
        let one = |name: &str, l: &Option<Label>| l.as_ref().map(|l| format!("{name} {} {}/10", l.answer.class, l.answer.confidence));
        [one("2B", &self.two_b), one("Haiku", &self.haiku)].into_iter().flatten().collect::<Vec<_>>().join(", ")
    }
}

fn lead_label(cfg: &Config) -> Option<String> {
    Some(cfg.lead.as_str()).filter(|l| !l.is_empty()).map(|l| format!("for:{l}"))
}

fn comment(head_en: &str, head_ar: &str, said: &Said) -> String {
    let (en, ar) = said.reasons();
    format!("{MARKER}\n{head_en}\n{head_ar}\n\nEN: {en}\nAR: {ar}\n\n<sub>{}</sub>", said.classes())
}

/// The plan for one automatic verdict. A hold routes to a person; the others act only when their switch is on (the caller checks).
#[must_use]
pub fn plan(verdict: Verdict, cfg: &Config, repo: &str, number: u32, said: &Said) -> Vec<Step> {
    let g = Step::Gh;
    match verdict {
        Verdict::Hold => {
            let mut add = vec!["needs-human".to_owned(), "judged".to_owned()];
            add.extend(lead_label(cfg));
            vec![g(edit_args(repo, number, &add, &[])), g(comment_args(repo, number, &comment("Held for a person.", "بانتظار قرار شخص.", said)))]
        }
        Verdict::Reject => {
            let (en, ar) = said.reasons();
            let body = format!("{MARKER}\nRejected automatically: {en}\nرُفض تلقائيًا: {ar}\n\n<sub>{}</sub>", said.classes());
            vec![g(edit_args(repo, number, &["auto-rejected".to_owned()], &[])), g(close_args(repo, number, &body))]
        }
        Verdict::Support => {
            let add = vec!["support".to_owned(), "judged".to_owned()];
            vec![g(edit_args(repo, number, &add, &[])), g(comment_args(repo, number, &comment("Sent to support: not a code defect.", "حُوّل إلى الدعم: ليست عطلاً برمجيًا.", said)))]
        }
        Verdict::Take => {
            let mut add: Vec<String> = ["accepted", "auto-taken", "type:bug", "dept:tech", "rate:2"].map(str::to_owned).to_vec();
            add.extend(lead_label(cfg));
            vec![g(edit_args(repo, number, &add, &[])), g(comment_args(repo, number, &comment("Taken automatically: a fix is being prepared.", "قُبل تلقائيًا: يجري إعداد الإصلاح.", said))), Step::Dispatch { repo: repo.to_owned(), number }]
        }
    }
}

/// The human's take: the same labels, the comment names the person, and the hold label goes (best effort).
#[must_use]
pub fn plan_take(cfg: &Config, repo: &str, number: u32, login: &str) -> Vec<Step> {
    let mut add: Vec<String> = ["accepted", "type:bug", "dept:tech", "rate:2"].map(str::to_owned).to_vec();
    add.extend(lead_label(cfg));
    let body = format!("{MARKER}\nAccepted by {login}.\nقبلها {login}.");
    vec![Step::Gh(edit_args(repo, number, &add, &[])), Step::Gh(comment_args(repo, number, &body)), Step::Soft(edit_args(repo, number, &[], &["needs-human"])), Step::Dispatch { repo: repo.to_owned(), number }]
}

/// The human's reject: closed as not planned, the reason in the comment.
#[must_use]
pub fn plan_reject(repo: &str, number: u32, login: &str, reason: &str) -> Vec<Step> {
    let body = format!("{MARKER}\nRejected by {login}: {reason}");
    vec![Step::Gh(close_args(repo, number, &body)), Step::Soft(edit_args(repo, number, &[], &["needs-human"]))]
}

/// The brief of the fix run. It names the issue and nothing the reporter wrote.
#[must_use]
pub fn brief(cfg: &Config, repo: &str, number: u32) -> String {
    format!(
        "Run the report agent pipeline (~/.claude/agents/report.md) on {owner}/{repo}#{number}. Commit locally; do NOT push {repo}. If the diff touches any of these paths ({fence}), stop, comment on the issue, and relabel it needs-human.",
        owner = super::config::OWNER,
        fence = cfg.fence_paths.join(", "),
    )
}

/// The argv of `send.mjs` for a fix run (the script path is added by the caller).
#[must_use]
pub fn dispatch_args(cfg: &Config, repo: &str, number: u32) -> Vec<String> {
    vec![brief(cfg, repo, number), "--to".into(), "claude".into(), "--private".into(), "--repo".into(), repo.into(), "--lane".into(), "build".into()]
}

static LABELLED: Mutex<Option<HashSet<String>>> = Mutex::new(None);

/// Creates the labels the plans use (and `for:<lead>`), once per repo per run of the app.
pub async fn ensure_labels(repo: &str, lead: &str) {
    let first = LABELLED.lock().is_ok_and(|mut g| g.get_or_insert_with(HashSet::new).insert(format!("{repo}/{lead}")));
    if !first {
        return;
    }
    for (name, color) in LABELS {
        let _ = gh(&label_args(repo, name, color)).await;
    }
    if !lead.is_empty() {
        let _ = gh(&label_args(repo, &format!("for:{lead}"), "c5def5")).await;
    }
}

/// Runs a plan; stops at the first step that fails.
///
/// # Errors
/// The first failing step's reason.
pub async fn run(steps: &[Step], cfg: &Config) -> Result<(), String> {
    for step in steps {
        match step {
            Step::Gh(args) => {
                gh(args).await?;
            }
            Step::Soft(args) => {
                let _ = gh(args).await;
            }
            Step::Dispatch { repo, number } => {
                let script = kun_script(".claude/scripts/dispatch/send.mjs").ok_or("no home folder")?;
                node(&script, &dispatch_args(cfg, repo, *number)).await?;
            }
        }
    }
    Ok(())
}
