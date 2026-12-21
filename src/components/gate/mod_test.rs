#![allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right; the lint's `assert_eq!(x, [] as [T; 0])` needs Debug + PartialEq on every element type
#![allow(clippy::unused_async_trait_impl)] // the fakes implement async trait methods, so `async` is forced and nothing awaits

use std::{fs, sync::Mutex};

use serde_json::{Value, json};

use super::{
    ledger::{self, Entry, Line},
    pool::Index,
    redact::{MASK, redact, redact_summary},
    sync::{self, BATCH},
    vocab::{self, Vocab},
    *,
};
use crate::network::api::{Api, ApiError};

// ---- redact --------------------------------------------------------------------------------------

fn gone(secret: &str) {
    let (out, n) = redact(&format!("use {secret} for the call"));
    assert!(!out.contains(secret), "{secret} survived: {out}");
    assert!(out.contains(MASK) && n == 1, "{out} / {n}");
}

#[test]
fn every_credential_shape_goes() {
    gone("sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789");
    gone("sk-proj1234567890abcdefghijklmnop");
    gone("ghp_abcdefghijklmnopqrstuvwxyz0123456789");
    gone("gho_abcdefghijklmnopqrstuvwxyz0123456789");
    gone("ghs_abcdefghijklmnopqrstuvwxyz0123456789");
    gone("github_pat_11ABCDEFG0abcdefghijkl_mnopqrstuvwxyz");
    gone("xoxb-1234567890-abcdefghij");
    gone("xoxp-1234567890-abcdefghij");
    gone("AKIAIOSFODNN7EXAMPLE");
    gone("AIzaSyA-abcdefghijklmnopqrstuvwxyz012345");
    gone("sk_live_abcdefghijklmnop1234");
    gone("rk_live_abcdefghijklmnop1234");
    gone("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dBjftJeZ4CVPmB92K27uhbUJU1p1r_wW1gFWFOEjXk");
}

#[test]
fn a_closing_dot_is_not_part_of_the_key() {
    let (out, n) = redact("my key is ghp_abcdefghijklmnopqrstuvwxyz0123456789.");
    assert_eq!(out, format!("my key is {MASK}."));
    assert_eq!(n, 1);
}

#[test]
fn database_urls_lose_only_the_password() {
    for url in [
        "postgres://app:s3cr3tpass@db.example.com:5432/main",
        "postgresql://app:s3cr3tpass@db.example.com/main",
        "mysql://root:s3cr3tpass@127.0.0.1/x",
        "mongodb://u:s3cr3tpass@h/db",
        "mongodb+srv://u:s3cr3tpass@cluster0.mongodb.net/db",
    ] {
        let (out, n) = redact(&format!("DATABASE is {url} ok"));
        assert!(!out.contains("s3cr3tpass"), "{out}");
        assert!(out.contains(&format!(":{MASK}@")) && n == 1, "{out}");
    }
    // No password, other schemes and plain emails are left alone.
    for same in [
        "postgres://app@db.example.com/main",
        "https://user:pass@example.com/x",
        "write to abdout@databayt.org or call +250 788 123 456",
        "see https://kun.databayt.org/docs?a=b@c",
    ] {
        assert_eq!(redact(same), (same.to_owned(), 0), "{same}");
    }
}

#[test]
fn pem_blocks_go_whole() {
    let text = "key:\n-----BEGIN RSA PRIVATE KEY-----\nMIIEabc\ndef==\n-----END RSA PRIVATE KEY-----\nthen go on";
    let (out, n) = redact(text);
    assert_eq!(out, format!("key:\n{MASK}\nthen go on"));
    assert_eq!(n, 1);
    // A cut-short block is redacted to the end; a public certificate is not.
    assert_eq!(redact("-----BEGIN PRIVATE KEY-----\nMIIE").0, MASK);
    let cert = "-----BEGIN CERTIFICATE-----\nMIIE\n-----END CERTIFICATE-----";
    assert_eq!(redact(cert), (cert.to_owned(), 0));
}

