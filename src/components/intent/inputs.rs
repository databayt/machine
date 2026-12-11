use serde::{Deserialize, Deserializer, Serializer};

/// A number as the page writes it: a whole one without a decimal point.
// `serialize_with` hands the field by reference.
#[allow(clippy::cast_possible_truncation, clippy::float_cmp, clippy::trivially_copy_pass_by_ref)]
pub(super) fn ser_num<S: Serializer>(v: &f64, s: S) -> Result<S::Ok, S::Error> {
    if v.is_finite() && v.fract() == 0.0 && v.abs() < 1e15 {
        s.serialize_i64(*v as i64)
    } else {
        s.serialize_f64(*v)
    }
}

/// `null` or a missing field is the empty value.
fn nz<'de, D: Deserializer<'de>, T: Deserialize<'de> + Default>(d: D) -> Result<T, D::Error> {
    Ok(Option::<T>::deserialize(d)?.unwrap_or_default())
}

// ---- the inputs, as the page's types have them --------------------------------------------------

/// English and Arabic words.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Terms {
    #[serde(default, deserialize_with = "nz")]
    pub en: Vec<String>,
    #[serde(default, deserialize_with = "nz")]
    pub ar: Vec<String>,
}

impl Terms {
    pub(super) fn all(&self) -> impl Iterator<Item = &String> {
        self.en.iter().chain(&self.ar)
    }
}

/// One route of a pack; only what the gate reports.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Route {
    #[serde(default, deserialize_with = "nz")]
    pub id: String,
    pub mode: Option<String>,
    pub lane: Option<String>,
    pub agent: Option<String>,
}

/// A formula of a pack as the gate reads it.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct PackFormula {
    #[serde(default, deserialize_with = "nz")]
    pub id: String,
    pub route: Option<String>,
    #[serde(default, deserialize_with = "nz")]
    pub triggers: Terms,
}

/// A sub-department of a pack.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct PackSub {
    #[serde(default, deserialize_with = "nz")]
    pub name: String,
    #[serde(default, deserialize_with = "nz")]
    pub keywords: Terms,
    #[serde(default, deserialize_with = "nz")]
    pub formulas: Vec<String>,
    /// `door` when the sub's own name is an ordinary word: it is then reached by address only (see `subs::Address`).
    pub word: Option<String>,
    /// The Arabic title, carried for a door sub only: its second address.
    pub title_ar: Option<String>,
}

/// A department's pack, in the shape of `gate::GatePack` serialized (and the page's `GatePack`).
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Pack {
    pub department: String,
    #[serde(default, deserialize_with = "nz")]
    pub keywords: Terms,
    #[serde(default, deserialize_with = "nz")]
    pub items: Vec<String>,
    #[serde(default, deserialize_with = "nz")]
    pub repos: Vec<String>,
    #[serde(default, deserialize_with = "nz")]
    pub routes: Vec<Route>,
    pub default_route: Option<String>,
    pub lead: Option<String>,
    #[serde(default, deserialize_with = "nz")]
    pub formulas: Vec<PackFormula>,
    #[serde(default, deserialize_with = "nz")]
    pub sub_rules: Vec<PackSub>,
}

/// The fields of a catalog item the matcher reads.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct SkillItem {
    pub id: String,
    #[serde(default, deserialize_with = "nz")]
    pub name: String,
    #[serde(default, deserialize_with = "nz")]
    pub title: String,
    #[serde(default, deserialize_with = "nz")]
    pub description: String,
    #[serde(default, deserialize_with = "nz")]
    pub keywords: Vec<String>,
    #[serde(default, deserialize_with = "nz")]
    pub dependencies: Vec<String>,
}
