//! Hotwords for the speech engines: the founder's product names and department words, so
//! whisper's initial prompt (and `VibeVoice`'s context) spell them right. Pure; the only IO is
//! the optional `~/.kun/gate-vocab.json` read in [`load_vocab`].

use std::path::Path;

use serde_json::Value;

use super::{
    lexicon::{Kind, Lexicon},
    lexicon_common::{Script, fold, is_common, script_of},
    lexicon_load,
};

/// The characters of the prompt we allow whisper to carry (about 200 tokens).
pub const PROMPT_MAX_CHARS: usize = 800;
/// How many words go in at most.
pub const MAX_WORDS: usize = 60;
/// How many of a department's own phrases come first.
const DEPT_FIRST: usize = 15;
/// The repo's block names and the sub's keywords that lead the list: more would push the names out.
const BLOCKS_FIRST: usize = 10;
const SUB_FIRST: usize = 6;
/// How many clients lead: all of them (46 on 18 Dec) fill the list alone. The correction (`namefix.rs`) still knows every one.
const CLIENTS_FIRST: usize = 8;
/// What whisper's prompt may weigh (its room is 223 tokens and it drops the FRONT of a longer one, databayt/machine#226),
/// in the estimate of [`est_tokens`], which is an upper bound: this is at most 210 real tokens, the whole prompt, the tail
/// of earlier speech included (`lexicon_tr.rs` trims the tail to fit).
pub const TOTAL_EST: usize = 210;
/// The share of it the names may take; the rest is for the tail of what was said.
pub const HOT_EST: usize = 100;

/// An upper bound of the tokens of whisper's tokenizer for `s`: 3 ASCII characters or 1.5 other characters a token.
/// Measured on the base model (machine#226, 14 Dec): 60 hotwords of 470 characters are 135 tokens (here 157), those plus
/// an English tail of 798 characters 195 (here at least 266), and plus an Arabic tail of 799 characters 307 (here 377).
#[must_use]
pub fn est_tokens(s: &str) -> usize {
    s.chars().map(|c| if c.is_ascii() { 1 } else { 2 }).sum::<usize>().div_ceil(3)
}

/// Built-in words, used when the vocabulary file is missing.
pub const DEFAULTS: &[&str] = &[
    "hogwarts", "mkan", "balqalam", "بالقلم", "kun", "souq", "shifa", "codebase", "shadcn", "prisma",
    "databayt", "Next.js", "Tauri", "Tailwind", "Cloudflare", "Neon", "Claude", "WhatsApp", "TikTok",
    "business", "image", "marketing", "rnd", "sales", "support", "tech", "video",
];

/// What the vocabulary file gave us.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Vocab {
    pub hotwords: Vec<String>,
    /// `(department, phrase)` in file order, which is the file's ranking.
    pub phrases: Vec<(String, String)>,
}

fn text_of(v: &Value) -> Option<String> {
    match v {
        Value::String(s) => Some(s.clone()),
        Value::Object(o) => ["phrase", "text", "say", "word"]
            .iter()
            .find_map(|k| o.get(*k).and_then(Value::as_str))
            .map(str::to_owned),
        _ => None,
    }
}

fn dept_of(v: &Value) -> String {
    v.as_object()
        .and_then(|o| ["dept", "department"].iter().find_map(|k| o.get(*k).and_then(Value::as_str)))
        .unwrap_or_default()
        .to_owned()
}

/// Reads the vocabulary shape `{ hotwords: string[], phrases: [...] }`; anything else is empty.
#[must_use]
pub fn parse_vocab(raw: &str) -> Vocab {
    let Ok(v) = serde_json::from_str::<Value>(raw) else {
        return Vocab::default();
    };
    let hotwords = v
        .get("hotwords")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(text_of).collect())
        .unwrap_or_default();
    let phrases = v
        .get("phrases")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(|p| text_of(p).map(|t| (dept_of(p), t))).collect())
        .unwrap_or_default();
    Vocab { hotwords, phrases }
}

/// Loads `<dir>/gate-vocab.json`; a missing or damaged file is the empty vocabulary.
#[must_use]
pub fn load_vocab(dir: &Path) -> Vocab {
    std::fs::read_to_string(dir.join("gate-vocab.json")).map(|s| parse_vocab(&s)).unwrap_or_default()
}

fn clean_word(w: &str) -> String {
    w.chars().filter(|c| !c.is_control()).collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ")
}

/// What the page says the person is working on, for ordering the hotwords.
#[derive(Debug, Clone, Copy, Default)]
pub struct Scope<'a> {
    pub department: Option<&'a str>,
    /// The block names of the current repo (`~/.claude/kun-index.json`).
    pub repo_blocks: &'a [String],
    /// The block the chat is about; it leads the list.
    pub block: Option<&'a str>,
    /// The keywords of the chat's sub-department (`departments/<d>/pack.json` `subs[].keywords`).
    pub sub_keywords: &'a [String],
}

/// Whether a word of the vocabulary file earns a place in the prompt: a name of the lexicon, a word that is not ordinary
/// English (the file's `hotwords` are mostly app, school, test, docs), or one with a digit, a capital inside or a dot (Next.js).
/// Arabic words of the file are dropped: whisper already writes them, and each costs a token a letter (#226).
fn worth(w: &str, lex: &Lexicon) -> bool {
    let key: String = fold(w).chars().filter(|c| *c != ' ').collect();
    if lex.known.contains(&key) {
        return true;
    }
    let mut letters = w.chars().filter(|c| c.is_alphabetic());
    if letters.clone().any(|c| script_of(c) != Some(Script::Latin)) {
        return false;
    }
    let inner_capital = letters.by_ref().skip(1).any(char::is_uppercase);
    inner_capital || w.chars().any(|c| !c.is_alphabetic()) || !is_common(w)
}