#[test]
fn named_values_go_in_env_and_json_form() {
    let (out, n) = redact("export STRIPE_SECRET=abc123def and API_KEY='hunter two' done");
    assert_eq!(out, format!("export STRIPE_SECRET={MASK} and API_KEY='{MASK}' done"));
    assert_eq!(n, 2);
    let (out, n) = redact(r#"{"password": "p@ss w0rd", "user": "abdout", "private_key":"zzz"}"#);
    assert_eq!(out, format!(r#"{{"password": "{MASK}", "user": "abdout", "private_key":"{MASK}"}}"#));
    assert_eq!(n, 2);
    // Prose and non-secret names stay.
    for same in ["the token: is short", "USER=abdout", "tokenizer=bpe", r#"{"count": 3, "note": "hello"}"#] {
        let (out, n) = redact(same);
        // `tokenizer` holds TOKEN: it is redacted by design; the others are not.
        if same.starts_with("tokenizer") {
            assert_eq!((out.as_str(), n), (&*format!("tokenizer={MASK}"), 1));
        } else {
            assert_eq!((out.as_str(), n), (same, 0));
        }
    }
}

#[test]
fn arabic_text_is_untouched_and_never_split() {
    let text = "اكتب منشور عن المدرسة مع TOKEN=abc ثم انشر";
    let (out, n) = redact(text);
    assert_eq!(out, format!("اكتب منشور عن المدرسة مع TOKEN={MASK} ثم انشر"));
    assert_eq!(n, 1);
}

#[test]
fn the_mcp_summary_pass_is_unchanged() {
    assert_eq!(redact_summary("run --API_KEY=abc and ok"), "run --API_KEY=… and ok");
    assert_eq!(redact_summary("patABCDEF123456789012345678 hi"), "… hi");
    assert_eq!(redact_summary("plain words only"), "plain words only");
    assert_eq!(redact_summary("https://x.com/aaaaaaaaaaaaaaaaaaaaaaaa1"), "https://x.com/aaaaaaaaaaaaaaaaaaaaaaaa1");
}

// ---- the ledger ----------------------------------------------------------------------------------

fn line(id: &str, raw: &str) -> Line {
    Line { id: id.into(), source: "typed".into(), raw: raw.into(), corrected: raw.into(), outcome: "pending".into(), ..Line::default() }
}

fn done(id: &str, raw: &str, ts: &str) -> Line {
    ledger::complete(line(id, raw), "abdout", ts.into()).unwrap()
}

#[test]
fn the_hash_is_sha256_of_author_ts_raw() {
    // sha256("abdout\n2026-12-02T10:00:00.000Z\nhello"), computed independently with python hashlib.
    let h = ledger::hash_of("abdout", "2026-12-02T10:00:00.000Z", "hello");
    assert_eq!(h, "7bd9ea8e685289e9d7512b7ebf706004b4e80dd27317a9eee18f3e0fbfa1304b");
    assert!(h.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase()));
    assert_eq!(h, ledger::hash_of("abdout", "2026-12-02T10:00:00.000Z", "hello"));
    assert_ne!(h, ledger::hash_of("other", "2026-12-02T10:00:00.000Z", "hello"));
}

#[test]
fn record_checks_and_stamps() {
    let l = done("a-1", "fix the login", "2026-12-02T10:00:00.000Z");
    assert_eq!(l.ts, "2026-12-02T10:00:00.000Z");
    assert!(!l.synced && l.hash.len() == 64);
    for bad in [line("", "x"), line("has space", "x"), line("ok", "  "), Line { source: "mic".into(), ..line("ok", "x") }] {
        assert!(ledger::complete(bad, "a", "t".into()).is_err());
    }
    assert!(ledger::complete(line("ok", &"x".repeat(ledger::MAX_RAW + 1)), "a", "t".into()).is_err());
    // An unknown outcome becomes pending; a long enhanced text is cut on a character boundary.
    let mut odd = line("ok", "x");
    odd.outcome = "weird".into();
    odd.enhanced = "ب".repeat(ledger::MAX_RAW * 2);
    let l = ledger::complete(odd, "a", "t".into()).unwrap();
    assert_eq!(l.outcome, "pending");
    assert!(l.enhanced.len() <= ledger::MAX_RAW * 2);
}

fn finish(id: &str, outcome: &str, ms: u64) -> Entry {
    Entry::Finish { id: id.into(), outcome: outcome.into(), ms, session_id: None, trace: None }
}
fn synced(id: &str, rev: u32, result: &str) -> Entry {
    Entry::Synced { id: id.into(), rev, result: result.into(), reason: None }
}

#[test]
fn the_reader_folds_by_id() {
    let a = done("a", "one", "2026-12-02T10:00:00.000Z");
    let b = done("b", "two", "2026-12-02T10:01:00.000Z");
    let folded = ledger::fold([
        Entry::Line(a.clone()),
        Entry::Line(b),
        finish("a", "ok", 1200),
        Entry::Line(Line { raw: "dup".into(), ..a }), // a prompt is recorded once
        finish("ghost", "ok", 1),                     // an outcome with no prompt is ignored
    ]);
    assert_eq!(folded.len(), 2);
    assert_eq!(folded[0].line.id, "a");
    assert_eq!((folded[0].line.outcome.as_str(), folded[0].line.ms, folded[0].rev), ("ok", 1200, 1));
    assert_eq!(folded[0].line.raw, "one");
    assert_eq!((folded[1].line.outcome.as_str(), folded[1].rev), ("pending", 0));
}

#[test]
fn a_finish_after_synced_makes_it_unsynced_again() {
    let a = done("a", "one", "2026-12-02T10:00:00.000Z");
    let f = ledger::fold([Entry::Line(a.clone()), synced("a", 0, "accepted")]);
    assert!(f[0].line.synced);
    let f = ledger::fold([Entry::Line(a.clone()), synced("a", 0, "accepted"), finish("a", "ok", 5)]);
    assert!(!f[0].line.synced, "the outcome arrived after the upload");
    // A marker for an older revision does not cover the newer one.
    let f = ledger::fold([Entry::Line(a.clone()), finish("a", "ok", 5), synced("a", 0, "accepted")]);
    assert!(!f[0].line.synced);
    let f = ledger::fold([Entry::Line(a), finish("a", "ok", 5), synced("a", 1, "accepted")]);
    assert!(f[0].line.synced);
}

#[test]
fn a_rejected_prompt_is_never_retried() {
    let a = done("a", "one", "2026-12-02T10:00:00.000Z");
    let f = ledger::fold([Entry::Line(a), synced("a", 0, "rejected"), finish("a", "ok", 5)]);
    assert!(f[0].rejected && f[0].line.synced);
    assert_eq!(sync::due(&f, "9999").len(), 0);
}

#[test]
fn the_file_round_trips_and_skips_damage() {
    let dir = tempfile::tempdir().unwrap();
    let path = ledger::path_in(dir.path());
    ledger::append(&path, &Entry::Line(done("a", "one", "2026-12-02T10:00:00.000Z"))).unwrap();
    fs::write(&path, format!("{}garbage\n\n{{\"k\":\"unknown\"}}\n", fs::read_to_string(&path).unwrap())).unwrap();
    ledger::append(&path, &finish("a", "fail", 9)).unwrap();
    let f = ledger::load(&path);
    assert_eq!(f.len(), 1);
    assert_eq!(f[0].line.outcome, "fail");
    assert_eq!(ledger::load(&dir.path().join("none.jsonl")).len(), 0);
}

// ---- vocab and pool ------------------------------------------------------------------------------

#[test]
fn a_missing_or_damaged_vocab_is_empty_and_the_cache_follows_the_file() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("gate-vocab.json");
    assert_eq!(vocab::cached(&path), Vocab::default());
    fs::write(&path, "{ not json").unwrap();
    assert_eq!(vocab::read(&path), Vocab::default());
    fs::write(
        &path,
        json!({"version":1,"dictionary":{"promt":"prompt","reads":"ready","Lives":"lines"},"phrases":[{"phrase":"prompt pipeline","dept":"tech","weight":2,"count":4}],
               "misroutes":[],"intents":[{"text":"quote for a school","dept":"sales","count":3}],"hotwords":["Hogwarts"]})
        .to_string(),
    )
    .unwrap();
    let v = vocab::read(&path);
    assert_eq!(v.dictionary["promt"], "prompt");
    assert_eq!(v.dictionary.len(), 1, "a word spelled right is never replaced");
    assert_eq!(v.phrases[0].dept, "tech");
    assert_eq!(v.intents[0].count, 3);
    assert_eq!(vocab::path_beside(std::path::Path::new("/h/.kun/machine")), std::path::Path::new("/h/.kun/gate-vocab.json"));
}

fn indexed(texts: &[(&str, &str, &str)]) -> Index {
    let ledger: Vec<_> = texts
        .iter()
        .enumerate()
        .map(|(i, (text, dept, ts))| {
            let mut l = done(&format!("p{i}"), text, ts);
            l.dept = Some((*dept).to_owned());
            ledger::Folded { line: l, rev: 0, rejected: false }
        })
        .collect();
    Index::build(&ledger, &Vocab::default())
}

#[test]
fn the_pool_holds_prompts_and_one_to_three_grams() {
    let ix = indexed(&[("fix the login bug", "tech", "2026-12-02T10:00:00.000Z"), ("fix the login bug", "tech", "2026-12-02T11:00:00.000Z")]);
    // The cut is by the last word typed, so ask for the words that hold every phrase of the sentence.
    let all: Vec<_> = ["fi", "t", "log", "bug"].iter().flat_map(|p| ix.candidates(p, "tech", 100)).collect();
    let get = |t: &str, k: &str| all.iter().find(|e| e.text == t && e.kind == k);
    assert_eq!(get("fix the login bug", "prompt").unwrap().count, 2);
    assert_eq!(get("fix the login bug", "prompt").unwrap().last, "2026-12-02T11:00:00.000Z");
    assert_eq!(get("the login bug", "gram").unwrap().count, 2);
    assert!(get("login", "gram").is_some() && get("fix the", "gram").is_some());
    assert!(get("fix the login bug", "gram").is_none(), "four words is a prompt, not a gram");
}

#[test]
fn the_pool_leaves_out_secrets_failures_slash_commands_and_long_texts() {
    let mut failed = done("f", "never offered", "2026-12-02T10:00:00.000Z");
    failed.outcome = "fail".into();
    let mut ledger_lines = vec![ledger::Folded { line: failed, rev: 1, rejected: false }];
    for (i, text) in ["use ghp_abcdefghijklmnopqrstuvwxyz0123456789 now", "/ship it", &"w ".repeat(150)].iter().enumerate() {
        ledger_lines.push(ledger::Folded { line: done(&format!("x{i}"), text, "2026-12-02T10:00:00.000Z"), rev: 0, rejected: false });
    }
    let ix = Index::build(&ledger_lines, &Vocab::default());
    assert!(ix.is_empty(), "{:?}", ix.candidates("", "", 10));
}

#[test]
fn suggestions_survive_a_long_ledger_of_phrases() {
    // 40 prompts, each sent twice: every one brings about a dozen phrases with the same count.
    let mut lines = Vec::new();
    for i in 0..40 {
        for k in 0..2 {
            let mut l = done(&format!("p{i}-{k}"), &format!("review the weekly report number {i} for the board"), "2026-12-02T10:00:00.000Z");
            l.dept = Some("business".into());
            lines.push(ledger::Folded { line: l, rev: 0, rejected: false });
        }
    }
    let ix = Index::build(&lines, &Vocab::default());
    assert!(ix.len() > 200, "{}", ix.len());
    let top = ix.candidates("", "business", 200);
    assert_eq!(top.len(), 40, "all 40 prompts, no phrase crowds them out");
    assert!(top.iter().all(|e| e.kind == "prompt" && e.count == 2));
}

#[test]
fn intents_feed_the_pool_and_the_cut_prefers_the_department() {
    let vocab = Vocab {
        intents: vec![
            vocab::Intent { text: "quote for a school".into(), dept: "sales".into(), count: 5 },
            vocab::Intent { text: "quote the render".into(), dept: "video".into(), count: 9 },
        ],
        ..Vocab::default()
    };
    let ix = Index::build(&[], &vocab);
    let got = ix.candidates("quo", "sales", 3);
    assert_eq!(got[0].dept, "sales", "the department's own first: {got:?}");
    assert!(got.iter().all(|e| e.text.to_lowercase().contains("quo")));
    // The cut is by the last word typed, and `limit` bounds it.
    assert_eq!(ix.candidates("zzz", "sales", 10).len(), 0);
    assert_eq!(ix.candidates("", "", 2).len(), 2);
    assert!(ix.candidates("", "", 100).iter().all(|e| e.kind == "prompt"), "an empty prefix gets whole prompts only");
}

// ---- sync ----------------------------------------------------------------------------------------

struct NoToken;
impl Api for NoToken {
    async fn get(&self, _: &str) -> Result<String, ApiError> {
        Err(ApiError::NoToken)
    }
    async fn post(&self, _: &str, _: String) -> Result<String, ApiError> {
        Err(ApiError::NoToken)
    }
}

struct Hub {
    bodies: Mutex<Vec<Value>>,
    /// Hashes of prompts whose raw holds this word are rejected.
    reject_word: &'static str,
}

impl Api for Hub {
    async fn get(&self, _: &str) -> Result<String, ApiError> {
        Err(ApiError::Status { status: 404, body: String::new() })
    }
    async fn post(&self, path: &str, body: String) -> Result<String, ApiError> {
        assert_eq!(path, "/api/machine/prompts");
        let v: Value = serde_json::from_str(&body).unwrap();
        let (mut ok, mut no) = (vec![], vec![]);
        for p in v["prompts"].as_array().unwrap() {
            let h = p["hash"].as_str().unwrap().to_owned();
            if p["raw"].as_str().unwrap().contains(self.reject_word) {
                no.push(json!({"hash": h, "reason": "hash"}));
            } else {
                ok.push(json!(h));
            }
        }
        self.bodies.lock().unwrap().push(v);
        Ok(json!({"accepted": ok, "rejected": no}).to_string())
    }
}

fn hub(reject_word: &'static str) -> Hub {
    Hub { bodies: Mutex::new(vec![]), reject_word }
}

#[tokio::test]
async fn the_upload_is_redacted_and_hashed_over_the_redacted_raw() {
    let dir = tempfile::tempdir().unwrap();
    let path = ledger::path_in(dir.path());
    let mut l = done("a", "deploy with TOKEN=abc123 and email abdout@databayt.org", "2026-12-02T10:00:00.123Z");
    l.enhanced = "## Task\ndeploy with TOKEN=abc123".into();
    l.dept = Some("tech".into());
    ledger::append(&path, &Entry::Line(l)).unwrap();
    ledger::append(&path, &finish("a", "ok", 900)).unwrap();
    let api = hub("NEVER");
    let r = sync::run(&api, &path, "abdout", "9999").await.unwrap();
    assert_eq!((r.sent, r.accepted, r.rejected), (1, 1, 0));
    let bodies = api.bodies.lock().unwrap().clone();
    let p = &bodies[0]["prompts"][0];
    let raw = format!("deploy with TOKEN={MASK} and email abdout@databayt.org");
    assert_eq!(p["raw"], raw.as_str());
    assert_eq!(p["createdAt"], "2026-12-02T10:00:00.123Z");
    assert_eq!(p["hash"], ledger::hash_of("abdout", "2026-12-02T10:00:00.123Z", &raw).as_str());
    assert_eq!(p["redactions"], 2);
    assert_eq!((p["outcome"].as_str(), p["department"].as_str(), p["ms"].as_u64()), (Some("ok"), Some("tech"), Some(900)));
    assert!(p["enhanced"].as_str().unwrap().contains(MASK) && !p["enhanced"].as_str().unwrap().contains("abc123"));
    // The local ledger still holds the original.
    assert!(ledger::load(&path)[0].line.raw.contains("TOKEN=abc123"));
    // Synced now: a second round sends nothing.
    assert_eq!(sync::run(&api, &path, "abdout", "9999").await.unwrap().sent, 0);
}

#[tokio::test]
async fn an_outcome_after_the_upload_is_posted_again_under_the_same_hash() {
    let dir = tempfile::tempdir().unwrap();
    let path = ledger::path_in(dir.path());
    ledger::append(&path, &Entry::Line(done("a", "hello world", "2026-12-02T10:00:00.000Z"))).unwrap();
    let api = hub("NEVER");
    sync::run(&api, &path, "abdout", "9999").await.unwrap(); // pending, past the grace
    ledger::append(&path, &finish("a", "fallback", 4000)).unwrap();
    assert_eq!(sync::run(&api, &path, "abdout", "9999").await.unwrap().sent, 1);
    let b = api.bodies.lock().unwrap();
    assert_eq!(b[0]["prompts"][0]["hash"], b[1]["prompts"][0]["hash"]);
    assert_eq!((b[0]["prompts"][0]["outcome"].as_str(), b[1]["prompts"][0]["outcome"].as_str()), (Some("pending"), Some("fallback")));
}

#[tokio::test]
async fn a_young_pending_prompt_waits_and_a_rejected_one_is_marked_for_good() {
    let dir = tempfile::tempdir().unwrap();
    let path = ledger::path_in(dir.path());
    ledger::append(&path, &Entry::Line(done("young", "just now", "2026-12-02T10:09:30.000Z"))).unwrap();
    ledger::append(&path, &Entry::Line(done("bad", "REJECT me", "2026-12-02T09:00:00.000Z"))).unwrap();
    let api = hub("REJECT");
    // cutoff = ten minutes before 10:19: the 10:09 prompt is younger than that.
    let r = sync::run(&api, &path, "abdout", "2026-12-02T10:09:00.000Z").await.unwrap();
    assert_eq!((r.sent, r.accepted, r.rejected), (1, 0, 1));
    let f = ledger::load(&path);
    assert!(f.iter().find(|x| x.line.id == "bad").unwrap().rejected);
    assert!(!f.iter().find(|x| x.line.id == "young").unwrap().line.synced);
    let again = sync::run(&api, &path, "abdout", "2026-12-02T10:09:00.000Z").await.unwrap();
    assert_eq!(again.sent, 0);
}

#[tokio::test]
async fn batches_hold_at_most_two_hundred_and_no_token_changes_nothing() {
    let dir = tempfile::tempdir().unwrap();
    let path = ledger::path_in(dir.path());
    for i in 0..BATCH + 5 {
        ledger::append(&path, &Entry::Line(done(&format!("p{i}"), &format!("prompt {i}"), &format!("2026-12-02T10:00:{:02}.{i:03}Z", i % 60)))).unwrap();
    }
    let api = hub("NEVER");
    let r = sync::run(&api, &path, "abdout", "9999").await.unwrap();
    assert_eq!((r.sent, r.accepted), (BATCH + 5, BATCH + 5));
    let sizes: Vec<usize> = api.bodies.lock().unwrap().iter().map(|b| b["prompts"].as_array().unwrap().len()).collect();
    assert_eq!(sizes, [BATCH, 5]);

    let dir = tempfile::tempdir().unwrap();
    let path = ledger::path_in(dir.path());
    ledger::append(&path, &Entry::Line(done("a", "hi", "2026-12-02T10:00:00.000Z"))).unwrap();
    let e = sync::run(&NoToken, &path, "abdout", "9999").await.unwrap_err();
    assert!(e.to_string().contains("no machine token"), "{e}");
    assert!(!ledger::load(&path)[0].line.synced);
}

// ---- packs ---------------------------------------------------------------------------------------

#[test]
fn a_pack_carries_its_items_and_repos_beside_what_the_loader_reads() {
    let kun = tempfile::tempdir().unwrap();
    let dir = kun.path().join("departments/tech");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("prompt.md"), "tech").unwrap();
    fs::write(
        dir.join("pack.json"),
        json!({"name":"tech","keywords":{"en":["tech"],"ar":["التقنية"]},"items":["skill:build","agent:tech"],"repos":["kun","hogwarts"],
               "lead":"tech","constraints":["Work on main."],"defaultRoute":"plan",
               "routes":[{"id":"plan","mode":"plan","agent":"tech"},{"id":"do","mode":"auto","agent":"tech"}]})
        .to_string(),
    )
    .unwrap();
    let p = pack_in(kun.path(), "tech").unwrap();
    assert_eq!(p.items, ["skill:build", "agent:tech"]);
    assert_eq!(p.repos, ["kun", "hogwarts"]);
    assert_eq!(p.info.keywords.ar, ["التقنية"]);
    assert_eq!(p.info.default_route.as_deref(), Some("plan"));
    assert_eq!(p.info.routes.len(), 2);
    let v = serde_json::to_value(&p).unwrap();
    assert!(v["items"].is_array() && v["default_route"] == "plan", "{v}");
    assert!(pack_in(kun.path(), "../x").is_err());
}

