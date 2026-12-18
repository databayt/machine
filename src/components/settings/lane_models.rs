//! The model and the effort a person chose for an intent lane (Ask, Fix, Write, ...), over what kun's table names.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// A lane's model. Never Fable: it bills credits.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "settings/lane-models.ts")]
pub enum LaneModelName {
    Opus,
    Sonnet,
    Haiku,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "settings/lane-models.ts")]
pub enum LaneEffort {
    Low,
    Medium,
    High,
}

/// What is saved for one lane; a null part stays kun's.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(default)]
#[ts(export, export_to = "settings/lane-models.ts")]
pub struct LaneModel {
    pub model: Option<LaneModelName>,
    pub effort: Option<LaneEffort>,
}

/// Lane id to what was chosen for it.
pub type LaneModels = BTreeMap<String, LaneModel>;

impl LaneModelName {
    /// The alias `--model` takes.
    #[must_use]
    pub fn alias(self) -> &'static str {
        match self {
            Self::Opus => "opus",
            Self::Sonnet => "sonnet",
            Self::Haiku => "haiku",
        }
    }
}

impl LaneEffort {
    /// The word `--effort` takes.
    #[must_use]
    pub fn alias(self) -> &'static str {
        match self {
            Self::Low => "low",
            Self::Medium => "medium",
            Self::High => "high",
        }
    }
}

/// An entry this build does not know (another model, a newer effort, a bad id) reads as not set, instead of failing the whole file.
pub(super) fn known_lane_models<'de, D: serde::Deserializer<'de>>(d: D) -> Result<LaneModels, D::Error> {
    let raw = serde_json::Value::deserialize(d)?;
    Ok(raw
        .as_object()
        .map(|all| {
            all.iter()
                .filter(|(id, _)| crate::pack::valid_name(id))
                .filter_map(|(id, v)| Some((id.clone(), serde_json::from_value::<LaneModel>(v.clone()).ok()?)))
                .filter(|(_, m)| *m != LaneModel::default())
                .collect()
        })
        .unwrap_or_default())
}
