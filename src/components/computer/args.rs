//! Reading a call's arguments. The schema the agent saw is a hint, not a gate: every value is checked here.

use serde_json::{Map, Value};

use super::{protocol::Fail, scale::Pt};

pub(super) struct Args(Map<String, Value>);

fn bad<T>(what: String) -> Result<T, Fail> {
    Err(Fail::bad(what))
}

impl Args {
    /// A JSON object, or nothing (`null`) for a tool without arguments.
    pub(super) fn of(v: &Value) -> Result<Self, Fail> {
        match v {
            Value::Object(m) => Ok(Self(m.clone())),
            Value::Null => Ok(Self(Map::new())),
            _ => bad("arguments must be a JSON object".to_owned()),
        }
    }

    pub(super) fn has(&self, k: &str) -> bool {
        self.0.get(k).is_some_and(|v| !v.is_null())
    }

    pub(super) fn opt_str(&self, k: &str) -> Result<Option<&str>, Fail> {
        match self.0.get(k) {
            None | Some(Value::Null) => Ok(None),
            Some(Value::String(s)) => Ok(Some(s)),
            Some(_) => bad(format!("{k} must be a string")),
        }
    }

    pub(super) fn str(&self, k: &str) -> Result<&str, Fail> {
        self.opt_str(k)?.ok_or_else(|| Fail::bad(format!("{k} is required")))
    }

    pub(super) fn opt_f64(&self, k: &str) -> Result<Option<f64>, Fail> {
        match self.0.get(k) {
            None | Some(Value::Null) => Ok(None),
            Some(v) => v.as_f64().filter(|n| n.is_finite()).map(Some).ok_or_else(|| Fail::bad(format!("{k} must be a number"))),
        }
    }

    pub(super) fn f64(&self, k: &str) -> Result<f64, Fail> {
        self.opt_f64(k)?.ok_or_else(|| Fail::bad(format!("{k} is required")))
    }

    /// A whole, non-negative number.
    pub(super) fn opt_u64(&self, k: &str) -> Result<Option<u64>, Fail> {
        match self.opt_f64(k)? {
            None => Ok(None),
            Some(n) if n >= 0.0 && n.fract() == 0.0 && n < 9.0e15 => Ok(Some(super::scale::whole(n))),
            Some(_) => bad(format!("{k} must be a whole number, zero or more")),
        }
    }

    pub(super) fn flag(&self, k: &str) -> Result<bool, Fail> {
        match self.0.get(k) {
            None | Some(Value::Null) => Ok(false),
            Some(Value::Bool(b)) => Ok(*b),
            Some(_) => bad(format!("{k} must be true or false")),
        }
    }

    pub(super) fn opt_pair(&self, k: &str) -> Result<Option<Pt>, Fail> {
        let Some(v) = self.0.get(k).filter(|v| !v.is_null()) else { return Ok(None) };
        let nums: Option<Vec<f64>> = v.as_array().map(|a| a.iter().filter_map(Value::as_f64).collect());
        match nums.as_deref() {
            Some([x, y]) if x.is_finite() && y.is_finite() && v.as_array().is_some_and(|a| a.len() == 2) => Ok(Some(Pt { x: *x, y: *y })),
            _ => bad(format!("{k} must be [x, y]")),
        }
    }

    pub(super) fn pair(&self, k: &str) -> Result<Pt, Fail> {
        self.opt_pair(k)?.ok_or_else(|| Fail::bad(format!("{k} is required")))
    }

    pub(super) fn region(&self, k: &str) -> Result<[f64; 4], Fail> {
        let nums: Option<Vec<f64>> = self.0.get(k).and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_f64).collect());
        match nums.as_deref() {
            Some(&[x0, y0, x1, y1]) if self.0.get(k).and_then(Value::as_array).is_some_and(|a| a.len() == 4) => Ok([x0, y0, x1, y1]),
            _ => bad(format!("{k} must be [x0, y0, x1, y1]")),
        }
    }

    pub(super) fn strings(&self, k: &str) -> Result<Vec<String>, Fail> {
        let Some(a) = self.0.get(k).and_then(Value::as_array) else { return bad(format!("{k} must be a list of strings")) };
        a.iter().map(|v| v.as_str().map(str::to_owned).ok_or_else(|| Fail::bad(format!("{k} must be a list of strings")))).collect()
    }

    /// The steps of a batch: each an object with an `action`, the rest being that action's arguments.
    pub(super) fn steps(&self, k: &str, max: usize) -> Result<Vec<(String, Args)>, Fail> {
        let Some(a) = self.0.get(k).and_then(Value::as_array) else { return bad(format!("{k} must be a list of actions")) };
        if a.is_empty() || a.len() > max {
            return bad(format!("{k} must hold between 1 and {max} actions"));
        }
        a.iter()
            .map(|step| {
                let args = Args::of(step)?;
                let name = args.str("action")?.to_owned();
                Ok((name, args))
            })
            .collect()
    }

    /// A step's arguments with `k` set (the batch's `app` copied into each step).
    pub(super) fn with(mut self, k: &str, v: Value) -> Self {
        self.0.entry(k).or_insert(v);
        self
    }

    pub(super) fn get(&self, k: &str) -> Option<&Value> {
        self.0.get(k)
    }
}
