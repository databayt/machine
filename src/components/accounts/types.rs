use serde::Serialize;
use ts_rs::TS;

#[derive(Debug, thiserror::Error)]
pub enum AccountsError {
    #[error("kun engine not on this Mac")]
    NoEngine,
    #[error("that is not a service id")]
    BadId,
    #[error("no recipe with that id")]
    NotFound,
    #[error("that is not a valid owner: use person, org or a brand of this entity")]
    BadTarget,
    #[error("{0}")]
    Invalid(&'static str),
    #[error("entity.json is damaged: fix or remove it ({0})")]
    Damaged(String),
    #[error("{0}")]
    Run(String),
}

impl Serialize for AccountsError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// One account the ledger records, joined with its recipe when it has one. Key pointers are only counted: the
/// names of keychain entries never reach the page, and values never leave the keychain.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "accounts/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct AccountRow {
    pub service: String,
    pub recipe: Option<String>,
    pub title: Option<String>,
    pub category: Option<String>,
    /// One of [`super::config::STATES`] or `unknown`.
    pub state: String,
    pub keys_present: u32,
    pub keys_total: u32,
    pub renew_at: Option<String>,
}

/// `account.mjs status`: the ledger's rows, and the recipes whose CLI works here with no ledger row.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "accounts/types.ts")]
pub struct StatusView {
    pub rows: Vec<AccountRow>,
    pub unrecorded: Vec<String>,
}

/// One recipe of the public catalog.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "accounts/types.ts")]
pub struct RecipeRow {
    pub id: String,
    pub title: String,
    pub category: String,
    pub cost: String,
    /// `org`, `person` and `brand`, as the recipe lists them.
    pub owners: Vec<String>,
}

/// A step of a plan. `gate` is `you` or `owner` when only a person can do it: the agent stops there.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "accounts/types.ts")]
pub struct PlanItem {
    pub text: String,
    pub gate: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "accounts/types.ts")]
pub struct PlanSection {
    pub title: String,
    pub gate: Option<String>,
    pub items: Vec<PlanItem>,
}

/// `account.mjs plan <id> --for <target> --json`, without its top-level `record` and `verify` commands (the agent runs those).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "accounts/types.ts")]
pub struct PlanView {
    pub id: String,
    pub title: String,
    pub target: String,
    pub address: Option<String>,
    pub warnings: Vec<String>,
    pub sections: Vec<PlanSection>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "accounts/types.ts")]
pub struct BrandRef {
    pub id: String,
    pub name: String,
}

/// The entity the accounts belong to, as far as the form covers it. `complete` is false until the five fields are
/// there; the page then shows the form, prefilled with what exists.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "accounts/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct EntityView {
    pub complete: bool,
    pub org_name: String,
    pub domain: String,
    pub name: String,
    pub handle: String,
    pub email: String,
    pub brands: Vec<BrandRef>,
}

/// What the first-run form sends back.
#[derive(Debug, Clone, Default, PartialEq, Eq, serde::Deserialize, TS)]
#[ts(export, export_to = "accounts/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct EntityInput {
    pub org_name: String,
    pub domain: String,
    pub name: String,
    pub handle: String,
    pub email: String,
}
