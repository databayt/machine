//! What a trial command printed: its one JSON line, read tolerantly. Moved from the page (`pure.ts`'s `parseOutcome`), which
//! read the same text; `outcome.fixture.json` holds the page's answers.

use serde::{
    Deserialize, Deserializer, Serialize,
    de::{MapAccess, SeqAccess, Visitor},
};
use serde_json::Value;
use ts_rs::TS;

/// What a trial command (close, mark, knowledge draft) answered.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
pub struct Outcome {
    pub ok: bool,
    pub posted: bool,
    /// The loop's own words when it refused (error, reason or the hits it found), if any.
    pub detail: String,
}

/// A JSON value that keeps its object keys in the order they were written (the page's reader did; `serde_json::Value` sorts them).
enum Json {
    Object(Vec<(String, Json)>),
    Array(Vec<Json>),
    Leaf(Value),
}

impl Json {
    fn get(&self, key: &str) -> Option<&Json> {
        match self {
            Self::Object(o) => o.iter().find(|(k, _)| k == key).map(|(_, v)| v),
            _ => None,
        }
    }

    fn leaf(&self) -> Option<&Value> {
        match self {
            Self::Leaf(v) => Some(v),
            _ => None,
        }
    }

    /// `JSON.stringify`: compact, numbers as JavaScript prints them.
    fn stringify(&self) -> String {
        match self {
            Self::Leaf(Value::Number(n)) => js_number(n),
            Self::Leaf(v) => v.to_string(),
            Self::Array(a) => format!("[{}]", a.iter().map(Self::stringify).collect::<Vec<_>>().join(",")),
            Self::Object(o) => format!("{{{}}}", o.iter().map(|(k, v)| format!("{}:{}", Value::from(k.as_str()), v.stringify())).collect::<Vec<_>>().join(",")),
        }
    }
}

struct JsonVisitor;

impl<'de> Visitor<'de> for JsonVisitor {
    type Value = Json;

    fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str("any JSON")
    }

    fn visit_bool<E>(self, v: bool) -> Result<Json, E> {
        Ok(Json::Leaf(Value::Bool(v)))
    }

    fn visit_i64<E>(self, v: i64) -> Result<Json, E> {
        Ok(Json::Leaf(v.into()))
    }

    fn visit_u64<E>(self, v: u64) -> Result<Json, E> {
        Ok(Json::Leaf(v.into()))
    }

    fn visit_f64<E>(self, v: f64) -> Result<Json, E> {
        Ok(Json::Leaf(Value::from(v)))
    }

    fn visit_str<E>(self, v: &str) -> Result<Json, E> {
        Ok(Json::Leaf(Value::String(v.to_owned())))
    }

    fn visit_unit<E>(self) -> Result<Json, E> {
        Ok(Json::Leaf(Value::Null))
    }

    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<Json, A::Error> {
        let mut out = Vec::new();
        while let Some(v) = seq.next_element()? {
            out.push(v);
        }
        Ok(Json::Array(out))
    }

    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Json, A::Error> {
        let mut out: Vec<(String, Json)> = Vec::new();
        while let Some((k, v)) = map.next_entry::<String, Json>()? {
            // A repeated key keeps its first place and its last value, as in JavaScript.
            match out.iter_mut().find(|(have, _)| *have == k) {
                Some(slot) => slot.1 = v,
                None => out.push((k, v)),
            }
        }
        Ok(Json::Object(out))
    }
}

impl<'de> Deserialize<'de> for Json {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Json, D::Error> {
        d.deserialize_any(JsonVisitor)
    }
}

/// A number as JavaScript prints it: `5` not `5.0`, `-0` as `0`, `1e+21` for the very large.
fn js_number(n: &serde_json::Number) -> String {
    match n.as_f64() {
        Some(f) if f.is_finite() && f.abs() >= 1e21 => format!("{f:e}").replace('e', "e+"),
        Some(f) if f.is_finite() && f.fract() == 0.0 => format!("{:.0}", f + 0.0),
        _ => n.to_string(),
    }
}

/// A string or a number as text; anything else is nothing.
fn as_text(v: Option<&Json>) -> String {
    match v.and_then(Json::leaf) {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => js_number(n),
        _ => String::new(),
    }
}

/// Reads the last line that starts with `{`: `ok` and `posted` as booleans, and the refusal's words. Output with no such line, or
/// a line that is not JSON, is a refusal whose detail is the whole output.
#[must_use]
pub fn parse_outcome(output: &str) -> Outcome {
    let whole = || Outcome { ok: false, posted: false, detail: output.trim().to_owned() };
    let Some(line) = output.split('\n').map(str::trim).rev().find(|l| l.starts_with('{')) else { return whole() };
    let Ok(v) = serde_json::from_str::<Json>(line) else { return whole() };
    let hits = match v.get("hits") {
        Some(Json::Array(a)) => a.as_slice(),
        _ => &[],
    };
    let hits = hits.iter().map(|h| h.leaf().and_then(Value::as_str).map_or_else(|| h.stringify(), str::to_owned));
    let first = Some(as_text(v.get("error"))).filter(|s| !s.is_empty()).unwrap_or_else(|| as_text(v.get("reason")));
    let detail = std::iter::once(first).chain(hits).filter(|s| !s.is_empty()).collect::<Vec<_>>().join(" · ");
    let is_true = |key| v.get(key).and_then(Json::leaf) == Some(&Value::Bool(true));
    Outcome { ok: is_true("ok"), posted: is_true("posted"), detail }
}

#[cfg(test)]
#[path = "outcome_test.rs"]
mod tests;
