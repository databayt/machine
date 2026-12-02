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

/// The ordered, deduplicated word list: the department's phrases, then the file's hotwords,
/// then the built-in defaults. At most [`MAX_WORDS`].
#[must_use]
pub fn hotword_list(vocab: &Vocab, department: Option<&str>) -> Vec<String> {
    let dept = department.map(str::trim).filter(|d| !d.is_empty());
    let first = dept.into_iter().flat_map(|d| {
        vocab.phrases.iter().filter(move |(pd, _)| pd.eq_ignore_ascii_case(d)).map(|(_, t)| t.clone()).take(DEPT_FIRST)
    });
    let mut out: Vec<String> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for w in first.chain(vocab.hotwords.iter().cloned()).chain(DEFAULTS.iter().map(|s| (*s).to_owned())) {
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
    fn damaged_vocab_is_empty() {
        assert_eq!(parse_vocab("not json"), Vocab::default());
        assert_eq!(parse_vocab(r#"{"hotwords":5}"#), Vocab::default());
    }
}
