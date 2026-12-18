use super::*;
use crate::voice::lexicon::Name;

fn fixed(v: &Vocab, scope: &Scope<'_>) -> Vec<String> {
    hotword_list_with(v, scope, &Lexicon::builtin())
}

fn lexicon_of(words: &[(&str, Kind)]) -> Lexicon {
    Lexicon::build(words.iter().map(|(w, kind)| Name { w: (*w).to_owned(), kind: *kind, also: vec![] }).collect(), &std::collections::BTreeMap::new(), &std::collections::HashSet::new())
}

#[test]
fn defaults_when_no_file() {
    let words = fixed(&Vocab::default(), &Scope::default());
    assert!(words.contains(&"hogwarts".to_owned()) && words.contains(&"بالقلم".to_owned()));
    assert!(words.contains(&"video".to_owned()));
}

#[test]
fn names_come_before_the_departments_phrases_and_dedupe() {
    let v = parse_vocab(
        r#"{"hotwords":["Kun","extra"],"phrases":[{"dept":"sales","phrase":"pricing"},{"dept":"video","phrase":"rough cut"},{"department":"sales","text":"Hogwarts"}]}"#,
    );
    let w = fixed(&v, &Scope { department: Some("sales"), ..Scope::default() });
    let at = |s: &str| w.iter().position(|x| x == s).unwrap_or(usize::MAX);
    assert!(at("hogwarts") < at("pricing"), "{w:?}");
    assert!(at("pricing") < at("extra"));
    assert_eq!(w.iter().filter(|x| x.eq_ignore_ascii_case("kun")).count(), 1);
    assert!(!w.contains(&"rough cut".to_owned()));
}

#[test]
fn prompt_is_capped() {
    let many: Vec<String> = (0..200).map(|i| format!("word-number-{i}-xxxxxxxxxx")).collect();
    let p = build_prompt(&many);
    assert!(p.chars().count() <= PROMPT_MAX_CHARS);
    assert!(est_tokens(&p) <= HOT_EST + 2);
    assert!(p.ends_with('.') && p.starts_with("Names and terms: "));
    assert_eq!(build_prompt(&[]), "");
}

#[test]
fn list_is_capped_and_strips_control_chars() {
    let v = Vocab { hotwords: (0..100).map(|i| format!("w{i}")).collect(), phrases: vec![] };
    assert_eq!(fixed(&v, &Scope::default()).len(), MAX_WORDS);
    assert_eq!(clean_word("a\u{0}b\n c"), "ab c");
}

#[test]
fn scope_orders_block_repo_blocks_sub_then_names_then_department() {
    let v = parse_vocab(r#"{"hotwords":["zzextra"],"phrases":[{"dept":"tech","phrase":"deploy it"}]}"#);
    let blocks = vec!["admission".to_owned(), "finance".to_owned(), "gate".to_owned()];
    let subs = vec!["web".to_owned(), "الويب".to_owned()];
    let lex = lexicon_of(&[("Tarvelin", Kind::Person), ("Brightwater", Kind::Client), ("Hogwarts", Kind::Product)]);
    let w = hotword_list_with(&v, &Scope { department: Some("tech"), repo_blocks: &blocks, block: Some("finance"), sub_keywords: &subs }, &lex);
    // Products, then people, then clients (the built-in products follow kun's).
    let head = &w[..5];
    assert_eq!(head, ["finance", "admission", "gate", "web", "الويب"]);
    let tail: Vec<&str> = w[5..].iter().map(String::as_str).collect();
    let at = |s: &str| tail.iter().position(|x| *x == s).unwrap_or(usize::MAX);
    assert!(at("Hogwarts") < at("Tarvelin") && at("Tarvelin") < at("Brightwater") && at("Brightwater") < at("deploy it") && at("deploy it") < at("zzextra"), "{tail:?}");
    assert_eq!(w.iter().filter(|x| x.as_str() == "finance").count(), 1);
    // Many block names still stop at the cap, and leave room for the names.
    let many: Vec<String> = (0..200).map(|i| format!("b{i}")).collect();
    let w = hotword_list_with(&v, &Scope { repo_blocks: &many, ..Scope::default() }, &lex);
    assert!(w.len() <= MAX_WORDS && w.len() > 30);
    assert_eq!(w.iter().filter(|x| x.starts_with('b') && x[1..].chars().all(|c| c.is_ascii_digit())).count(), BLOCKS_FIRST);
    assert!(w.contains(&"Tarvelin".to_owned()));
}

#[test]
fn ordinary_words_of_the_file_are_dropped() {
    let v = parse_vocab(r#"{"hotwords":["app","school","test","docs","block","image","marketing","machine","code","crm","mcp","saas","Next.js","مدرسه","zzcustom"]}"#);
    let w = fixed(&v, &Scope::default());
    for gone in ["app", "school", "test", "docs", "block", "machine", "code", "مدرسه"] {
        assert!(!w.contains(&gone.to_owned()), "{gone}");
    }
    for kept in ["crm", "mcp", "saas", "Next.js", "zzcustom"] {
        assert!(w.contains(&kept.to_owned()), "{kept}");
    }
    // A name of the lexicon stays even when it is an ordinary word.
    let lex = lexicon_of(&[("Block", Kind::Product)]);
    assert!(hotword_list_with(&parse_vocab(r#"{"hotwords":["block"]}"#), &Scope::default(), &lex).iter().any(|x| x.eq_ignore_ascii_case("block")));
}

#[test]
fn the_estimate_is_an_upper_bound_of_what_machine_226_measured() {
    // 60 hotwords of 470 characters: 135 tokens. The same count of characters here.
    let hot: String = "abcdefg ".repeat(59).chars().take(470).collect();
    assert_eq!(hot.chars().count(), 470);
    assert!(est_tokens(&hot) >= 135);
    let english = "a".repeat(328);
    assert!(est_tokens(&hot) + est_tokens(&english) >= 195);
    let arabic = "ب".repeat(329);
    assert!(est_tokens(&hot) + est_tokens(&arabic) >= 307);
}

#[test]
fn the_names_prompt_fits_its_share() {
    let lex = lexicon_of(&(0..80).map(|i| (Box::leak(format!("Clientname{i}x").into_boxed_str()) as &str, Kind::Client)).collect::<Vec<_>>());
    let p = build_prompt(&hotword_list_with(&Vocab::default(), &Scope::default(), &lex));
    assert!(est_tokens(&p) <= HOT_EST + 2, "{}", est_tokens(&p));
    // The most important words are the ones that stay.
    assert!(p.contains("hogwarts") || p.contains("Clientname0x"));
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