#[test]
fn an_upload_never_carries_null_and_always_a_department() {
    // The gate had no lead (agent/lane none) and no department: kun's schema refuses `null` for the whole batch.
    let l = done("a", "status?", "2026-12-03T09:23:27.150Z");
    let v = serde_json::to_value(sync::upload_of(&l, "abdout")).unwrap();
    let obj = v.as_object().unwrap();
    assert!(obj.values().all(|x| !x.is_null()), "no null field: {v}");
    assert!(!obj.contains_key("agent") && !obj.contains_key("lane"));
    assert_eq!(v["department"], sync::UNROUTED);
}

#[test]
fn a_pack_carries_its_formulas_with_triggers_route_and_body() {
    let kun = tempfile::tempdir().unwrap();
    let dir = kun.path().join("departments/tech");
    fs::create_dir_all(dir.join("formulas")).unwrap();
    fs::write(dir.join("prompt.md"), "tech").unwrap();
    fs::write(dir.join("pack.json"), json!({"name":"tech","items":[],"repos":[]}).to_string()).unwrap();
    fs::write(
        dir.join("formulas/tech.order.pickup.md"),
        "---\n{\"id\":\"tech.order.pickup\",\"route\":\"do\",\"triggers\":{\"en\":[\"my tech order\"],\"ar\":[\"طلب التقنية\"]}}\n---\n\n## Task\nDo {{login}}'s order.\n",
    )
    .unwrap();
    fs::write(dir.join("formulas/tech.bare.md"), "---\n{\"id\":\"tech.bare\"}\n---\n").unwrap();
    fs::write(dir.join("formulas/broken.md"), "no header").unwrap();
    let p = pack_in(kun.path(), "tech").unwrap();
    assert_eq!(p.formulas.iter().map(|f| f.id.as_str()).collect::<Vec<_>>(), ["tech.bare", "tech.order.pickup"]);
    let f = &p.formulas[1];
    assert_eq!(f.route.as_deref(), Some("do"));
    assert_eq!(f.triggers.en, ["my tech order"]);
    assert_eq!(f.triggers.ar, ["طلب التقنية"]);
    assert_eq!(f.body, "## Task\nDo {{login}}'s order.");
    assert!(p.formulas[0].route.is_none() && p.formulas[0].triggers.en.is_empty() && p.formulas[0].body.is_empty());
    assert!(serde_json::to_value(&p).unwrap()["formulas"].is_array());
}

