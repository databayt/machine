use serde::{Deserialize, Serialize};

use crate::front::Report;

/// What a model said about a report.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Answer {
    pub class: String,
    pub confidence: u8,
}

/// A model's label and the sentences it gave for the human.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Label {
    pub answer: Answer,
    pub reason_en: String,
    pub reason_ar: String,
}

impl From<Report> for Label {
    fn from(r: Report) -> Self {
        Self { answer: Answer { class: r.class, confidence: r.confidence }, reason_en: r.reason_en, reason_ar: r.reason_ar }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Verdict {
    Take,
    Reject,
    Support,
    Hold,
}

/// What is known about the reporter, the page and the words, from the issue body (never from a model).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Facts {
    pub team: bool,
    pub anonymous: bool,
    pub role: Option<String>,
    /// The page's host, lowercase, without port or credentials.
    pub host: Option<String>,
    /// The words mean nothing by rule (`parse::gibberish`), whatever a model says.
    pub gibberish: bool,
}

/// The verdict and the rule that gave it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Outcome {
    pub verdict: Verdict,
    pub why: &'static str,
}

/// One line of the local log. The report's words are never in it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Line {
    pub number: u32,
    pub repo: String,
    pub two_b: Option<Answer>,
    pub haiku: Option<Answer>,
    pub verdict: Verdict,
    pub why: String,
    pub reason_en: String,
    pub reason_ar: String,
    /// GitHub was changed for this verdict.
    pub acted: bool,
    /// Acting failed; the issue is not judged again.
    #[serde(default)]
    pub failed: bool,
    pub at: u64,
}

/// An open `report` issue, as `gh search issues` gives it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Issue {
    pub repo: String,
    pub number: u32,
    pub title: String,
    pub body: String,
    pub labels: Vec<String>,
    pub url: String,
    pub updated_at: String,
}

impl Issue {
    #[must_use]
    pub fn has(&self, label: &str) -> bool {
        self.labels.iter().any(|l| l == label)
    }
}

/// What one tick did.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Summary {
    pub seen: usize,
    pub judged: usize,
    pub held: usize,
    pub taken: usize,
    pub rejected: usize,
    pub supported: usize,
    pub errors: Vec<String>,
}