/// [`hotword_list_in`] for a department alone.
#[must_use]
pub fn hotword_list(vocab: &Vocab, department: Option<&str>) -> Vec<String> {
    hotword_list_in(vocab, &Scope { department, ..Scope::default() })
}

/// [`hotword_list_with`] over the lexicon the files give (`lexicon_load::current`).
#[must_use]
pub fn hotword_list_in(vocab: &Vocab, scope: &Scope<'_>) -> Vec<String> {
    hotword_list_with(vocab, scope, &lexicon_load::current())
}

/// The ordered, deduplicated word list for one scope: the block itself, the repo's other block names, the sub's keywords,
/// then the lexicon's products, people and clients, the department's phrases, the file's hotwords that are not ordinary
/// words, the lexicon's other names, then the built-in defaults. At most [`MAX_WORDS`].
#[must_use]
pub fn hotword_list_with(vocab: &Vocab, scope: &Scope<'_>, lex: &Lexicon) -> Vec<String> {
    let dept = scope.department.map(str::trim).filter(|d| !d.is_empty());
    let phrases = dept.into_iter().flat_map(|d| {
        vocab.phrases.iter().filter(move |(pd, _)| pd.eq_ignore_ascii_case(d)).map(|(_, t)| t.clone()).take(DEPT_FIRST)
    });
    let names = |kinds: &'static [Kind]| lex.of_kinds(kinds).map(str::to_owned).collect::<Vec<_>>();
    let ordered = scope
        .block
        .map(str::to_owned)
        .into_iter()
        .chain(scope.repo_blocks.iter().take(BLOCKS_FIRST).cloned())
        .chain(scope.sub_keywords.iter().take(SUB_FIRST).cloned())
        .chain(names(&[Kind::Product]))
        .chain(names(&[Kind::Person]))
        .chain(names(&[Kind::Client]).into_iter().take(CLIENTS_FIRST))
        .chain(phrases)
        .chain(vocab.hotwords.iter().filter(|w| worth(w, lex)).cloned())
        .chain(names(&[Kind::Repo, Kind::Department, Kind::Other]))
        .chain(names(&[Kind::Client]))
        .chain(DEFAULTS.iter().map(|s| (*s).to_owned()));
    let mut out: Vec<String> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for w in ordered {
        let w = clean_word(&w);
        if w.is_empty() || w.chars().count() > 40 || !seen.insert(w.to_lowercase()) {
            continue;
        }
        out.push(w);
        if out.len() == MAX_WORDS {
            break;
        }
    }
    out
}

/// A name that is safe to join into a path and to show: ASCII letters, digits, `-` and `_`, at most 40.
#[must_use]
pub fn plain_id(raw: Option<&str>) -> Option<&str> {
    raw.map(str::trim).filter(|s| !s.is_empty() && s.len() <= 40 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'))
}

/// The block names of `repo` in kun's index JSON (`{"blocks": {"<repo>": {"<block>": …}}}`), sorted.
/// Missing or malformed gives none. Pure.
#[must_use]
pub fn block_names_from_index(json: &str, repo: &str) -> Vec<String> {
    let Ok(v) = serde_json::from_str::<Value>(json) else {
        return Vec::new();
    };
    let mut names: Vec<String> = v["blocks"][repo].as_object().map(|o| o.keys().cloned().collect()).unwrap_or_default();
    names.sort();
    names
}

/// The keywords (English then Arabic) of sub-department `sub` in a department's `pack.json`
/// (`subs[].keywords`, either `{en: [], ar: []}` or a plain array). Missing or malformed gives none. Pure.
#[must_use]
pub fn sub_keywords_from_pack(json: &str, sub: &str) -> Vec<String> {
    let Ok(v) = serde_json::from_str::<Value>(json) else {
        return Vec::new();
    };
    let Some(found) = v["subs"].as_array().and_then(|a| a.iter().find(|s| s["name"].as_str() == Some(sub))) else {
        return Vec::new();
    };
    let strings = |x: &Value| -> Vec<String> { x.as_array().map(|a| a.iter().filter_map(|s| s.as_str().map(str::to_owned)).collect()).unwrap_or_default() };
    let kw = &found["keywords"];
    if kw.is_array() {
        strings(kw)
    } else {
        strings(&kw["en"]).into_iter().chain(strings(&kw["ar"])).collect()
    }
}

/// A short natural sentence listing the words, within [`PROMPT_MAX_CHARS`] and [`HOT_EST`]; empty for no words. The
/// words that do not fit are the last ones: the list is in order of importance.
#[must_use]
pub fn build_prompt(words: &[String]) -> String {
    let mut out = String::from("Names and terms: ");
    let mut count = 0;
    for w in words.iter().take(MAX_WORDS) {
        let add = w.chars().count() + 2;
        if out.chars().count() + add > PROMPT_MAX_CHARS || est_tokens(&out) + est_tokens(w) + 1 > HOT_EST {
            break;
        }
        if count > 0 {
            out.push_str(", ");
        }
        out.push_str(w);
        count += 1;
    }
    if count == 0 {
        return String::new();
    }
    out.push('.');
    out
}

#[cfg(test)]
#[path = "hotwords_test.rs"]
mod tests;
