#![allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right

use serde_json::{Value, json};

use std::{collections::HashMap, fs, path::Path, time::Instant};

use super::{
    Index, OptionsRequest, Request,
    fold::{self, FoldedDict, tokenize},
    options::{self, Sources, Warm},
    read::{Engine, GateInput, Pack, SkillItem, TaskInput},
    slots::{self, Kind, Pick},
};
use crate::gate::vocab::Vocab;

const FIXTURE: &str = include_str!("parity.fixture.json");
const PACKS: &str = include_str!("../gate/packs.fixture.json");
const CATEGORIES: &str = include_str!("../gate/categories.fixture.json");

/// Equal as JSON, except that 3 and 3.0 are the same number. Returns where the first difference is.
fn diff(left: &Value, right: &Value, path: &str) -> Option<String> {
    match (left, right) {
        (Value::Number(l), Value::Number(r)) => (l.as_f64() != r.as_f64()).then(|| format!("{path}: {l} != {r}")),
        (Value::Array(l), Value::Array(r)) => {
            if l.len() != r.len() {
                return Some(format!("{path}: length {} != {}", l.len(), r.len()));
            }
            l.iter().zip(r).enumerate().find_map(|(i, (a, b))| diff(a, b, &format!("{path}[{i}]")))
        }
        (Value::Object(l), Value::Object(r)) => {
            for key in l.keys().chain(r.keys()) {
                match (l.get(key), r.get(key)) {
                    (Some(a), Some(b)) => {
                        if let Some(found) = diff(a, b, &format!("{path}.{key}")) {
                            return Some(found);
                        }
                    }
                    _ => return Some(format!("{path}.{key}: present on one side only")),
                }
            }
            None
        }
        _ => (left != right).then(|| format!("{path}: {left} != {right}")),
    }
}

#[test]
fn numbers_compare_as_numbers() {
    assert!(diff(&json!({"a": 3}), &serde_json::from_str("{\"a\": 3.0}").unwrap(), "").is_none());
    assert!(diff(&json!({"a": 3}), &json!({"a": null}), "").is_some());
    assert!(diff(&json!({"a": 3}), &json!({}), "").is_some(), "absent is not null");
}

fn load() -> (Engine, Value) {
    let f: Value = serde_json::from_str(FIXTURE).unwrap();
    let packs: Vec<Pack> = serde_json::from_str(PACKS).unwrap();
    let cats: Value = serde_json::from_str(CATEGORIES).unwrap();
    let catalog: Vec<SkillItem> = serde_json::from_value(f["catalog"].clone()).unwrap();
    (Engine::new(&packs, &cats, &catalog), f)
}

#[test]
fn every_recorded_case_is_equal() {
    let (engine, f) = load();
    let vocab: Vocab = serde_json::from_value(f["vocab"].clone()).unwrap();
    let learned = engine.fold_vocab(&vocab);
    let empty = engine.fold_vocab(&Vocab::default());
    let dict = FoldedDict::new(&vocab.dictionary);
    let cases = f["cases"].as_array().unwrap();
    let strs = |v: &Value| v.as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_owned()).collect::<Vec<_>>();
    let mut bad: Vec<String> = Vec::new();
    // INTENT_BLESS=<file> writes what Rust answers now, one case per line, for scripts/intent-bless.mjs to fold back in
    // after a deliberate pack change (the fixture is a golden: bless only when every DIFF is the change you meant).
    let mut blessed: Vec<String> = Vec::new();
    for c in cases {
        let i = &c["in"];
        let raw = i["raw"].as_str().unwrap();
        let hidden = strs(&i["hidden"]);
        let attachments = strs(&i["attachments"]);
        let dept = i["selectedDept"].as_str().unwrap();
        let gate = engine.run_gate(
            if i["learned"].as_bool().unwrap() { &learned } else { &empty },
            &GateInput { raw, source: i["source"].as_str().unwrap(), selected_dept: dept, repo: i["repo"].as_str(), hidden: &hidden },
        );
        let task = engine.build_task(&gate, &TaskInput { id: "case", refined: None, selected_dept: dept, attachments: &attachments, rewritten_by: None });
        let got = json!({
            "gate": gate, "task": task, "tokens": tokenize(raw),
            "correct": fold::correct(raw, &dict), "skills": engine.match_skills(raw, dept, &hidden),
        });
        for k in ["gate", "task", "tokens", "correct", "skills"] {
            if let Some(d) = diff(&got[k], &c[k], k) {
                bad.push(format!("{raw:?} [{k}] {d}"));
            }
        }
        blessed.push(json!({ "in": i, "got": got }).to_string());
    }
    if let Ok(out) = std::env::var("INTENT_BLESS") {
        fs::write(out, blessed.join("\n")).unwrap();
        return;
    }
    for b in bad.iter().take(12) {
        eprintln!("DIFF {b}");
    }
    assert!(bad.is_empty(), "{} differences in {} cases", bad.len(), cases.len());
    eprintln!("parity: {} cases equal", cases.len());
}

// ---- where JavaScript and Rust differ ----------------------------------------------------------------

#[test]
fn offsets_and_lengths_are_utf16() {
    let t = tokenize("fix 🎬 the 𝒜dd page");
    let spans: Vec<(&str, usize, usize)> = t.iter().map(|x| (x.norm.as_str(), x.start, x.end)).collect();
    // The emoji is two units and the math letter two (so 𝒜dd is four): the page counts them so.
    assert_eq!(spans, [("fix", 0, 3), ("the", 7, 10), ("𝒜dd", 11, 15), ("page", 16, 20)]);
    assert_eq!(fold::utf16_len("𝒜"), 2);
}

#[test]
fn word_characters_include_marks_and_other_digits() {
    assert_eq!(tokenize("أضِفْ زِرًّا").len(), 2, "diacritics are marks, part of the word");
    assert_eq!(tokenize("قيمة ٣٠٠ طالب").len(), 3, "Arabic-Indic digits are numbers");
    assert!(tokenize("الفيـــديو").iter().all(|t| t.norm == "فيديو"), "tatweel is dropped, the article too");
}

#[test]
fn nfc_joins_a_letter_and_its_accent() {
    assert_eq!(fold::norm_word("cafe\u{301}"), fold::norm_word("caf\u{e9}"));
    assert_eq!(fold::norm_word("İ").chars().count(), 2, "lowercasing İ gives i and a combining dot, as the page does");
}

#[test]
fn rounding_goes_up_on_halves_also_below_zero() {
    assert!((fold::js_round(2.5) - 3.0).abs() < f64::EPSILON);
    assert!((fold::js_round(-2.5) + 2.0).abs() < f64::EPSILON, "Math.round(-2.5) is -2, not -3");
    assert!((fold::js_round(-0.4)).abs() < f64::EPSILON);
    assert!((fold::js_round(0.499_999_999_999_999_94)).abs() < f64::EPSILON, "just under a half stays down");
}

#[test]
fn strings_compare_by_utf16_unit() {
    use std::cmp::Ordering::Less;
    // U+FF5E is above U+D83D in UTF-16 (the page) and below U+1F600 in UTF-8 (a byte compare).
    assert_eq!(fold::cmp16("😀", "\u{ff5e}"), Less);
    assert!("\u{ff5e}" < "😀");
}

#[test]
fn white_space_is_the_pages() {
    assert_eq!(fold::js_trim("\u{feff} a \u{a0}"), "a");
    assert_eq!(fold::js_trim("\u{85}a"), "\u{85}a", "NEL is not white space to the page");
    assert_eq!(fold::js_words(" a\tb\u{2028}c ").count(), 3);
}