#[test]
fn a_ledger_line_carries_the_formula_and_an_old_line_still_parses() {
    let old: Line = serde_json::from_str(r#"{"id":"a","raw":"x","outcome":"pending"}"#).unwrap();
    assert_eq!(old.formula, None);
    let new = Line { formula: Some("tech.order.pickup".into()), ..old };
    let back: Line = serde_json::from_str(&serde_json::to_string(&new).unwrap()).unwrap();
    assert_eq!(back.formula.as_deref(), Some("tech.order.pickup"));
}

#[test]
fn a_pack_carries_its_subs_and_a_pack_without_any_still_loads() {
    let tmp = tempfile::tempdir().unwrap();
    let kun = tmp.path().to_path_buf();
    let dir = kun.join("departments/tech");
    fs::create_dir_all(dir.join("formulas")).unwrap();
    fs::write(dir.join("prompt.md"), "x").unwrap();
    fs::write(
        dir.join("pack.json"),
        r#"{"name":"tech","title":"Tech","title_ar":"التقنية","subs":[
            {"name":"web","title":"Web","keywords":{"en":["website"],"ar":["الويب"]},"formulas":["tech.repo.check"],"lane":"build"},
            {"name":"Bad Name","title":"x"},
            {"name":"mobile","title":"Mobile"}]}"#,
    )
    .unwrap();
    let p = pack_in(&kun, "tech").unwrap();
    assert_eq!(p.sub_rules.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(), ["web", "mobile"]);
    assert_eq!(p.sub_rules[0].keywords.en, ["website"]);
    assert_eq!(p.sub_rules[0].formulas, ["tech.repo.check"]);
    assert!(p.sub_rules[1].keywords.en.is_empty() && p.sub_rules[1].formulas.is_empty());
    assert!(serde_json::to_value(&p).unwrap()["sub_rules"].is_array());
    fs::write(dir.join("pack.json"), r#"{"name":"tech","title":"Tech"}"#).unwrap();
    assert!(pack_in(&kun, "tech").unwrap().sub_rules.is_empty());
}

