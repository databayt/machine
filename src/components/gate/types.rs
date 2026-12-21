use serde::Serialize;

use crate::{network::api::ApiError, pack::PackInfo};

#[derive(Debug, thiserror::Error)]
pub enum GateError {
    #[error("{0}")]
    Invalid(&'static str),
    #[error("{0}")]
    Io(String),
    #[error(transparent)]
    Api(#[from] ApiError),
    #[error("{0}")]
    Pack(String),
}

impl Serialize for GateError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// A department's pack as the gate scores it: what the app already loads, plus `items` and `repos`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GatePack {
    #[serde(flatten)]
    pub info: PackInfo,
    /// `skill:build`, `agent:tech`, ...
    pub items: Vec<String>,
    pub repos: Vec<String>,
    /// The department's formulas: their trigger phrases score, the best match is carried to the prompt.
    pub formulas: Vec<GateFormula>,
    /// The sub-departments with the words and formulas the gate picks them by (`subs` in the pack.json).
    pub sub_rules: Vec<GateSub>,
}

/// One sub-department as the gate scores it: its words, and the formula ids that belong to it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct GateSub {
    pub name: String,
    pub keywords: Triggers,
    pub formulas: Vec<String>,
    /// `door` when the sub declares it (its name is an ordinary word: reached by address only); absent otherwise.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub word: Option<String>,
    /// The Arabic title of a door sub, its second address; absent for any other sub.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title_ar: Option<String>,
}

/// The trigger phrases of one formula, English and Arabic.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Triggers {
    pub en: Vec<String>,
    pub ar: Vec<String>,
}

/// One formula as the gate reads it: the header's id, route and triggers, and the body after the header.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct GateFormula {
    pub id: String,
    pub route: Option<String>,
    pub triggers: Triggers,
    /// `## Task` ... with `{{slot}}` placeholders; the page fills the headings.
    pub body: String,
}

impl GateFormula {
    /// It does something, going by its route: `plan` and `quick` read and propose.
    #[must_use]
    pub fn acts(&self) -> bool {
        !matches!(self.route.as_deref(), Some("plan" | "quick"))
    }
}