// ---- a small world to read in ----------------------------------------------------------------------

const TECH_FIX: &str = r#"---
{
  "id": "tech.web.fix",
  "label": { "en": "Fix a broken page", "ar": "أصلح صفحة معطلة" },
  "route": "plan",
  "slots": {
    "repo": { "context": "repo", "default": "hogwarts" },
    "page": { "ask": "the page or route that breaks", "q": { "en": "Which page?", "ar": "أي صفحة؟" } },
    "symptom": { "ask": "what fails and how it shows" },
    "today": { "context": "today" }
  },
  "triggers": { "en": ["fix the page"], "ar": ["أصلح الصفحة"] }
}
---

## Task
Fix {{page}}.
"#;

const SALES_QUOTE: &str = r#"---
{
  "id": "sales.quote.school",
  "route": "do",
  "slots": {
    "students": { "ask": "the number of students", "q": { "en": "How many students?", "ar": "كم طالبا؟" } },
    "market": { "choice": ["sa", "ae", "eg"], "choice_ar": ["السعودية", "الإمارات", "مصر"], "default": "sa", "q": { "en": "Which market?", "ar": "أي سوق؟" } },
    "market_name": { "json": "content/media/markets.json", "path": "{{market}}.name.en" },
    "record_id": { "ask": "the CRM record id of the school" },
    "contact": { "ask": "who the offer goes to" },
    "minimum": { "mul": ["price", "students"] },
    "repo": { "context": "repo", "default": "hogwarts" }
  },
  "triggers": { "en": ["quote a school"], "ar": ["عرض سعر لمدرسة"] }
}
---

## Task
Quote.
"#;

fn packs() -> Vec<Pack> {
    serde_json::from_value(json!([
        {
            "department": "tech",
            "keywords": { "en": ["page", "fix", "bug", "button", "login"], "ar": ["صفحة", "زر"] },
            "items": [], "repos": ["hogwarts", "machine"],
            "routes": [{ "id": "plan", "mode": "plan", "lane": "judge", "agent": "tech" }],
            "default_route": "plan", "lead": "tech",
            "formulas": [{ "id": "tech.web.fix", "route": "plan", "triggers": { "en": ["fix the page"], "ar": ["أصلح الصفحة"] } }],
            "sub_rules": []
        },
        {
            "department": "sales",
            "keywords": { "en": ["quote", "school", "price"], "ar": ["مدرسة", "سعر"] },
            "items": [], "repos": ["hogwarts"],
            "routes": [{ "id": "do", "mode": "auto", "lane": "work", "agent": "sales" }],
            "default_route": "do", "lead": "sales",
            "formulas": [{ "id": "sales.quote.school", "route": "do", "triggers": { "en": ["quote a school"], "ar": ["عرض سعر لمدرسة"] } }],
            "sub_rules": []
        }
    ]))
    .unwrap()
}

fn categories() -> Value {
    json!({
        "version": 1, "fallback": "general",
        "categories": [
            { "id": "implementation", "version": 2, "triggers": { "en": ["add a button", "implement"], "ar": ["أضف زر"] },
              "requires": [{ "id": "where", "label": { "en": "where it goes", "ar": "أين يوضع" }, "context": "repo",
                             "any": { "en": ["page", "file"], "ar": ["صفحة", "ملف"] } }] },
            { "id": "debugging", "version": 2, "triggers": { "en": ["fix the page", "bug"], "ar": [] },
              "requires": [{ "id": "symptom", "label": { "en": "what fails", "ar": "ما الذي يفشل" }, "any": { "en": ["error", "fails", "blank"], "ar": ["خطأ"] } }] },
            { "id": "content", "version": 1, "triggers": { "en": ["write a post"], "ar": [] },
              "requires": [{ "id": "audience", "label": { "en": "who for", "ar": "لمن" }, "any": { "en": ["parents"], "ar": [] },
                             "options": { "en": ["for parents", "on Facebook", "on WhatsApp", "on Instagram"], "ar": ["لأولياء الأمور", "على فيسبوك", "على واتساب", "على إنستغرام"] } }] },
            { "id": "general", "version": 1, "triggers": { "en": [], "ar": [] }, "requires": [] }
        ]
    })
}

fn index_in(dir: &Path, departments: &[&str]) -> Index {
    for (dept, file, body) in [("tech", "tech.web.fix.md", TECH_FIX), ("sales", "sales.quote.school.md", SALES_QUOTE)] {
        let d = dir.join("departments").join(dept).join("formulas");
        fs::create_dir_all(&d).unwrap();
        fs::write(d.join(file), body).unwrap();
    }
    let engine = Engine::new(&packs(), &categories(), &[]);
    let vocab = engine.fold_vocab(&Vocab::default());
    let formulas: HashMap<_, _> = ["tech", "sales"].iter().map(|d| ((*d).to_owned(), slots::formula_slots_in(dir, d))).collect();
    Index::new(engine, vocab, formulas, departments.iter().map(|d| (*d).to_owned()).collect())
}

fn req(text: &str) -> Request {
    Request { text: text.into(), source: "typed".into(), selected_dept: "tech".into(), id: "t".into(), ..Request::default() }
}

fn pick(slot: &str, value: &str) -> Pick {
    Pick { slot: slot.into(), value: value.into() }
}

fn next_id(r: &Request, idx: &Index) -> Option<String> {
    idx.read(r).unwrap().outcome.next.map(|n| n.id)
}

#[test]
fn slots_are_read_in_the_order_written() {
    let (id, f) = slots::parse_slots(SALES_QUOTE).unwrap();
    assert_eq!(id, "sales.quote.school");
    let got: Vec<(&str, bool)> = f.slots.iter().map(|s| (s.id.as_str(), s.required)).collect();
    // `serde_json` sorts keys: written order is students, market, contact; a record id is never asked. Computed and context slots are not slots to ask.
    assert_eq!(got, [("students", true), ("market", false), ("contact", true)]);
    assert_eq!(f.repo.as_deref(), Some("hogwarts"));
    assert_eq!(f.slots[0].label.ar, "كم طالبا؟");
    assert_eq!(f.slots[2].label.en, "who the offer goes to", "no q: the ask is the label");
    assert_eq!(f.slots[1].choices.len(), 3);
    assert!(slots::parse_slots("not a formula").is_none());
}

#[test]
fn required_slots_come_before_optional_ones_then_ready() {
    let dir = tempfile::tempdir().unwrap();
    let idx = index_in(dir.path(), &["sales"]);
    let mut r = req("quote a school for 250 students");
    r.selected_dept = "sales".into();
    // The words after the phrase answer the first free-text slot, and only that one.
    let a = idx.read(&r).unwrap();
    assert_eq!((a.outcome.filled.as_slice(), a.outcome.next.as_ref().unwrap().id.as_str()), (["students".to_owned()].as_slice(), "contact"));
    r.text = "quote a school".into();
    let a = idx.read(&r).unwrap();
    assert_eq!(a.gate.formula.as_deref(), Some("sales.quote.school"));
    assert_eq!(a.outcome.next.as_ref().unwrap().id, "students", "free text has no word test: still open");
    assert!(!a.outcome.ready);
    // Passed over: the next one is asked, and the request is still not ready.
    r.skipped = vec!["students".into()];
    let a = idx.read(&r).unwrap();
    assert_eq!(a.outcome.next.as_ref().unwrap().id, "contact");
    assert!(!a.outcome.ready && a.outcome.filled.is_empty());
    r.skipped.clear();
    r.text = "quote a school for 250 students".into();
    r.picks = vec![pick("students", "250")];
    let a = idx.read(&r).unwrap();
    assert_eq!(a.outcome.next.as_ref().unwrap().id, "contact", "required first, even though market is written before it");
    assert!(a.outcome.next.as_ref().unwrap().required);
    r.picks.push(pick("contact", "250"));
    let a = idx.read(&r).unwrap();
    let n = a.outcome.next.as_ref().unwrap();
    assert_eq!((n.id.as_str(), n.required, n.kind), ("market", false, "choice"));
    assert!(a.outcome.ready, "only an optional slot is open");
    assert_eq!(a.outcome.filled, ["students", "contact"]);
    // A value of the choice, said in the text, fills it.
    r.text = "quote a school for 250 students in ae".into();
    let a = idx.read(&r).unwrap();
    assert!(a.outcome.next.is_none() && a.outcome.ready);
    assert_eq!(a.outcome.filled.len(), 3);
    r.text = "quote a school for 250 students في الإمارات".into();
    assert!(idx.read(&r).unwrap().outcome.next.is_none(), "an Arabic label of the choice fills it too");
}