#[test]
fn a_ledger_line_carries_the_sub_and_an_old_line_still_parses() {
    let old: Line = serde_json::from_str(r#"{"id":"a","raw":"x","outcome":"pending"}"#).unwrap();
    assert_eq!(old.sub, None);
    let new = Line { sub: Some("web".into()), ..old };
    let back: Line = serde_json::from_str(&serde_json::to_string(&new).unwrap()).unwrap();
    assert_eq!(back.sub.as_deref(), Some("web"));
}

// ---- categories + the optional ledger fields -----------------------------------------------------

fn categories_file(dir: &std::path::Path, body: &str) {
    let d = dir.join("departments").join("_shared");
    fs::create_dir_all(&d).unwrap();
    fs::write(d.join("categories.json"), body).unwrap();
}

#[test]
fn categories_missing_file_is_empty_not_an_error() {
    let dir = tempfile::tempdir().unwrap();
    assert_eq!(categories_in(dir.path()).unwrap(), json!({ "version": 1, "fallback": null, "categories": [] }));
}

#[test]
fn categories_valid_file_comes_back_parsed() {
    let dir = tempfile::tempdir().unwrap();
    categories_file(dir.path(), r#"{"version":2,"fallback":"x","categories":[{"id":"a"}]}"#);
    let v = categories_in(dir.path()).unwrap();
    assert_eq!(v["version"], 2);
    assert_eq!(v["categories"][0]["id"], "a");
}

#[test]
fn categories_bad_files_are_pack_errors() {
    let dir = tempfile::tempdir().unwrap();
    for body in ["{ not json", "[]", r#"{"categories":"nope"}"#, r#"{"version":1}"#] {
        categories_file(dir.path(), body);
        assert!(matches!(categories_in(dir.path()), Err(GateError::Pack(_))), "{body}");
    }
    categories_file(dir.path(), &format!(r#"{{"categories":[],"pad":"{}"}}"#, "x".repeat(257 * 1024)));
    assert!(matches!(categories_in(dir.path()), Err(GateError::Pack(_))));
}

#[test]
fn an_old_ledger_line_has_none_of_the_new_fields() {
    let old = r#"{"k":"line","id":"a","ts":"t","source":"typed","raw":"r","outcome":"ok","sessionId":"s"}"#;
    let Entry::Line(l) = serde_json::from_str::<Entry>(old).unwrap() else { panic!("not a line") };
    assert!(l.category.is_none() && l.assumptions.is_empty() && l.repo_named.is_none() && !l.refined);
}

#[test]
fn the_new_ledger_fields_round_trip_under_camel_case() {
    let l = Line { category: Some("bug".into()), assumptions: vec!["the web repo".into()], repo_named: Some("hogwarts".into()), refined: true, ..line("n1", "fix it") };
    let wire = serde_json::to_string(&Entry::Line(l.clone())).unwrap();
    assert!(wire.contains(r#""repoNamed":"hogwarts""#), "{wire}");
    let Entry::Line(back) = serde_json::from_str::<Entry>(&wire).unwrap() else { panic!("not a line") };
    assert_eq!(back, l);
}

#[test]
fn the_new_fields_do_not_change_the_hash_and_are_capped() {
    let plain = ledger::complete(line("h1", "same"), "me", "2026-01-01T00:00:00.000Z".into()).unwrap();
    let rich = ledger::complete(
        Line { category: Some("c".into()), refined: true, assumptions: vec!["a".repeat(400); 12], ..line("h1", "same") },
        "me",
        "2026-01-01T00:00:00.000Z".into(),
    )
    .unwrap();
    assert_eq!(plain.hash, rich.hash);
    assert_eq!(rich.assumptions.len(), 8);
    assert!(rich.assumptions.iter().all(|a| a.len() == 300));
}

#[test]
fn an_old_line_uploads_without_the_new_keys_or_any_null() {
    let wire = serde_json::to_string(&sync::upload_of(&line("o1", "plain"), "me")).unwrap();
    for k in ["formula", "sub", "category", "assumptions", "repoNamed", "refined"] {
        assert!(!wire.contains(&format!("\"{k}\"")), "{k} present: {wire}");
    }
    assert!(!wire.contains("null"), "{wire}");
    // Empty strings count as absent.
    let empty = Line { formula: Some(String::new()), sub: Some(String::new()), category: Some(String::new()), repo_named: Some(String::new()), ..line("o2", "plain") };
    let wire = serde_json::to_string(&sync::upload_of(&empty, "me")).unwrap();
    assert!(!wire.contains("formula") && !wire.contains("repoNamed") && !wire.contains("null"), "{wire}");
}

#[test]
fn a_full_line_uploads_all_six_with_wire_names() {
    let l = Line {
        formula: Some("f1".into()),
        sub: Some("s1".into()),
        category: Some("c1".into()),
        assumptions: vec!["assumed a".into()],
        repo_named: Some("hogwarts".into()),
        refined: true,
        ..line("f1", "plain")
    };
    let v: Value = serde_json::to_value(sync::upload_of(&l, "me")).unwrap();
    assert_eq!(v["formula"], "f1");
    assert_eq!(v["sub"], "s1");
    assert_eq!(v["category"], "c1");
    assert_eq!(v["assumptions"], json!(["assumed a"]));
    assert_eq!(v["repoNamed"], "hogwarts");
    assert_eq!(v["refined"], true);
}

#[test]
fn an_assumption_secret_is_redacted_and_counted() {
    let secret = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";
    let l = Line { assumptions: vec![format!("assumed token {secret}")], ..line("a1", "plain") };
    let up = sync::upload_of(&l, "me");
    assert!(!up.assumptions[0].contains(secret) && up.assumptions[0].contains(MASK), "{:?}", up.assumptions);
    assert_eq!(up.redactions, 1);
}

#[test]
fn stages_round_trip_through_the_ledger_and_old_lines_still_parse() {
    let tmp = tempfile::tempdir().unwrap();
    let path = ledger::path_in(tmp.path());
    let stages = ledger::Stages { load: 120, gate: 45, refine: None, enhance: 900 };
    let a = ledger::complete(Line { stages: Some(stages.clone()), ..line("a", "one") }, "abdout", "2026-12-04T10:00:00.000Z".into()).unwrap();
    ledger::append(&path, &Entry::Line(a)).unwrap();
    ledger::append(&path, &Entry::Line(done("b", "two", "2026-12-04T10:01:00.000Z"))).unwrap();
    let folded = ledger::load(&path);
    assert_eq!(folded[0].line.stages, Some(stages));
    assert_eq!(folded[1].line.stages, None, "a line without timing stays without");
    // An absent refine is left out of the file, camelCase on the wire.
    let text = fs::read_to_string(&path).unwrap();
    assert!(text.contains(r#""stages":{"load":120,"gate":45,"enhance":900}"#), "{text}");
    // A line written before stages existed still parses.
    let old: Line = serde_json::from_str(r#"{"id":"o","raw":"x","outcome":"pending","ms":5}"#).unwrap();
    assert_eq!(old.stages, None);
    // A refined line keeps its refine time.
    let with: Line = serde_json::from_str(r#"{"id":"r","stages":{"load":1,"gate":2,"refine":3,"enhance":4}}"#).unwrap();
    assert_eq!(with.stages, Some(ledger::Stages { load: 1, gate: 2, refine: Some(3), enhance: 4 }));
}

#[test]
fn stages_stay_local_and_an_absurd_one_is_clamped() {
    let l = ledger::complete(
        Line { stages: Some(ledger::Stages { load: u64::MAX, gate: 5, refine: Some(9_999_999), enhance: 600_000 }), ..line("a", "one") },
        "abdout",
        "2026-12-04T10:00:00.000Z".into(),
    )
    .unwrap();
    let max = ledger::MAX_STAGE_MS;
    assert_eq!(l.stages, Some(ledger::Stages { load: max, gate: 5, refine: Some(max), enhance: max }));
    let up = serde_json::to_value(sync::upload_of(&l, "abdout")).unwrap();
    assert!(up.get("stages").is_none(), "timing is never uploaded: {up}");
}

// ---- reject / edit / trace -------------------------------------------------------------------------

#[test]
fn reject_and_edit_lines_use_the_k_tag_and_stay_local() {
    let r = ledger::reject_entry(5, " teh ", "the", "typed").unwrap();
    assert_eq!(serde_json::to_value(&r).unwrap(), json!({"k":"reject","at":5,"from":"teh","to":"the","source":"typed"}));
    let e = ledger::edit_entry(6, "hogwarts", "Hogwarts", "tech").unwrap();
    assert_eq!(serde_json::to_value(&e).unwrap(), json!({"k":"edit","at":6,"heard":"hogwarts","sent":"Hogwarts","dept":"tech"}));
    // Both round-trip through the reader and never reach the folded ledger (so never the upload).
    let back: Entry = serde_json::from_str(&serde_json::to_string(&r).unwrap()).unwrap();
    assert!(ledger::fold([back, e]).is_empty());
}

#[test]
fn reject_and_edit_are_validated() {
    assert!(ledger::reject_entry(1, "", "x", "typed").is_err());
    assert!(ledger::reject_entry(1, "a", "a", "typed").is_err());
    assert!(ledger::reject_entry(1, "a", "b", "mic").is_err());
    assert!(ledger::reject_entry(1, &"a".repeat(ledger::MAX_WORD + 1), "b", "voice").is_err());
    assert!(ledger::edit_entry(1, "a", "b", "").is_err());
    assert!(ledger::edit_entry(1, "a", "b", "te ch").is_err());
    assert!(ledger::edit_entry(1, "a", "a", "tech").is_err());
}

#[test]
fn a_finish_trace_is_bounded_and_never_uploaded() {
    assert!(ledger::bounded_trace(Some(json!({"tools": 4}))).is_some());
    assert!(ledger::bounded_trace(Some(Value::Null)).is_none());
    assert!(ledger::bounded_trace(Some(json!({"big": "x".repeat(ledger::MAX_TRACE)}))).is_none());
    let with = Entry::Finish { id: "a".into(), outcome: "ok".into(), ms: 1, session_id: None, trace: Some(json!({"secret": "sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789"})) };
    let a = done("a", "one", "2026-12-02T10:00:00.000Z");
    let folded = ledger::fold([Entry::Line(a), with]);
    let up = serde_json::to_string(&sync::upload_of(&folded[0].line, "me")).unwrap();
    assert!(!up.contains("trace") && !up.contains("sk-ant"), "{up}");
    // An old finish line (no trace field) still reads.
    let old: Entry = serde_json::from_str(r#"{"k":"finish","id":"a","outcome":"ok","ms":3}"#).unwrap();
    assert!(matches!(old, Entry::Finish { trace: None, .. }));
}

// ---- the front layer's note stays on this computer -------------------------------------------------

#[test]
fn what_the_front_layer_did_is_never_uploaded() {
    // The note lives in the run's trace (the finish line), which the folded ledger line cannot carry to the upload.
    let note = json!({"front": {"source": "haiku", "kind": "delegate", "applied": "dept tech · route plan · brief", "reason": null, "ms": 640, "briefMs": 700}});
    let finish = Entry::Finish { id: "a".into(), outcome: "ok".into(), ms: 1, session_id: None, trace: ledger::bounded_trace(Some(note)) };
    let folded = ledger::fold([Entry::Line(done("a", "one", "2026-12-08T10:00:00.000Z")), finish]);
    let up = serde_json::to_value(sync::upload_of(&folded[0].line, "me")).unwrap();
    let wire = up.to_string();
    for word in ["front", "haiku", "delegate", "briefMs", "applied", "trace"] {
        assert!(!wire.contains(word), "{word} reached the upload: {wire}");
    }
    // The note is kept in the local ledger file, in the finish line.
    let tmp = tempfile::tempdir().unwrap();
    let path = ledger::path_in(tmp.path());
    let again = Entry::Finish { id: "a".into(), outcome: "ok".into(), ms: 1, session_id: None, trace: Some(json!({"front": {"source": "haiku"}})) };
    ledger::append(&path, &Entry::Line(done("a", "one", "2026-12-08T10:00:00.000Z"))).unwrap();
    ledger::append(&path, &again).unwrap();
    assert!(fs::read_to_string(&path).unwrap().contains(r#""front":{"source":"haiku"}"#));
}

struct Capture(Mutex<Vec<String>>);
impl Api for Capture {
    async fn get(&self, _: &str) -> Result<String, ApiError> {
        Err(ApiError::NoToken)
    }
    async fn post(&self, _: &str, body: String) -> Result<String, ApiError> {
        self.0.lock().unwrap().push(body);
        Ok(r#"{"accepted":[],"rejected":[]}"#.into())
    }
}

#[tokio::test]
async fn the_batch_a_sync_posts_has_no_front_fields() {
    let tmp = tempfile::tempdir().unwrap();
    let path = ledger::path_in(tmp.path());
    ledger::append(&path, &Entry::Line(done("a", "hello there", "2026-12-08T10:00:00.000Z"))).unwrap();
    let trace = json!({"front": {"source": "haiku", "kind": "answer", "applied": "answer", "ms": 400}, "gate": {"usedDept": "tech"}});
    ledger::append(&path, &Entry::Finish { id: "a".into(), outcome: "ok".into(), ms: 5, session_id: None, trace: Some(trace) }).unwrap();
    let api = Capture(Mutex::default());
    sync::run(&api, &path, "me", "9999-01-01T00:00:00.000Z").await.unwrap();
    let sent = api.0.lock().unwrap().join("\n");
    assert!(sent.contains("hello there"), "{sent}");
    for word in ["front", "haiku", "applied", "usedDept"] {
        assert!(!sent.contains(word), "{word} was uploaded: {sent}");
    }
}
