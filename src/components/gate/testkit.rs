//! What the tests of the prompt builders share: the page's fixtures, and the live types built from their JSON.

use std::sync::LazyLock;

use serde_json::Value;

use crate::intent::{
    fold::Fix,
    read::{Gate, Missing, Scores, TaskCategory, TaskDepartment, TaskFormula, TaskRepo, TaskSource, TaskSpec},
};

pub(crate) fn json(text: &str) -> Value {
    serde_json::from_str(text).expect("a fixture is JSON")
}

/// The reader's recorded answers: every case has the gate and the task Rust made of its text.
pub(crate) static PARITY: LazyLock<Value> = LazyLock::new(|| json(include_str!("../intent/parity.fixture.json")));
/// The eight real packs, as the page loads them.
pub(crate) static PACKS: LazyLock<Value> = LazyLock::new(|| json(include_str!("packs.fixture.json")));
pub(crate) static CATEGORIES: LazyLock<Value> = LazyLock::new(|| json(include_str!("categories.fixture.json")));
/// Kun's intent lanes (a copy of departments/_shared/intents.json) with the engine lanes they name.
pub(crate) static LANES: LazyLock<crate::gate::lanes::LaneTable> = LazyLock::new(|| {
    let engine = crate::pack::parse_lanes(
        r#"{"lanes":{"research":{"model":"sonnet","effort":"low"},"crm":{"model":"sonnet","effort":"medium"},"judge":{"model":"opus","effort":"high"},"work":{"model":"opus","effort":"medium"}}}"#,
    );
    crate::gate::lanes::LaneTable::parse(&json(include_str!("intents.fixture.json")), &engine)
});

fn case_number(v: &Value) -> usize {
    usize::try_from(v.as_u64().expect("a case number")).expect("a small number")
}

/// A gate of the reader's recorded cases, with `over` laid on top.
pub(crate) fn parity_gate(case: &Value) -> Value {
    let mut g = PARITY["cases"][case_number(&case["parity"])]["gate"].clone();
    if let Some(over) = case.get("over").and_then(Value::as_object) {
        for (k, v) in over {
            g[k] = v.clone();
        }
    }
    g
}

/// A task of the reader's recorded cases, or the one the case carries.
pub(crate) fn parity_task(case: &Value) -> Value {
    match case.get("parity") {
        Some(i) => PARITY["cases"][case_number(i)]["task"].clone(),
        None => case["inline"].clone(),
    }
}

fn text(v: &Value) -> String {
    v.as_str().unwrap_or_default().to_owned()
}

fn some(v: &Value) -> Option<String> {
    v.as_str().map(str::to_owned)
}

fn list(v: &Value) -> Vec<String> {
    v.as_array().map(|a| a.iter().map(text).collect()).unwrap_or_default()
}

/// The small closed vocabularies of a task, as the static strings the type holds.
fn fixed(s: &str) -> &'static str {
    ["explicit", "selected", "inferred", "provided", "words", "department", "pack"].into_iter().find(|k| *k == s).unwrap_or_else(|| panic!("unknown task word {s}"))
}

pub(crate) fn gate_of(v: &Value) -> Gate {
    Gate {
        source: text(&v["source"]),
        raw: text(&v["raw"]),
        corrected: text(&v["corrected"]),
        fixes: v["fixes"].as_array().map(|a| a.iter().map(|f| Fix { from: text(&f["from"]), to: text(&f["to"]) }).collect()).unwrap_or_default(),
        dept: some(&v["dept"]),
        used_dept: text(&v["usedDept"]),
        score: v["score"].as_f64().unwrap_or_default(),
        margin: v["margin"].as_f64().unwrap_or_default(),
        why: list(&v["why"]),
        route: some(&v["route"]),
        mode: some(&v["mode"]),
        agent: some(&v["agent"]),
        lane: some(&v["lane"]),
        skills: list(&v["skills"]),
        repo: some(&v["repo"]),
        work_repo: some(&v["workRepo"]),
        repo_named: some(&v["repoNamed"]),
        formula: some(&v["formula"]),
        sub: some(&v["sub"]),
        loose: v["loose"].as_bool().unwrap_or_default(),
        act: v["act"].as_bool().unwrap_or_default(),
        scores: Scores(v["scores"].as_object().map(|m| m.iter().map(|(k, n)| (k.clone(), n.as_f64().unwrap_or_default())).collect()).unwrap_or_default()),
    }
}