#[test]
fn a_pick_counts_only_while_its_words_are_in_the_text() {
    let dir = tempfile::tempdir().unwrap();
    let idx = index_in(dir.path(), &["tech"]);
    let mut r = req("add a button");
    let a = idx.read(&r).unwrap();
    assert_eq!(a.task.category.as_ref().unwrap().id, "implementation");
    assert_eq!(a.outcome.next.as_ref().unwrap().id, "where");
    assert_eq!(a.task.missing.len(), 1);
    // Picked, and its words typed.
    r.text = "add a button in mkan".into();
    r.picks = vec![pick("where", "mkan")];
    let a = idx.read(&r).unwrap();
    assert!(a.outcome.next.is_none() && a.outcome.ready);
    assert_eq!(a.outcome.filled, ["where"]);
    assert!(a.task.missing.is_empty(), "a pick removes the slot from the task's missing list");
    // The words deleted: the slot is open again, and the task misses it again.
    r.text = "add a button".into();
    let a = idx.read(&r).unwrap();
    assert_eq!(a.outcome.next.as_ref().unwrap().id, "where");
    assert!(!a.outcome.ready && a.task.missing.len() == 1);
    // A pick for another slot, or one with no words, fills nothing.
    r.text = "add a button in mkan".into();
    r.picks = vec![pick("symptom", "mkan"), pick("where", "  "), pick("where", "")];
    assert_eq!(next_id(&r, &idx).as_deref(), Some("where"));
    // The pick's words may differ in case and article.
    r.picks = vec![pick("where", "MKan")];
    assert!(idx.read(&r).unwrap().outcome.ready);
    // The repo selected in the chat fills `where` with no pick.
    r.text = "add a button".into();
    r.picks.clear();
    r.repo = Some("machine".into());
    assert!(idx.read(&r).unwrap().outcome.ready);
}

#[test]
fn words_past_the_phrase_and_the_picks_answer_the_free_text() {
    let dir = tempfile::tempdir().unwrap();
    let idx = index_in(dir.path(), &["tech"]);
    let a = idx.read(&req("fix the page")).unwrap();
    assert_eq!(a.gate.formula.as_deref(), Some("tech.web.fix"));
    // "page" is a word of the debugging category's symptom test, but here it is the formula's own phrase.
    assert!(a.outcome.filled.is_empty());
    assert_eq!(a.outcome.next.as_ref().unwrap().id, "page");
    assert_eq!(a.outcome.next.as_ref().unwrap().kind, "page");
    let a = idx.read(&req("fix the page, it shows a blank error")).unwrap();
    assert_eq!(a.outcome.filled, ["symptom"]);
    assert_eq!(a.outcome.next.as_ref().unwrap().id, "page");
    // The picked page and its "in" say nothing about the symptom.
    let mut r = req("fix the page in /admission");
    r.picks = vec![pick("page", "/admission")];
    assert_eq!(next_id(&r, &idx).as_deref(), Some("symptom"));
    r.text = "fix the page in /admission, it fails".into();
    let a = idx.read(&r).unwrap();
    assert!(a.outcome.ready && a.outcome.next.is_none());
}

#[test]
fn a_figure_in_the_text_answers_the_slot_that_asks_for_one() {
    let dir = tempfile::tempdir().unwrap();
    let idx = index_in(dir.path(), &["tech", "sales"]);
    assert_eq!(next_id(&req("quote a school"), &idx).as_deref(), Some("students"));
    for text in ["quote a school with 300 students", "300 students, quote a school", "عرض سعر لمدرسة، ٣٠٠ طالب"] {
        assert!(idx.read(&req(text)).unwrap().outcome.filled.contains(&"students".to_owned()), "{text}");
    }
    // A code that carries digits is no figure.
    assert_eq!(next_id(&req("quote a school K7510"), &idx).as_deref(), Some("students"));
}

#[test]
fn the_category_is_used_when_no_formula_matches() {
    let dir = tempfile::tempdir().unwrap();
    let idx = index_in(dir.path(), &["tech"]);
    let a = idx.read(&req("write a post")).unwrap();
    assert!(a.gate.formula.is_none());
    let ids: Vec<&str> = a.task.missing.iter().map(|m| m.id.as_str()).collect();
    assert_eq!(ids, ["audience"], "the same result as the task's missing list");
    assert_eq!(a.outcome.next.as_ref().unwrap().kind, "list");
    assert_eq!(a.outcome.next.as_ref().unwrap().label.ar, "لمن");
}

#[test]
fn the_task_carries_refined_and_who_rewrote() {
    let dir = tempfile::tempdir().unwrap();
    let idx = index_in(dir.path(), &["tech"]);
    let mut r = req("fix the page");
    r.refined = Some("Fix the page.".into());
    r.rewritten_by = Some("front".into());
    let t = idx.read(&r).unwrap().task;
    assert_eq!(t.refined.as_deref(), Some("Fix the page."));
    assert!(t.assumptions.iter().any(|a| a.contains("front layer")));
    assert!(t.sources.iter().any(|s| s.kind == "brief"));
}

#[test]
fn a_rejected_fix_is_dropped_from_the_dictionary() {
    let dir = tempfile::tempdir().unwrap();
    let mut idx = index_in(dir.path(), &["tech"]);
    let v = Vocab { dictionary: [("logn".to_owned(), "login".to_owned())].into(), ..Vocab::default() };
    idx.vocab = idx.engine.fold_vocab(&v);
    let mut r = req("fix the logn bug");
    assert_eq!(idx.read(&r).unwrap().gate.corrected, "fix the login bug");
    r.rejected = vec!["logn→login".into()];
    assert_eq!(idx.read(&r).unwrap().gate.corrected, "fix the logn bug");
    // A dictionary key written with capitals is matched by its lowercase pair too.
    idx.vocab = idx.engine.fold_vocab(&Vocab { dictionary: [("Logn".to_owned(), "Login".to_owned())].into(), ..Vocab::default() });
    assert_eq!(idx.read(&r).unwrap().gate.corrected, "fix the logn bug");
    r.rejected = vec!["nothing→else".into()];
    assert_eq!(idx.read(&r).unwrap().gate.corrected, "fix the Login bug");
}

#[test]
fn inputs_are_checked_here_too() {
    let dir = tempfile::tempdir().unwrap();
    let idx = index_in(dir.path(), &["tech"]);
    assert!(idx.read(&req(&"a ".repeat(60_000))).is_err());
    let mut r = req("x");
    r.picks = vec![pick("a", "b"); 65];
    assert!(idx.read(&r).is_err());
    r.picks.clear();
    r.hidden = vec!["h".into(); 2001];
    assert!(idx.read(&r).is_err());
}

