//! What the judge does on GitHub. Each verdict is a plan: a list of steps, `gh` argv and one dispatch. The plans are plain data so
//! a test reads them; `run` is the only place that touches the network. Nothing here is called in shadow mode (`Config::live`
//! false) except by a human's own button (`actions`).

use std::{collections::HashSet, sync::Mutex};

use super::{
    config::Config,
    fix::{Fixer, start_fix},
    github::{close_args, comment_args, edit_args, gh, label_args, reopen_args},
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
    /// Starts kun's `fix.mjs next` detached; it has its own lock and picks the report itself.
    Fix,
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

fn comment(head_en: &str, head_ar: &str, said: &Said, quiet: bool) -> String {
    if quiet {
        return format!("{MARKER}\n{head_en}\n{head_ar}");
    }
    let (en, ar) = said.reasons();
    format!("{MARKER}\n{head_en}\n{head_ar}\n\nEN: {en}\nAR: {ar}\n\n<sub>{}</sub>", said.classes())
}

/// Where a report came from, for the public words and the labels of its plan.
#[derive(Debug, Clone, Copy, Default)]
pub struct Source {
    /// The issue may be public and the reasons could describe a person's problem: the comment carries the fixed sentence only.
    pub quiet: bool,
    /// The service filed it as a support case: a take makes it a bug report (and drops the desk's labels).
    pub from_support: bool,
}

/// The labels the service gives a support case; a take hands the case to the bug lane, so they go (best effort).
const DESK_LABELS: [&str; 4] = ["support", "stage:triage", "lane:human", "type:ops"];

/// The plan for one automatic verdict from GitHub's own search.
#[must_use]
pub fn plan(verdict: Verdict, cfg: &Config, repo: &str, number: u32, said: &Said) -> Vec<Step> {
    plan_with(verdict, cfg, repo, number, said, Source::default())
}

/// The plan for one automatic verdict. A hold routes to a person; the others act only when their switch is on (the caller checks).
#[must_use]
pub fn plan_with(verdict: Verdict, cfg: &Config, repo: &str, number: u32, said: &Said, src: Source) -> Vec<Step> {
    let g = Step::Gh;
    let quiet = src.quiet || verdict == Verdict::Support;
    match verdict {
        Verdict::Hold => {
            // The department is what lists it in the Issues tab, where the reports of the issue door belong.
            let mut add = vec!["needs-human".to_owned(), "judged".to_owned(), "dept:tech".to_owned()];
            add.extend(lead_label(cfg));
            vec![g(edit_args(repo, number, &add, &[])), g(comment_args(repo, number, &comment("Held for a person.", "بانتظار قرار شخص.", said, quiet)))]
        }
        Verdict::Reject => {
            let (en, ar) = said.reasons();
            let body = if quiet {
                format!("{MARKER}\nRejected automatically.\nرُفض تلقائيًا.")
            } else {
                format!("{MARKER}\nRejected automatically: {en}\nرُفض تلقائيًا: {ar}\n\n<sub>{}</sub>", said.classes())
            };
            vec![g(edit_args(repo, number, &["auto-rejected".to_owned()], &[])), g(close_args(repo, number, &body))]
        }
        Verdict::Support => {
            let add = vec!["support".to_owned(), "judged".to_owned()];
            vec![g(edit_args(repo, number, &add, &[])), g(comment_args(repo, number, &comment("Sent to support: not a code defect.", "حُوّل إلى الدعم: ليست عطلاً برمجيًا.", said, true)))]
        }
        Verdict::Take => {
            let mut add: Vec<String> = ["accepted", "auto-taken", "type:bug", "dept:tech", "rate:2"].map(str::to_owned).to_vec();
            if src.from_support {
                add.push("report".to_owned());
            }
            add.extend(lead_label(cfg));
            let mut steps = vec![g(edit_args(repo, number, &add, &[])), g(comment_args(repo, number, &comment("Taken automatically: it is being investigated.", "قُبل تلقائيًا: قيد التحقيق.", said, quiet)))];
            if src.from_support {
                steps.push(Step::Soft(edit_args(repo, number, &[], &DESK_LABELS)));
            }
            // The loop has it now; the fixer puts the label back when it needs a person after all.
            steps.push(Step::Soft(edit_args(repo, number, &[], &["needs-human"])));
            steps.push(Step::Fix);
            steps
        }
    }
}

/// Labels the judge (or a person's take) puts on; an undo takes them off. `support` is the desk's own label on a support case, so
/// it stays there.
#[must_use]
pub fn plan_undo(repo: &str, number: u32, closed: bool, desk_case: bool) -> Vec<Step> {
    let mut remove = vec!["needs-human", "judged", "accepted", "auto-taken", "auto-rejected"];
    if !desk_case {
        remove.push("support");
    }
    let mut steps = Vec::new();
    if closed {
        steps.push(Step::Gh(reopen_args(repo, number)));
    }
    steps.push(Step::Soft(edit_args(repo, number, &[], &remove)));
    steps
}

/// The human's take: the same labels, the comment names the person, and the hold label goes (best effort). A support case from the
/// service becomes a bug report: `report` is added and the desk's labels go.
#[must_use]
pub fn plan_take(cfg: &Config, repo: &str, number: u32, login: &str, from_support: bool) -> Vec<Step> {
    let mut add: Vec<String> = ["accepted", "type:bug", "dept:tech", "rate:2"].map(str::to_owned).to_vec();
    if from_support {
        add.push("report".to_owned());
    }
    add.extend(lead_label(cfg));
    let body = format!("{MARKER}\nAccepted by {login}.\nقبلها {login}.");
    let mut steps = vec![Step::Gh(edit_args(repo, number, &add, &[])), Step::Gh(comment_args(repo, number, &body)), Step::Soft(edit_args(repo, number, &[], &["needs-human"]))];
    if from_support {
        steps.push(Step::Soft(edit_args(repo, number, &[], &DESK_LABELS)));
    }
    steps.push(Step::Fix);
    steps
}

/// The human's reject: closed as not planned, the reason in the comment.
#[must_use]
pub fn plan_reject(repo: &str, number: u32, login: &str, reason: &str) -> Vec<Step> {
    let body = format!("{MARKER}\nRejected by {login}: {reason}");
    vec![Step::Gh(close_args(repo, number, &body)), Step::Soft(edit_args(repo, number, &[], &["needs-human"]))]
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
pub async fn run(steps: &[Step], fixer: &Fixer) -> Result<(), String> {
    for step in steps {
        match step {
            Step::Gh(args) => {
                gh(args).await?;
            }
            Step::Soft(args) => {
                let _ = gh(args).await;
            }
            Step::Fix => start_fix(fixer),
        }
    }
    Ok(())
}
