use serde::Serialize;

use super::{categories::Missing, inputs::ser_num};

// ---- the task -----------------------------------------------------------------------------------

/// Where one fact of the task came from, and how sure it is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TaskSource {
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub value: Option<String>,
    pub authority: &'static str,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TaskDepartment {
    pub id: String,
    pub sub: Option<String>,
    pub by: &'static str,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TaskRepo {
    pub working: Option<String>,
    pub named: Option<String>,
    pub mismatch: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TaskCategory {
    pub id: String,
    #[serde(serialize_with = "ser_num")]
    pub version: f64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TaskFormula {
    pub id: Option<String>,
    pub by: &'static str,
}

/// The versioned structured task behind one send (the page's `TaskSpec`).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TaskSpec {
    pub version: u8,
    pub id: String,
    pub original: String,
    pub corrected: String,
    pub refined: Option<String>,
    pub sources: Vec<TaskSource>,
    pub department: TaskDepartment,
    pub repo: TaskRepo,
    pub category: Option<TaskCategory>,
    pub formula: TaskFormula,
    pub assumptions: Vec<String>,
    pub missing: Vec<Missing>,
    pub act: bool,
}

/// What `build_task` is told besides the gate.
#[derive(Debug, Clone, Default)]
pub struct TaskInput<'a> {
    pub id: &'a str,
    pub refined: Option<&'a str>,
    pub selected_dept: &'a str,
    pub attachments: &'a [String],
    /// `front` when the front layer rewrote the text; anything else is the refine.
    pub rewritten_by: Option<&'a str>,
}