// ---- options -------------------------------------------------------------------------------------------

fn opts(idx: &Index, text: &str, slot: &str, src: Sources) -> Vec<options::Opt> {
    let o = OptionsRequest { request: req(text), slot: slot.into() };
    idx.options_with(&o, |_, _| src).unwrap()
}

fn clones() -> Sources {
    Sources { repos: vec!["machine".into(), "kun".into(), "hogwarts".into(), "mkan".into()], pack_repos: vec!["hogwarts".into(), "machine".into()], ..Sources::default() }
}

#[test]
fn places_are_offered_with_the_text_to_append() {
    let dir = tempfile::tempdir().unwrap();
    let idx = index_in(dir.path(), &["tech"]);
    let got = opts(&idx, "add a button", "where", clones());
    let inserts: Vec<&str> = got.iter().map(|o| o.insert.as_str()).collect();
    assert_eq!(inserts, ["in hogwarts", "in machine", "in kun"], "the pack's repos first, then by name, three at most");
    let ar = opts(&idx, "أضف زر", "where", clones());
    assert_eq!(ar[0].insert, "في hogwarts");
    assert_eq!((ar[0].value.as_str(), ar[0].label.as_str()), ("hogwarts", "hogwarts"));
}

#[test]
fn options_follow_what_is_typed() {
    let dir = tempfile::tempdir().unwrap();
    let idx = index_in(dir.path(), &["tech"]);
    // What is already in the text is not offered again.
    let got = opts(&idx, "add a button in hogwarts", "where", clones());
    assert!(got.iter().all(|o| o.value != "hogwarts"));
    // The word being typed ranks its matches first.
    let got = opts(&idx, "add a button for mk", "where", clones());
    assert_eq!(got[0].value, "mkan");
    // A half-typed name is completed, and a lead word already there is not said twice.
    assert_eq!((got[0].insert.as_str(), got[0].replace), ("mkan", 2));
    let got = opts(&idx, "add a button mk", "where", clones());
    assert_eq!((got[0].insert.as_str(), got[0].replace), ("in mkan", 2));
    let got = opts(&idx, "add a button in ", "where", clones());
    assert!(got.iter().all(|o| o.insert == o.value && o.replace == 0));
    let got = opts(&idx, "أضف زر في ", "where", clones());
    assert!(!got.is_empty() && got.iter().all(|o| o.insert == o.value));
    // The same text gives the same options in the same order.
    assert_eq!(opts(&idx, "add a button", "where", clones()), opts(&idx, "add a button", "where", clones()));
}

#[test]
fn pages_of_the_repo_in_play_come_before_other_repos() {
    let dir = tempfile::tempdir().unwrap();
    let idx = index_in(dir.path(), &["tech"]);
    let mut src = clones();
    src.repo = Some("hogwarts".into());
    src.routes = vec!["/admission".into(), "/pricing".into()];
    let got = opts(&idx, "add a button", "where", src.clone());
    assert_eq!(got[0].insert, "in /admission");
    assert!(got.iter().all(|o| o.value != "hogwarts"), "the repo in play is not offered as a place");
    let page = opts(&idx, "fix the page", "page", src);
    assert_eq!(page.iter().map(|o| o.insert.as_str()).collect::<Vec<_>>(), ["in /admission", "in /pricing"]);
}

#[test]
fn schools_choices_and_lists_follow_the_language_of_the_text() {
    let dir = tempfile::tempdir().unwrap();
    let idx = index_in(dir.path(), &["sales"]);
    let src = Sources { schools: vec!["Nile School".into(), "Al-Ibda".into()], ..Sources::default() };
    assert_eq!(opts(&idx, "quote a school", "school", src.clone())[0].insert, "for Nile School");
    assert_eq!(opts(&idx, "عرض سعر لمدرسة", "school", src)[0].insert, "لـ Nile School");
    let en = opts(&idx, "quote a school for 250 students", "market", Sources::default());
    assert_eq!(en.iter().map(|o| o.insert.as_str()).collect::<Vec<_>>(), ["sa", "ae", "eg"], "the bare value, in the formula's order");
    let mut r = req("عرض سعر لمدرسة");
    r.selected_dept = "sales".into();
    let ar = idx.options_with(&OptionsRequest { request: r, slot: "market".into() }, |_, _| Sources::default()).unwrap();
    assert_eq!(ar[0].insert, "السعودية");
    let list = opts(&idx, "write a post", "audience", Sources::default());
    assert_eq!(list.len(), 3);
    assert_eq!(list[0].insert, "for parents");
    assert_eq!(opts(&idx, "write a post", "audience", Sources::default())[1].value, "on Facebook");
    let ar = opts(&idx, "اكتب write a post بالعربية", "audience", Sources::default());
    assert_eq!(ar[0].insert, "لأولياء الأمور");
}

#[test]
fn a_source_that_gives_nothing_gives_no_options_and_no_error() {
    let dir = tempfile::tempdir().unwrap();
    let idx = index_in(dir.path(), &["tech"]);
    for slot in ["where", "page", "school", "symptom", "nope", "market"] {
        assert!(opts(&idx, "fix the page", slot, Sources::default()).is_empty(), "{slot}");
    }
    // The school source is not even asked for a profile without the sales department.
    let o = OptionsRequest { request: req("quote a school"), slot: "school".into() };
    let none = idx.options_with(&o, |a, k| idx.live_sources(a, k)).unwrap();
    assert!(none.is_empty());
}

#[test]
fn an_option_picked_and_appended_fills_its_slot_in_both_languages() {
    let dir = tempfile::tempdir().unwrap();
    let idx = index_in(dir.path(), &["tech", "sales"]);
    // Repositories the pack does not name, so a place counts only because it was picked.
    let mut src = Sources { repos: vec!["mkan".into(), "kun".into()], ..Sources::default() };
    src.schools = vec!["Nile School".into()];
    src.routes = vec!["/pricing".into()];
    let cases: [(&str, &str, &str); 7] = [
        ("add a button", "where", "tech"),
        ("أضف زر", "where", "tech"),
        ("fix the page", "page", "tech"),
        ("أصلح الصفحة", "page", "tech"),
        ("quote a school", "market", "sales"),
        ("عرض سعر لمدرسة", "market", "sales"),
        ("write a post", "audience", "tech"),
    ];
    for (text, slot, dept) in cases {
        let mut r = req(text);
        r.selected_dept = dept.into();
        let got = idx.options_with(&OptionsRequest { request: r.clone(), slot: slot.into() }, |_, _| src.clone()).unwrap();
        assert!(!got.is_empty(), "{text} / {slot}");
        let o = &got[0];
        r.text = format!("{text} {}", o.insert);
        r.picks = vec![pick(slot, &o.value)];
        let a = idx.read(&r).unwrap();
        assert!(a.outcome.filled.iter().any(|f| f == slot), "{text} + {} did not fill {slot}", o.insert);
        assert!(a.outcome.next.as_ref().is_none_or(|n| n.id != slot), "{slot} is offered again after its pick");
    }
}