pub(crate) fn task_of(v: &Value) -> TaskSpec {
    TaskSpec {
        version: 1,
        id: text(&v["id"]),
        original: text(&v["original"]),
        corrected: text(&v["corrected"]),
        refined: some(&v["refined"]),
        sources: v["sources"].as_array().map(|a| a.iter().map(|s| TaskSource { kind: text(&s["kind"]), value: some(&s["value"]), authority: fixed(s["authority"].as_str().unwrap_or("explicit")) }).collect()).unwrap_or_default(),
        department: TaskDepartment { id: text(&v["department"]["id"]), sub: some(&v["department"]["sub"]), by: fixed(v["department"]["by"].as_str().unwrap_or("selected")) },
        repo: TaskRepo { working: some(&v["repo"]["working"]), named: some(&v["repo"]["named"]), mismatch: v["repo"]["mismatch"].as_bool().unwrap_or_default() },
        category: v["category"].as_object().map(|c| TaskCategory { id: text(&c["id"]), version: c["version"].as_f64().unwrap_or(1.0) }),
        formula: TaskFormula { id: some(&v["formula"]["id"]), by: fixed(v["formula"]["by"].as_str().unwrap_or("pack")) },
        assumptions: list(&v["assumptions"]),
        missing: v["missing"].as_array().map(|a| a.iter().map(|m| Missing { id: text(&m["id"]), label: text(&m["label"]) }).collect()).unwrap_or_default(),
        act: v["act"].as_bool().unwrap_or_default(),
    }
}

/// The same JSON, numbers compared as numbers (the page's `1` is Rust's `1.0`).
pub(crate) fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => x.as_f64() == y.as_f64(),
        (Value::Array(x), Value::Array(y)) => x.len() == y.len() && x.iter().zip(y).all(|(p, q)| same(p, q)),
        (Value::Object(x), Value::Object(y)) => x.len() == y.len() && x.iter().all(|(k, p)| y.get(k).is_some_and(|q| same(p, q))),
        _ => a == b,
    }
}

/// The pack of this department in the page's fixture.
pub(crate) fn pack_json(dept: &str) -> Value {
    PACKS.as_array().and_then(|a| a.iter().find(|p| p["department"] == dept)).cloned().unwrap_or(Value::Null)
}

/// A pack of the fixture as the live type holds it (what `prepare` hands back as `pack`).
pub(crate) fn gate_pack(dept: &str) -> crate::gate::types::GatePack {
    use crate::{
        gate::types::{GateFormula, GatePack, Triggers},
        pack::{DataClass, Formula, Keywords, PackInfo, Route},
    };
    let p = pack_json(dept);
    let strs = |v: &Value| list(v);
    let opt = |v: &Value| some(v);
    let info = PackInfo {
        department: text(&p["department"]),
        title_ar: dept.to_owned(),
        title_en: dept.to_owned(),
        default_driver: None,
        quick_actions: Vec::new(),
        formula: p["formula"].as_object().map(|f| Formula { ar: text(&f["ar"]), en: text(&f["en"]) }),
        lead: opt(&p["lead"]),
        line: None,
        guard: None,
        keywords: Keywords { en: strs(&p["keywords"]["en"]), ar: strs(&p["keywords"]["ar"]) },
        constraints: strs(&p["constraints"]),
        gather: Vec::new(),
        routes: p["routes"]
            .as_array()
            .unwrap()
            .iter()
            .map(|r| Route {
                id: text(&r["id"]),
                label_ar: String::new(),
                label_en: String::new(),
                description_ar: String::new(),
                description_en: String::new(),
                icon: None,
                mode: text(&r["mode"]),
                lane: opt(&r["lane"]),
                model: opt(&r["model"]),
                effort: opt(&r["effort"]),
                agent: opt(&r["agent"]),
                suffix: text(&r["suffix"]),
            })
            .collect(),
        default_route: opt(&p["default_route"]),
        data: DataClass::Own,
        records: DataClass::Own,
    };
    GatePack {
        info,
        items: strs(&p["items"]),
        repos: strs(&p["repos"]),
        formulas: p["formulas"]
            .as_array()
            .unwrap()
            .iter()
            .map(|f| GateFormula { id: text(&f["id"]), route: opt(&f["route"]), triggers: Triggers { en: strs(&f["triggers"]["en"]), ar: strs(&f["triggers"]["ar"]) }, body: text(&f["body"]) })
            .collect(),
        sub_rules: Vec::new(),
    }
}

/// `GATE_BLESS=<dir>` makes a golden test write what Rust answers now, one `out` per line in case order, to
/// `<dir>/<name>.jsonl` and skip its asserts; `scripts/intent-bless.mjs --gate <name> <file>` folds that back into
/// `<name>.fixture.json`. For a deliberate pack change only: read every failure first, a blessed bug becomes the truth.
pub(crate) struct Bless {
    name: &'static str,
    dir: Option<String>,
    outs: Vec<String>,
}

impl Bless {
    pub(crate) fn new(name: &'static str) -> Self {
        Self { name, dir: std::env::var("GATE_BLESS").ok(), outs: Vec::new() }
    }

    /// Records `out` when blessing (null when `same` says the golden still holds, so that case keeps its bytes);
    /// true means the caller skips its asserts.
    pub(crate) fn keep(&mut self, out: Value, same: bool) -> bool {
        if self.dir.is_some() {
            self.outs.push(if same { Value::Null } else { out }.to_string());
        }
        self.dir.is_some()
    }

    pub(crate) fn write(self) {
        if let Some(dir) = self.dir {
            std::fs::write(format!("{dir}/{}.jsonl", self.name), self.outs.join("\n")).unwrap();
        }
    }
}
