//! Hotwords for the speech engines: the founder's product names and department words, so
//! whisper's initial prompt (and `VibeVoice`'s context) spell them right. Pure; the only IO is
//! the optional `~/.kun/gate-vocab.json` read in [`load_vocab`].

use std::path::Path;

use serde_json::Value;

/// The characters of the prompt we allow whisper to carry (about 200 tokens).
pub const PROMPT_MAX_CHARS: usize = 800;
/// How many words go in at most.
pub const MAX_WORDS: usize = 60;
/// How many of a department's own phrases come first.
const DEPT_FIRST: usize = 15;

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

/// The ordered, deduplicated word list: the department's phrases, then the file's hotwords,
/// then the built-in defaults. At most [`MAX_WORDS`].
#[must_use]
pub fn hotword_list(vocab: &Vocab, department: Option<&str>) -> Vec<String> {
    hotword_list_in(vocab, &Scope { department, ..Scope::default() })
}

/// The ordered, deduplicated word list for one scope: the block itself, the repo's other block names,
/// the sub's keywords, the department's phrases, the file's hotwords, then the built-in defaults.
/// At most [`MAX_WORDS`].
#[must_use]
pub fn hotword_list_in(vocab: &Vocab, scope: &Scope<'_>) -> Vec<String> {
    let dept = scope.department.map(str::trim).filter(|d| !d.is_empty());
    let phrases = dept.into_iter().flat_map(|d| {
        vocab.phrases.iter().filter(move |(pd, _)| pd.eq_ignore_ascii_case(d)).map(|(_, t)| t.clone()).take(DEPT_FIRST)
    });
    let block = scope.block.map(str::to_owned).into_iter();
    let ordered = block
        .chain(scope.repo_blocks.iter().cloned())
        .chain(scope.sub_keywords.iter().cloned())
        .chain(phrases)
        .chain(vocab.hotwords.iter().cloned())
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

/// A short natural sentence listing the words, within [`PROMPT_MAX_CHARS`]; empty for no words.
#[must_use]
pub fn build_prompt(words: &[String]) -> String {
    let mut out = String::from("Names and terms: ");
    let base = out.chars().count();
    let mut count = 0;
    for w in words.iter().take(MAX_WORDS) {
        let add = w.chars().count() + 2;
        if out.chars().count() + add > PROMPT_MAX_CHARS {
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
    debug_assert!(out.chars().count() > base);
    out.push('.');
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_when_no_file() {
        let words = hotword_list(&Vocab::default(), None);
        assert!(words.contains(&"hogwarts".to_owned()) && words.contains(&"بالقلم".to_owned()));
        assert!(words.contains(&"video".to_owned()));
    }

    #[test]
    fn department_phrases_come_first_and_dedupe() {
        let v = parse_vocab(
            r#"{"hotwords":["Kun","extra"],"phrases":[{"dept":"sales","phrase":"pricing"},{"dept":"video","phrase":"rough cut"},{"department":"sales","text":"Hogwarts"}]}"#,
        );
        let w = hotword_list(&v, Some("sales"));
        assert_eq!(&w[..2], ["pricing", "Hogwarts"]);
        assert_eq!(w.iter().filter(|x| x.eq_ignore_ascii_case("kun")).count(), 1);
        assert!(!w[..2].contains(&"rough cut".to_owned()));
    }

    #[test]
    fn prompt_is_capped() {
        let many: Vec<String> = (0..200).map(|i| format!("word-number-{i}-xxxxxxxxxx")).collect();
        let p = build_prompt(&many);
        assert!(p.chars().count() <= PROMPT_MAX_CHARS);
        assert!(p.ends_with('.') && p.starts_with("Names and terms: "));
        assert_eq!(build_prompt(&[]), "");
    }

    #[test]
    fn list_is_capped_and_strips_control_chars() {
        let v = Vocab { hotwords: (0..100).map(|i| format!("w{i}")).collect(), phrases: vec![] };
        assert_eq!(hotword_list(&v, None).len(), MAX_WORDS);
        assert_eq!(clean_word("a\u{0}b\n c"), "ab c");
    }

    #[test]
    fn scope_orders_block_repo_blocks_sub_then_department() {
        let v = parse_vocab(r#"{"hotwords":["extra"],"phrases":[{"dept":"tech","phrase":"deploy it"}]}"#);
        let blocks = vec!["admission".to_owned(), "finance".to_owned(), "gate".to_owned()];
        let subs = vec!["web".to_owned(), "الويب".to_owned()];
        let w = hotword_list_in(&v, &Scope { department: Some("tech"), repo_blocks: &blocks, block: Some("finance"), sub_keywords: &subs });
        assert_eq!(&w[..7], ["finance", "admission", "gate", "web", "الويب", "deploy it", "extra"]);
        assert_eq!(w.iter().filter(|x| x.as_str() == "finance").count(), 1);
        // No scope is the old list.
        assert_eq!(hotword_list_in(&v, &Scope::default()), hotword_list(&v, None));
        // Many block names still stop at the cap.
        let many: Vec<String> = (0..200).map(|i| format!("b{i}")).collect();
        assert_eq!(hotword_list_in(&v, &Scope { repo_blocks: &many, ..Scope::default() }).len(), MAX_WORDS);
    }

    #[test]
    fn blocks_and_sub_keywords_are_read_from_kuns_files() {
        let index = r#"{"blocks":{"hogwarts":{"finance":{},"admission":{"path":"x"}},"mkan":{}}}"#;
        assert_eq!(block_names_from_index(index, "hogwarts"), ["admission", "finance"]);
        assert_eq!(block_names_from_index(index, "souq"), Vec::<String>::new());
        assert_eq!(block_names_from_index("nope", "hogwarts"), Vec::<String>::new());
        let pack = r#"{"subs":[{"name":"web","keywords":{"en":["web","nextjs"],"ar":["الويب"]}},{"name":"ops","keywords":["ci","deploy"]}]}"#;
        assert_eq!(sub_keywords_from_pack(pack, "web"), ["web", "nextjs", "الويب"]);
        assert_eq!(sub_keywords_from_pack(pack, "ops"), ["ci", "deploy"]);
        assert_eq!(sub_keywords_from_pack(pack, "none"), Vec::<String>::new());
        assert_eq!(sub_keywords_from_pack("{", "web"), Vec::<String>::new());
    }

    #[test]
    fn plain_ids_are_path_safe() {
        assert_eq!(plain_id(Some(" web ")), Some("web"));
        assert_eq!(plain_id(Some("../x")), None);
        assert_eq!(plain_id(Some("")), None);
        assert_eq!(plain_id(Some(&"a".repeat(41))), None);
        assert_eq!(plain_id(None), None);
    }

    #[test]
    fn damaged_vocab_is_empty() {
        assert_eq!(parse_vocab("not json"), Vocab::default());
        assert_eq!(parse_vocab(r#"{"hotwords":5}"#), Vocab::default());
    }
}