#[test]
fn routes_are_walked_from_src_app_in_a_temp_dir() {
    let dir = tempfile::tempdir().unwrap();
    let app = dir.path().join("src").join("app");
    for p in [
        "page.tsx",
        "[lang]/page.tsx",
        "[lang]/pricing/page.tsx",
        "[lang]/(marketing)/pricing/page.tsx",
        "[lang]/(marketing)/about/team/page.tsx",
        "[lang]/admission/[id]/page.tsx",
        "[lang]/s/[subdomain]/(school)/attendance/page.tsx",
        "[lang]/@modal/photo/page.tsx",
        "[lang]/_private/page.tsx",
        "[lang]/api/route.ts",
        "node_modules/pkg/page.tsx",
        ".hidden/page.tsx",
        "[lang]/docs/page.mdx",
    ] {
        let f = app.join(p);
        fs::create_dir_all(f.parent().unwrap()).unwrap();
        fs::write(f, "export default function P() { return null }").unwrap();
    }
    assert_eq!(options::walk_routes(dir.path()), ["/", "/attendance", "/pricing", "/about/team"], "shallow first; groups collapse; [id], @slot, _private, node_modules and hidden are not pages");
    assert!(options::walk_routes(&dir.path().join("missing")).is_empty());
}

#[test]
fn a_walk_stops_at_a_fixed_size() {
    let dir = tempfile::tempdir().unwrap();
    for i in 0..2050 {
        let d = dir.path().join("src").join("app").join(format!("p{i:04}"));
        fs::create_dir_all(&d).unwrap();
        fs::write(d.join("page.tsx"), "").unwrap();
    }
    assert_eq!(options::walk_routes(dir.path()).len(), 2000);
}

#[test]
fn the_cache_answers_at_once_and_refills_behind() {
    let cell: &'static Warm<u8, Vec<String>> = Box::leak(Box::new(Warm::new(std::time::Duration::from_mins(1))));
    // Nothing yet: an empty answer now, the fill runs behind.
    assert!(cell.get(&1, || Some(vec!["a".to_owned()])).is_none());
    let mut got = None;
    for _ in 0..200 {
        got = cell.get(&1, || None);
        if got.is_some() {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(10));
    }
    assert_eq!(got, Some(vec!["a".to_owned()]));
    // Another key is another answer; a failing fill gives nothing and breaks nothing.
    assert!(cell.get(&2, || None).is_none());
    std::thread::sleep(std::time::Duration::from_millis(50));
    assert!(cell.get(&2, || None).is_none());
    assert_eq!(cell.get(&1, || None), Some(vec!["a".to_owned()]));
}

#[test]
fn a_request_reads_from_the_pages_json() {
    let r: OptionsRequest = serde_json::from_value(json!({
        "text": "fix the page", "source": "voice", "selectedDept": "tech", "repo": null, "hidden": ["build"],
        "rejected": ["a→b"], "attachments": ["x.tsx"], "picks": [{ "slot": "page", "value": "/a" }],
        "refined": null, "rewrittenBy": null, "id": "i", "slot": "page"
    }))
    .unwrap();
    assert_eq!((r.slot.as_str(), r.request.selected_dept.as_str(), r.request.picks.len()), ("page", "tech", 1));
    let dir = tempfile::tempdir().unwrap();
    let idx = index_in(dir.path(), &["tech"]);
    let v = serde_json::to_value(idx.read(&r.request).unwrap()).unwrap();
    for k in ["gate", "task", "next", "filled", "ready"] {
        assert!(v.get(k).is_some(), "{k}");
    }
    assert_eq!(v["gate"]["source"], "voice");
    assert_eq!(v["next"]["kind"], "page");
    assert_eq!(v["next"]["label"]["ar"], "أي صفحة؟");
    assert!(matches!(slots::kind_of("where", None, idx.engine.categories()), Kind::Place));
}

// ---- speed ---------------------------------------------------------------------------------------------

#[test]
fn a_four_hundred_character_read_takes() {
    // The recorded packs, categories, catalog and vocabulary: the size of the real thing.
    let (engine, f) = load();
    let vocab: Vocab = serde_json::from_value(f["vocab"].clone()).unwrap();
    let folded = engine.fold_vocab(&vocab);
    let idx = Index::new(engine, folded, HashMap::new(), vec!["tech".into(), "sales".into()]);
    let base = "please fix the page and the login bug in the hogwarts school quote, it shows a blank error after the button is pressed, do it now. ";
    let mut text = String::new();
    while text.chars().count() < 400 {
        text.push_str(base);
    }
    let text: String = text.chars().take(400).collect();
    let r = req(&text);
    let mut times: Vec<u128> = (0..101)
        .map(|_| {
            let t = Instant::now();
            let out = idx.read(&r).unwrap();
            let micros = t.elapsed().as_micros();
            assert!(out.gate.dept.is_some(), "the text routes: the read did real work");
            micros
        })
        .collect();
    times.sort_unstable();
    eprintln!("intent read, 400 characters, fixture packs, debug build: median {} us, p95 {} us (release target: p95 under 5000 us)", times[50], times[95]);
}

#[test]
fn the_gates_packs_become_the_readers_packs() {
    // The seam the app depends on: `gate::pack_in` → JSON → `Pack`. A mismatch would leave the reader with no packs.
    let kun = tempfile::tempdir().unwrap();
    let dir = kun.path().join("departments/tech");
    fs::create_dir_all(dir.join("formulas")).unwrap();
    fs::write(dir.join("prompt.md"), "tech").unwrap();
    fs::write(
        dir.join("pack.json"),
        json!({"name":"tech","keywords":{"en":["page"],"ar":["صفحة"]},"items":["skill:fix"],"repos":["hogwarts"],"lead":"tech","defaultRoute":"plan",
               "routes":[{"id":"plan","mode":"plan","lane":"judge","agent":"tech"}],
               "subs":[{"name":"web","keywords":{"en":["website"],"ar":[]},"formulas":["tech.web.fix"]}]})
        .to_string(),
    )
    .unwrap();
    fs::write(dir.join("formulas/tech.web.fix.md"), TECH_FIX).unwrap();
    let (packs, formulas) = super::index::load_packs(kun.path(), &["tech".to_owned()]);
    assert_eq!(packs.len(), 1, "the department loaded");
    let p = &packs[0];
    assert_eq!((p.department.as_str(), p.keywords.en.as_slice(), p.keywords.ar.len()), ("tech", ["page".to_owned()].as_slice(), 1));
    assert_eq!((p.routes[0].id.as_str(), p.routes[0].mode.as_deref(), p.routes[0].agent.as_deref()), ("plan", Some("plan"), Some("tech")));
    assert_eq!((p.default_route.as_deref(), p.lead.as_deref(), p.items.as_slice(), p.repos.as_slice()), (Some("plan"), Some("tech"), ["skill:fix".to_owned()].as_slice(), ["hogwarts".to_owned()].as_slice()));
    assert_eq!(p.formulas[0].triggers.en, ["fix the page"]);
    assert_eq!(p.formulas[0].route.as_deref(), Some("plan"));
    assert_eq!(p.sub_rules[0].name, "web");
    assert_eq!(p.sub_rules[0].formulas, ["tech.web.fix"]);
    assert_eq!(formulas["tech"]["tech.web.fix"].slots.len(), 2);
    // Not allowed: left out.
    assert!(super::index::load_packs(kun.path(), &["sales".to_owned()]).0.is_empty());
    // And the reader runs on them.
    let engine = Engine::new(&packs, &categories(), &[]);
    let v = engine.fold_vocab(&Vocab::default());
    let g = engine.run_gate(&v, &GateInput { raw: "fix the page", source: "typed", selected_dept: "sales", repo: None, hidden: &[] });
    assert_eq!((g.dept.as_deref(), g.formula.as_deref(), g.route.as_deref()), (Some("tech"), Some("tech.web.fix"), Some("plan")));
}

// ---- how often the reader is right ---------------------------------------------------------------------

