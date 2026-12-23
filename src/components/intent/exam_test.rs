//! The exam's `department` layer: which department the reader sends each banked prompt to, on the packs alone (empty
//! vocabulary, no catalog) and what the bank's train questions teach (each asked without its own example), written as a results file for `kun/.claude/scripts/exam.mjs grade`. Measures; tunes nothing.
//!
//! `KUN_EXAM_ROOT=<kun root> KUN_EXAM_OUT=<file> cargo test --manifest-path machine/Cargo.toml exam_department -- --ignored --nocapture`
//! (`pnpm exam` does it). Without both variables the test returns at once.

use serde_json::{Value, json};

use std::{fs, path::Path};

use super::{
    index::load_packs,
    read::{Engine, GateInput},
};
use crate::{gate::{self, vocab::Vocab}, pack};

/// The banks under `<root>/departments/*/bank.jsonl`, `_shared` first; a line that is not JSON is skipped.
fn banks(root: &Path) -> Vec<Value> {
    let dir = root.join("departments");
    let mut names: Vec<String> = fs::read_dir(&dir).into_iter().flatten().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    names.sort_by_key(|n| (n != "_shared", n.clone()));
    names
        .iter()
        .filter_map(|n| fs::read_to_string(dir.join(n).join("bank.jsonl")).ok())
        .flat_map(|t| t.lines().filter_map(|l| serde_json::from_str::<Value>(l).ok()).collect::<Vec<_>>())
        .filter(|q| q["id"].is_string() && q["prompt"].is_string())
        .collect()
}

/// The department a question expects: its formula's first segment, else its own `dept` (null: nothing should be picked).
fn expected(q: &Value) -> Option<String> {
    match q["formula"].as_str() {
        Some(f) => f.split('.').next().map(str::to_owned),
        None => q["dept"].as_str().map(str::to_owned),
    }
}

#[test]
#[ignore = "reads a kun snapshot named by KUN_EXAM_ROOT and writes KUN_EXAM_OUT"]
fn exam_department() {
    let (Ok(root), Ok(out)) = (std::env::var("KUN_EXAM_ROOT"), std::env::var("KUN_EXAM_OUT")) else { return };
    let root = Path::new(&root);
    let all = pack::departments_in(root);
    let (packs, _) = load_packs(root, &all);
    let categories = gate::categories_in(root).unwrap_or_else(|_| json!({ "categories": [] }));
    let engine = Engine::new(&packs, &categories, &[]).learn_from(root);
    let vocab = engine.fold_vocab(&Vocab::default());
    let qs = banks(root);
    let (mut picked, mut right) = (0, 0);
    let results: Vec<Value> = qs
        .iter()
        .map(|q| {
            let text = q["prompt"].as_str().unwrap_or_default();
            // The way the labelled tests call the reader: typed, the tech department selected, no repo.
            let want = expected(q);
            // A train question taught the engine, so it is asked as if it had not.
            let without = want.as_deref().filter(|_| q["split"] == "train");
            let g = engine.run_gate_without(&vocab, &GateInput { raw: text, source: "typed", selected_dept: "tech", repo: None, hidden: &[] }, without);
            picked += usize::from(g.dept.is_some());
            right += usize::from(g.dept.is_some() && g.dept == want);
            json!({ "id": q["id"], "layer": "department", "expected": want, "got": g.dept, "pass": g.dept == want, "why": g.why, "score": g.score, "margin": g.margin, "scores": g.scores, "kind": q["kind"], "split": q["split"] })
        })
        .collect();
    let meta = json!({ "router": "machine.intent (packs alone)", "ran": results.len(), "root": root, "questions": qs.len(), "picked": picked, "right": right, "departments": all });
    fs::write(out, json!({ "meta": meta, "results": results }).to_string()).unwrap();
    eprintln!("exam department: {} questions, {picked} picked, {right} right", qs.len());
}

/// The department for each bank question asked where it belongs and from two other departments, as the app reads it (the
/// department on the screen counts). `KUN_EXAM_HOME_OUT` gets every answer with its reasons.
#[test]
#[ignore = "reads a kun snapshot named by KUN_EXAM_ROOT"]
fn exam_home() {
    let Ok(root) = std::env::var("KUN_EXAM_ROOT") else { return };
    let root = Path::new(&root);
    let all = pack::departments_in(root);
    let (packs, _) = load_packs(root, &all);
    let categories = gate::categories_in(root).unwrap_or_else(|_| json!({ "categories": [] }));
    let engine = Engine::new(&packs, &categories, &[]).learn_from(root);
    let vocab = engine.fold_vocab(&Vocab::default());
    let mut rows = Vec::new();
    for q in &banks(root) {
        let Some(want) = expected(q) else { continue };
        let Some(at) = all.iter().position(|d| *d == want) else { continue };
        let without = (q["split"] == "train").then_some(want.as_str());
        for step in [0, 1, 4] {
            let home = &all[(at + step) % all.len()];
            let g = engine.run_gate_without(&vocab, &GateInput { raw: q["prompt"].as_str().unwrap_or_default(), source: "typed", selected_dept: home, repo: None, hidden: &[] }, without);
            rows.push(json!({ "id": q["id"], "split": q["split"], "own": step == 0, "home": home, "want": want, "dept": g.dept, "used": g.used_dept, "why": g.why, "formula": g.formula }));
        }
    }
    for split in ["train", "holdout"] {
        for own in [true, false] {
            let of: Vec<_> = rows.iter().filter(|r| r["split"] == split && r["own"] == own).collect();
            eprintln!("{split} own={own}: {} of {} right", of.iter().filter(|r| r["used"] == r["want"]).count(), of.len());
        }
    }
    if let Ok(out) = std::env::var("KUN_EXAM_HOME_OUT") {
        fs::write(out, json!(rows).to_string()).unwrap();
    }
}
