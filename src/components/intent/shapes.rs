use serde::{Serialize, Serializer, ser::SerializeMap};

use super::{fold::Fix, inputs::ser_num};

// ---- the output shapes --------------------------------------------------------------------------

/// Every department's score, in the order the page lists them.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Scores(pub Vec<(String, f64)>);

impl Serialize for Scores {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        struct Num(f64);
        impl Serialize for Num {
            fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
                ser_num(&self.0, s)
            }
        }
        let mut m = s.serialize_map(Some(self.0.len()))?;
        for (k, v) in &self.0 {
            m.serialize_entry(k, &Num(*v))?;
        }
        m.end()
    }
}

/// What the pure pipeline knows about one message (the page's `Gate`).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Gate {
    pub source: String,
    pub raw: String,
    pub corrected: String,
    pub fixes: Vec<Fix>,
    pub dept: Option<String>,
    pub used_dept: String,
    #[serde(serialize_with = "ser_num")]
    pub score: f64,
    #[serde(serialize_with = "ser_num")]
    pub margin: f64,
    pub why: Vec<String>,
    pub route: Option<String>,
    pub mode: Option<String>,
    pub agent: Option<String>,
    pub lane: Option<String>,
    pub skills: Vec<String>,
    pub repo: Option<String>,
    pub work_repo: Option<String>,
    pub repo_named: Option<String>,
    pub formula: Option<String>,
    pub sub: Option<String>,
    pub loose: bool,
    pub act: bool,
    pub scores: Scores,
}

/// A skill the text names.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SkillMatch {
    pub id: String,
    pub name: String,
    #[serde(serialize_with = "ser_num")]
    pub score: f64,
    /// `[start, end)` in UTF-16 units of the original text.
    pub spans: Vec<[usize; 2]>,
}

/// What `run_gate` is asked.
#[derive(Debug, Clone)]
pub struct GateInput<'a> {
    pub raw: &'a str,
    pub source: &'a str,
    pub selected_dept: &'a str,
    pub repo: Option<&'a str>,
    pub hidden: &'a [String],
}