const LABELLED: &str = include_str!("labelled.fixture.json");
const CATEGORY_CASES: &str = include_str!("../gate/categories.cases.json");

/// The department the reader picks for each labelled text, beside the label (None: honestly ambiguous).
fn placed(list: &str, learned: bool) -> Vec<(String, Option<String>, Option<String>)> {
    let (engine, f) = load();
    let vocab: Vocab = if learned { serde_json::from_value(f["vocab"].clone()).unwrap() } else { Vocab::default() };
    let folded = engine.fold_vocab(&vocab);
    let cases: Value = serde_json::from_str(LABELLED).unwrap();
    cases[list]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| {
            let text = c["text"].as_str().unwrap();
            let g = engine.run_gate(&folded, &GateInput { raw: text, source: "typed", selected_dept: "tech", repo: None, hidden: &[] });
            (text.to_owned(), g.dept, c["dept"].as_str().map(str::to_owned))
        })
        .collect()
}

/// Picked, and picked right.
fn score(rows: &[(String, Option<String>, Option<String>)]) -> (usize, usize) {
    let picked: Vec<_> = rows.iter().filter(|r| r.1.is_some()).collect();
    (picked.len(), picked.iter().filter(|r| r.1 == r.2).count())
}

#[test]
fn the_labelled_prompts_go_to_the_department_a_person_would_say() {
    let learned = placed("labelled", true);
    let agree = learned.iter().filter(|r| r.1 == r.2).count();
    assert!(agree * 100 >= learned.len() * 90, "learned: {agree} of {}", learned.len());
    let plain = placed("labelled", false);
    let (picked, right) = score(&plain);
    assert!(picked >= 44 && right * 100 >= picked * 95, "packs alone: {right} right of {picked} picked");
    assert!(plain.iter().all(|r| r.2.is_some() || r.1.is_none()), "an ambiguous text is left to the person");
    let (picked, right) = score(&placed("holdout", false));
    assert!(picked >= 16 && right * 100 >= picked * 90, "holdout: {right} right of {picked} picked");
}

#[test]
fn the_labelled_categories_are_read() {
    let (engine, _) = load();
    let cases: Value = serde_json::from_str(CATEGORY_CASES).unwrap();
    let cases = cases.as_array().unwrap();
    let right = cases
        .iter()
        .filter(|c| {
            let text = fold::Folded::new(c["text"].as_str().unwrap());
            super::read::classify(&text, engine.categories()).is_some_and(|k| Some(k.id.as_str()) == c["category"].as_str())
        })
        .count();
    eprintln!("categories: {right} of {}", cases.len());
    assert!(right * 100 >= cases.len() * 90, "{right} of {}", cases.len());
}

/// What this computer would offer, from its real packs, repositories and catalog:
/// `cargo test --lib intent::tests::live -- --ignored --nocapture`. `INTENT_OUT=<file>` keeps the answers as JSON.
#[test]
#[ignore = "reads this computer's own kun checkout and repositories"]
fn live() {
    let t = Instant::now();
    let idx = Index::from_disk();
    eprintln!("index: {} ms", t.elapsed().as_millis());
    let _ = options::repo_names();
    std::thread::sleep(std::time::Duration::from_millis(500));
    let mut kept = serde_json::Map::new();
    for (text, dept, repo, picks) in [
        ("add a button", "tech", None, vec![]),
        ("add a button in hogwarts", "tech", None, vec![pick("where", "hogwarts")]),
        ("أضف زر", "tech", None, vec![]),
        ("fix the page", "tech", Some("hogwarts"), vec![]),
        ("quote a school", "sales", None, vec![]),
        ("automate the nightly sync", "tech", Some("kun"), vec![]),
        ("write a post about exams", "marketing", None, vec![]),
        ("fix the page atten", "tech", Some("hogwarts"), vec![]),
        ("quote a school with 300 students", "sales", None, vec![]),
        ("fix the page /login", "tech", Some("hogwarts"), vec![pick("page", "/login")]),
    ] {
        let mut r = req(text);
        r.selected_dept = dept.into();
        r.repo = repo.map(str::to_owned);
        r.picks = picks;
        let reading = idx.read(&r).unwrap();
        let slot = reading.outcome.next.as_ref().map(|n| n.id.clone()).unwrap_or_default();
        let ask = OptionsRequest { request: r, slot };
        let mut got = idx.options_with(&ask, |a, k| idx.live_sources(a, k)).unwrap();
        if got.is_empty() {
            std::thread::sleep(std::time::Duration::from_millis(800));
            got = idx.options_with(&ask, |a, k| idx.live_sources(a, k)).unwrap();
        }
        let next = reading.outcome.next.as_ref().map(|n| (n.id.as_str(), n.kind, n.label.en.as_str()));
        eprintln!("{text} [{dept}] formula {:?}, next {next:?}, ready {}\n    {:?}", reading.gate.formula, reading.outcome.ready, got.iter().map(|o| o.insert.as_str()).collect::<Vec<_>>());
        kept.insert(text.to_owned(), json!({ "read": reading, "options": got }));
    }
    if let Ok(out) = std::env::var("INTENT_OUT") {
        fs::write(out, Value::Object(kept).to_string()).unwrap();
    }
}

// ---- questions ------------------------------------------------------------------------------------------

use super::questions::{Question, Questions, QuestionsRequest};

const ASK_ALL: &str = r#"---
{
  "id": "sales.ask.all",
  "route": "do",
  "slots": {
    "school": { "ask": "which school" },
    "page": { "ask": "which page", "q": { "en": "Which page?", "ar": "أي صفحة؟" } },
    "students": { "ask": "how many students", "q": { "en": "How many students?", "ar": "كم طالبا؟" } },
    "audience": { "ask": "who for" },
    "market": { "choice": ["sa", "ae", "eg", "sd", "rw"], "choice_ar": ["السعودية", "الإمارات", "مصر", "السودان", "رواندا"], "default": "sa", "default_by_repo": { "mkan": "rw" }, "q": { "en": "Which market?", "ar": "أي سوق؟" } },
    "tone": { "choice": ["warm", "plain"], "default": "plain" },
    "tone2": { "choice": ["a", "b"] },
    "tone3": { "choice": ["a", "b"] },
    "kept": { "choice": ["x", "y"], "context": "repo" },
    "notes": { "default": "none" },
    "record_id": { "ask": "the record id" }
  },
  "triggers": { "en": ["ask all"], "ar": [] }
}
---
"#;

fn ask_index(dir: &Path) -> Index {
    let d = dir.join("departments").join("sales").join("formulas");
    fs::create_dir_all(&d).unwrap();
    fs::write(d.join("sales.ask.all.md"), ASK_ALL).unwrap();
    index_in(dir, &["sales"])
}

fn qreq(formula: &str, missing: &[&str]) -> QuestionsRequest {
    QuestionsRequest { department: "sales".into(), formula: formula.into(), missing: missing.iter().map(|m| (*m).to_owned()).collect(), lang: "en".into(), ..QuestionsRequest::default() }
}

fn ask(idx: &Index, r: &QuestionsRequest) -> Questions {
    let src = Sources {
        repos: vec!["machine".into(), "hogwarts".into()],
        repo: r.repo.clone(),
        routes: vec!["/login".into(), "/admin".into()],
        schools: vec!["School One".into(), "School Two".into()],
        ..Sources::default()
    };
    idx.questions_with(r, |_| src.clone()).unwrap()
}

fn slots_of(q: &Questions) -> Vec<&str> {
    q.questions.iter().map(|q| q.slot.as_str()).collect()
}

fn find<'a>(q: &'a Questions, slot: &str) -> &'a Question {
    q.questions.iter().find(|q| q.slot == slot).unwrap()
}

#[test]
fn required_open_first_in_formula_order_then_optional_with_a_list_at_most_four() {
    let dir = tempfile::tempdir().unwrap();
    let idx = ask_index(dir.path());
    let r = qreq("sales.ask.all", &["school", "page", "students", "audience", "record_id"]);
    let q = ask(&idx, &r);
    // Four required are open: only they fit; written order (the header's keys sort, so check against the parsed order).
    assert!(!q.ready);
    assert_eq!(q.questions.len(), 4);
    assert!(q.questions.iter().all(|q| q.required));
    assert!(!slots_of(&q).contains(&"record_id"), "a record id is never asked");
    // With three of them set, the last required comes first and optional ones with a list follow, three at most in all
    // when nothing required is open, four otherwise.
    let mut r = qreq("sales.ask.all", &["school", "page", "students", "audience"]);
    r.set = [("school", "A"), ("page", "/x"), ("students", "10")].iter().map(|(k, v)| ((*k).to_owned(), (*v).to_owned())).collect();
    let q = ask(&idx, &r);
    assert!(!q.ready);
    assert_eq!(q.questions[0].slot, "audience");
    assert_eq!(q.questions.len(), 4, "one required and three optional");
    r.set.insert("audience".into(), "for parents".into());
    let q = ask(&idx, &r);
    assert!(q.ready);
    assert_eq!(q.questions.len(), 3, "nothing required is open: three at most");
    assert!(q.questions.iter().all(|q| !q.required && q.options.len() > 1));
    assert!(!slots_of(&q).contains(&"kept") && !slots_of(&q).contains(&"notes"), "a context slot and a slot with no list are never asked");
}

#[test]
fn an_optional_slot_the_person_touched_is_not_asked_again_but_an_empty_required_one_is() {
    let dir = tempfile::tempdir().unwrap();
    let idx = ask_index(dir.path());
    let mut r = qreq("sales.ask.all", &["students"]);
    r.touched = vec!["students".into(), "market".into()];
    let q = ask(&idx, &r);
    assert!(!q.ready, "the touched slot is still open");
    assert!(slots_of(&q).contains(&"students"), "required and still empty: the request cannot go on without it");
    assert!(!slots_of(&q).contains(&"market"));
    assert!(slots_of(&q).contains(&"tone"));
    // A slot not in `missing` is filled.
    assert!(ask(&idx, &qreq("sales.ask.all", &[])).ready);
}

#[test]
fn a_required_text_slot_has_no_options_and_the_cold_cache_never_drops_a_required_one() {
    let dir = tempfile::tempdir().unwrap();
    let idx = ask_index(dir.path());
    let r = qreq("sales.ask.all", &["students", "school", "page"]);
    let src = Sources::default();
    let q = idx.questions_with(&r, |_| src.clone()).unwrap();
    for slot in ["students", "school", "page"] {
        let one = q.questions.iter().find(|q| q.slot == slot).unwrap();
        assert!(one.required && one.options.is_empty(), "{slot}");
    }
    assert_eq!(find(&q, "students").kind, "text");
    assert_eq!(find(&q, "page").kind, "page");
    assert_eq!(find(&q, "school").kind, "school");
    // Optional ones with a formula list need no cache.
    assert!(slots_of(&q).contains(&"market"));
}

#[test]
fn choice_values_are_the_stored_ones_and_labels_follow_the_language() {
    let dir = tempfile::tempdir().unwrap();
    let idx = ask_index(dir.path());
    let mut r = qreq("sales.ask.all", &[]);
    let en = ask(&idx, &r);
    let m = find(&en, "market");
    assert_eq!(m.options.iter().map(|o| (o.value.as_str(), o.label.as_str())).collect::<Vec<_>>(), [("sa", "sa"), ("ae", "ae"), ("eg", "eg"), ("sd", "sd")]);
    r.lang = "ar".into();
    let ar = ask(&idx, &r);
    let m = find(&ar, "market");
    assert_eq!(m.options.iter().map(|o| (o.value.as_str(), o.label.as_str())).collect::<Vec<_>>(), [("sa", "السعودية"), ("ae", "الإمارات"), ("eg", "مصر"), ("sd", "السودان")]);
    assert_eq!((m.label.en.as_str(), m.label.ar.as_str()), ("Which market?", "أي سوق؟"));
    // Without an Arabic label the stored value is shown.
    assert_eq!(find(&ar, "tone").options[0].label, "warm");
}

#[test]
fn the_default_is_the_value_in_effect_and_one_of_the_options() {
    let dir = tempfile::tempdir().unwrap();
    let idx = ask_index(dir.path());
    let mut r = qreq("sales.ask.all", &[]);
    let q = ask(&idx, &r);
    assert_eq!(find(&q, "market").default.as_deref(), Some("sa"));
    assert_eq!(find(&q, "tone").default.as_deref(), Some("plain"));
    assert_eq!(find(&q, "tone2").default.as_deref(), Some("a"), "the first choice when nothing is written");
    r.repo = Some("mkan".into());
    let q = ask(&idx, &r);
    let market = find(&q, "market");
    assert_eq!(market.default.as_deref(), Some("rw"), "the fifth choice, in effect here");
    assert_eq!(market.options.len(), 4);
    assert!(market.options.iter().any(|o| o.value == "rw"), "so it is among the choices shown");
    r.set.insert("market".into(), "eg".into());
    assert_eq!(find(&ask(&idx, &r), "market").default.as_deref(), Some("eg"), "what is set wins");
    r.set.insert("market".into(), "zz".into());
    assert_eq!(find(&ask(&idx, &r), "market").default, None, "never a value that is not an option");
}

#[test]
fn places_pages_schools_and_lists_come_from_the_sources_and_the_language() {
    let dir = tempfile::tempdir().unwrap();
    let idx = ask_index(dir.path());
    let mut r = qreq("sales.ask.all", &["school", "page", "audience"]);
    let q = ask(&idx, &r);
    let values = |slot: &str| find(&q, slot).options.iter().map(|o| o.value.clone()).collect::<Vec<_>>();
    assert_eq!(values("school"), ["School One", "School Two"]);
    assert_eq!(values("page"), ["/login", "/admin"]);
    assert_eq!(values("audience"), ["for parents", "on Facebook", "on WhatsApp", "on Instagram"]);
    r.lang = "ar".into();
    let q = ask(&idx, &r);
    let a = find(&q, "audience");
    assert_eq!(a.options[0].value, "for parents");
    assert_eq!(a.options[0].label, "لأولياء الأمور");
}

#[test]
fn an_unknown_formula_is_not_ready_and_asks_nothing() {
    let dir = tempfile::tempdir().unwrap();
    let idx = ask_index(dir.path());
    let mut r = qreq("sales.nope.none", &["students"]);
    assert_eq!(ask(&idx, &r), Questions { ready: false, questions: Vec::new() });
    r = qreq("sales.ask.all", &[]);
    r.department = "tech".into();
    assert!(!ask(&idx, &r).ready, "another department has no such formula");
}

#[test]
fn bad_input_is_refused() {
    let dir = tempfile::tempdir().unwrap();
    let idx = ask_index(dir.path());
    let run = |r: &QuestionsRequest| idx.questions_with(r, |_| Sources::default()).is_err();
    let ok = qreq("sales.ask.all", &["students"]);
    assert!(!run(&ok));
    for bad in [
        QuestionsRequest { lang: "fr".into(), ..ok.clone() },
        QuestionsRequest { lang: String::new(), ..ok.clone() },
        QuestionsRequest { formula: "../etc".into(), ..ok.clone() },
        QuestionsRequest { department: String::new(), ..ok.clone() },
        QuestionsRequest { missing: vec!["a b".into()], ..ok.clone() },
        QuestionsRequest { touched: vec!["x".repeat(65)], ..ok.clone() },
        QuestionsRequest { missing: (0..65).map(|i| format!("s{i}")).collect(), ..ok.clone() },
        QuestionsRequest { repo: Some("r".repeat(501)), ..ok.clone() },
        QuestionsRequest { set: [("students".to_owned(), "9".repeat(501))].into(), ..ok.clone() },
        QuestionsRequest { set: [("bad key".to_owned(), "1".to_owned())].into(), ..ok.clone() },
    ] {
        assert!(run(&bad), "{bad:?}");
    }
}

#[test]
fn schools_come_only_for_a_sales_profile() {
    let dir = tempfile::tempdir().unwrap();
    let sales = ask_index(dir.path());
    let other = index_in(dir.path(), &["tech"]);
    let r = qreq("sales.ask.all", &["school"]);
    // The live sources decide by the profile's departments; a profile without sales never reaches the pipeline.
    assert!(sales.departments.iter().any(|d| d == "sales") && !other.departments.iter().any(|d| d == "sales"));
    let none = other.live_questions_sources(&r, Kind::School);
    assert!(none.schools.is_empty());
}

/// What a formula of this computer's kun checkout asks, counts only for the schools:
/// `cargo test --lib intent::tests::live_questions -- --ignored --nocapture`.
#[test]
#[ignore = "reads this computer's own kun checkout and repositories"]
fn live_questions() {
    let idx = Index::from_disk();
    let _ = options::repo_names();
    std::thread::sleep(std::time::Duration::from_millis(500));
    let show = |dept: &str, formula: &str, repo: Option<&str>, missing: &[&str]| {
        let mut r = qreq(formula, missing);
        r.department = dept.into();
        r.repo = repo.map(str::to_owned);
        let mut q = idx.questions_with(&r, |k| idx.live_questions_sources(&r, k)).unwrap();
        let start = std::time::Instant::now();
        while q.cold() && start.elapsed() < std::time::Duration::from_secs(10) {
            std::thread::sleep(super::config::COLD_WAIT);
            q = idx.questions_with(&r, |k| idx.live_questions_sources(&r, k)).unwrap();
        }
        eprintln!("{formula}: ready {}, after {} ms", q.ready, start.elapsed().as_millis());
        for one in &q.questions {
            let shown = if one.kind == "school" { format!("{} school names (not printed)", one.options.len()) } else { format!("{:?}", one.options.iter().map(|o| (&o.value, &o.label)).collect::<Vec<_>>()) };
            eprintln!("  {} [{}] required {} default {:?}: {shown}", one.slot, one.kind, one.required, one.default);
        }
    };
    show("sales", "sales.quote.school", None, &["students"]);
    show("sales", "sales.quote.school", None, &[]);
    show("marketing", "marketing.draft.write", None, &["topic", "audience", "brand"]);
    show("tech", "tech.web.fix", Some("hogwarts"), &["page", "symptom"]);
}

// ---- answering the TS tests' recorded reader ---------------------------------------------------------------

/// `INTENT_RECORD=<in.jsonl>:<out.json>` answers what `intent/recorded.ts` logged as missing (`RECORD_MISSING`): each
/// gate with an engine built from that input's own packs and catalog, each task from its gate and options. The
/// answers are folded into `recorded.fixture.json` by `scripts/intent-record.mjs`; read the diff before committing.
#[test]
fn answer_the_missing_recorded_cases() {
    let Ok(spec) = std::env::var("INTENT_RECORD") else { return };
    let (input, output) = spec.split_once(':').expect("INTENT_RECORD=<in.jsonl>:<out.json>");
    let fixture_packs: Vec<Pack> = serde_json::from_str(PACKS).unwrap();
    let fixture_cats: Value = serde_json::from_str(CATEGORIES).unwrap();
    let fixture_catalog: Vec<SkillItem> = serde_json::from_value(serde_json::from_str::<Value>(FIXTURE).unwrap()["catalog"].clone()).unwrap();
    let strs = |v: &Value| v.as_array().map(|a| a.iter().map(|x| x.as_str().unwrap().to_owned()).collect::<Vec<_>>()).unwrap_or_default();
    let (mut gates, mut tasks) = (serde_json::Map::new(), serde_json::Map::new());
    // a Gate is not read back from JSON: a task's gate is rebuilt from the logged gate input that answers it
    let mut built: Vec<(Value, super::read::Gate)> = Vec::new();
    let lines: Vec<Value> = fs::read_to_string(input).unwrap().lines().filter(|l| !l.trim().is_empty()).map(|l| serde_json::from_str(l).unwrap()).collect();
    for m in lines.iter().filter(|m| m["kind"] == "gate").chain(lines.iter().filter(|m| m["kind"] == "task")) {
        let (sig, i) = (m["sig"].as_str().unwrap().to_owned(), &m["input"]);
        if m["kind"] == "gate" {
            let packs: Vec<Pack> = serde_json::from_value(i["packs"].clone()).unwrap();
            let catalog: Vec<SkillItem> = serde_json::from_value(i["catalog"].clone()).unwrap();
            let engine = Engine::new(&packs, &fixture_cats, &catalog);
            let vocab: Vocab = serde_json::from_value(i["vocab"].clone()).unwrap();
            let hidden = strs(&i["hidden"]);
            let gate = engine.run_gate(
                &engine.fold_vocab(&vocab),
                &GateInput { raw: i["raw"].as_str().unwrap(), source: i["source"].as_str().unwrap(), selected_dept: i["selectedDept"].as_str().unwrap(), repo: i["repo"].as_str(), hidden: &hidden },
            );
            let v = serde_json::to_value(&gate).unwrap();
            gates.insert(sig, v.clone());
            built.push((v, gate));
        } else {
            let o = &i["opts"];
            let engine = Engine::new(&fixture_packs, &o["categories"], &fixture_catalog);
            let Some((_, gate)) = built.iter().find(|(v, _)| diff(v, &i["gate"], "").is_none()) else {
                panic!("no logged gate input answers the task's gate {:?}: was it changed by the test?", i["gate"]["raw"]);
            };
            let attachments = strs(&o["attachments"]);
            let task = engine.build_task(
                gate,
                &TaskInput { id: o["id"].as_str().unwrap(), refined: o["refined"].as_str(), selected_dept: o["selectedDept"].as_str().unwrap(), attachments: &attachments, rewritten_by: o["rewrittenBy"].as_str() },
            );
            tasks.insert(sig, serde_json::to_value(task).unwrap());
        }
    }
    fs::write(output, json!({ "gates": gates, "tasks": tasks }).to_string()).unwrap();
}

#[test]
fn words_typed_in_a_department_a_repo_brings_stay_there() {
    let (engine, _) = load();
    let v = engine.fold_vocab(&Vocab::default());
    let read = |dept: &str| engine.run_gate(&v, &GateInput { raw: "write a facebook post and a video script for the campaign", source: "typed", selected_dept: dept, repo: Some("sajiyah"), hidden: &[] });
    assert!(read("tech").dept.is_some(), "the same words do move a message out of the company's own department");
    let g = read("studio");
    assert_eq!((g.dept.as_deref(), g.used_dept.as_str(), g.formula.as_deref()), (None, "studio", None));
    assert!(g.scores.0.is_empty() && !g.loose);
}
