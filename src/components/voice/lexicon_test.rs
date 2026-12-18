use super::*;
use crate::voice::namefix::tests::invented;

/// Ordinary sentences in both languages, and the names the lexicon holds said right: none of them may change.
pub(crate) const EVERYDAY: &[&str] = &[
    "Please open the settings and turn it off",
    "I can do that tomorrow",
    "Send the invoice to the school before Friday",
    "What time is the meeting with the team",
    "The database table needs a new column",
    "Can you soak the beans overnight",
    "Where is the nearest market",
    "She shifted the schedule to the afternoon",
    "Let us deploy the app and run the tests",
    "Write a short note about the project plan",
    "He said the data is ready for review",
    "We hog the line when the server is slow",
    "Warts and all, it works",
    "Remind me to call my mother at six",
    "The weather is lovely in the morning",
    "Fix the login page and push it",
    "Add a button to the top of the form",
    "Read the docs before you build it",
    "This is a bright idea for the week",
    "Show me the latest report please",
    "Open the file in the editor",
    "How many students are in the class",
    "The price is fifty dollars a month",
    "Thanks, that is all for today",
    "افتح الإعدادات وأطفئ الصوت",
    "في أي مكان تريد أن نلتقي",
    "اذهب إلى السوق واشتر الخضار",
    "كن هادئاً أثناء الاجتماع",
    "أتمنى له الشفاء العاجل",
    "اكتب الملاحظة بالقلم الأزرق",
    "متى يبدأ الدرس غداً",
    "أرسل الفاتورة إلى المدرسة قبل الجمعة",
    "كم طالباً في الصف",
    "هذا المكان جميل جداً",
    "ذهبنا إلى السوق الكبير بالأمس",
    "الطقس جميل هذا الصباح",
    "شكراً لك، هذا كل شيء اليوم",
    "ما رأيك في هذا الاقتراح",
    "افتح الملف في المحرر",
    "سنلتقي في المكان نفسه يوم الأحد",
    "tell Tarvelin the invoice is ready",
    "Brightwater Academy opens at eight",
    "قال كلمندار إنه سيحضر",
    "hogwarts and mkan and databayt and kun",
];

#[test]
fn everyday_sentences_come_out_unchanged() {
    assert!(EVERYDAY.len() >= 40);
    for lex in [Lexicon::builtin(), invented()] {
        for text in EVERYDAY {
            assert_eq!(super::namefix::fix_with(text, &lex), *text, "{text}");
        }
    }
}

#[test]
fn built_in_names_lead_and_kuns_come_first() {
    let lex = invented();
    assert_eq!(lex.names[0].w, "Hogwarts");
    assert_eq!(lex.names.iter().filter(|n| n.w.eq_ignore_ascii_case("hogwarts")).count(), 1);
    assert!(lex.names.iter().any(|n| n.w == "mkan"));
}

#[test]
fn removal_subtracts_a_pair() {
    let dict: std::collections::BTreeMap<String, String> = [("zorv".to_owned(), "Tarvelin".to_owned())].into();
    let names = vec![Name { w: "Tarvelin".into(), kind: Kind::Person, also: vec![] }];
    let with = Lexicon::build(names.clone(), &dict, &HashSet::new());
    assert_eq!(with.learned.len(), 1);
    let gone: HashSet<Pair> = [Pair { heard: "zorv".into(), written: "Tarvelin".into() }].into();
    let without = Lexicon::build(names, &dict, &gone);
    assert!(without.learned.is_empty());
    assert_eq!(super::namefix::fix_with("zorv", &without), "zorv");
}

#[test]
fn one_school_is_never_written_as_another() {
    let school = |w: &str| Name { w: w.into(), kind: Kind::Client, also: vec![] };
    let lex = Lexicon::build(vec![school("مدارس الوافي"), school("Alnoor Valley")], &BTreeMap::new(), &HashSet::new());
    for said in ["كلمت مدارس الوادي امبارح", "I called Alnoor Galley today", "I called Alnoor Valleys today"] {
        assert_eq!(namefix::fix_with(said, &lex), said);
    }
}

#[test]
fn a_plural_and_an_ordinary_word_are_not_mishearings() {
    let names = vec![Name { w: "video".into(), kind: Kind::Department, also: vec![] }];
    let dict = [("vimeo".to_owned(), "video".to_owned())].into();
    let lex = Lexicon::build(names, &dict, &HashSet::new());
    assert!(lex.learned.is_empty());
    assert_eq!(namefix::fix_with("Vimeo has two codebases", &lex), "Vimeo has two codebases");
}

#[test]
fn many_clients_do_not_push_the_department_words_out() {
    let names = (0..50).map(|i| Name { w: format!("School {}{}", char::from(b'a' + i / 26), char::from(b'a' + i % 26)), kind: Kind::Client, also: vec![] }).collect();
    let lex = Lexicon::build(names, &BTreeMap::new(), &HashSet::new());
    let vocab = crate::voice::hotwords::Vocab { hotwords: vec!["Playwright".into()], phrases: vec![("tech".into(), "fix the build".into())] };
    let scope = crate::voice::hotwords::Scope { department: Some("tech"), ..Default::default() };
    let list = crate::voice::hotwords::hotword_list_with(&vocab, &scope, &lex);
    assert!(list.contains(&"fix the build".to_owned()) && list.contains(&"Playwright".to_owned()));
}

#[test]
fn names_of_people_and_clients_stay_on_this_computer() {
    let name = |w: &str, kind| Name { w: w.into(), kind, also: vec![] };
    let lex = Lexicon::build(
        vec![name("Hogwarts", Kind::Product), name("Tarvelin", Kind::Person), name("مدارس الوافي", Kind::Client)],
        &BTreeMap::new(),
        &HashSet::new(),
    );
    let words: Vec<String> = ["admission", "Hogwarts", "tarvelin", "مدارس الوافي", "Next.js"].map(str::to_owned).into();
    assert_eq!(lex.shareable(&words), ["admission", "Hogwarts", "Next.js"]);
}

#[test]
fn kinds_are_read_leniently() {
    assert_eq!(Kind::parse(" Person "), Kind::Person);
    assert_eq!(Kind::parse("what"), Kind::Other);
}

/// Counts only, never a word: how the real files on this computer behave. `cargo test --lib real_files -- --ignored --nocapture`.
#[test]
#[ignore = "reads the real ~/.kun"]
fn real_files_counts() {
    let machine = crate::pack::machine_dir().unwrap();
    let raw = std::fs::read_to_string(machine.parent().unwrap().join("gate-vocab.json")).unwrap();
    let dict = super::super::lexicon_load::dictionary_of(&raw);
    let lex = super::super::lexicon_load::load_from(&machine);
    let ar = lex.learned.iter().filter(|p| !p.heard.is_ascii()).count();
    println!("dictionary pairs {}, admitted {} ({} Arabic), names {}", dict.len(), lex.learned.len(), ar, lex.names.len());
    let (mut texts, mut changed) = (0, 0);
    let bench = dirs::home_dir().unwrap().join(".kun/voice-bench");
    for e in std::fs::read_dir(bench).unwrap().flatten().filter(|e| e.path().extension().is_some_and(|x| x == "txt")) {
        let Ok(t) = std::fs::read_to_string(e.path()) else { continue };
        texts += 1;
        changed += usize::from(super::super::namefix::fix_with(&t, &lex) != t);
    }
    println!("reference texts {texts}, changed by the fix {changed}");
    let hot = vec_len(&crate::voice::hotwords::load_vocab(machine.parent().unwrap()));
    println!("file hotwords {} -> kept {}", hot.0, hot.1);
}

fn vec_len(v: &crate::voice::hotwords::Vocab) -> (usize, usize) {
    let lex = super::super::lexicon_load::load_from(&crate::pack::machine_dir().unwrap());
    let list = crate::voice::hotwords::hotword_list_with(v, &crate::voice::hotwords::Scope::default(), &lex);
    (v.hotwords.len(), list.iter().filter(|w| v.hotwords.contains(w)).count())
}

/// Everyday text must come out as it went in: every line of `KUN_FIX_CORPUS` the real lexicon would change is printed.
/// `KUN_FIX_CORPUS=<file> cargo test --lib real_corpus -- --ignored --nocapture`
#[test]
#[ignore = "reads this computer's own files"]
fn real_corpus_changes() {
    let lex = super::super::lexicon_load::load_from(&crate::pack::machine_dir().unwrap());
    let text = std::fs::read_to_string(std::env::var("KUN_FIX_CORPUS").unwrap()).unwrap();
    let (mut words, mut lines) = (0, 0);
    for line in text.lines() {
        words += line.split_whitespace().count();
        let fixed = namefix::fix_with(line, &lex);
        if fixed != line {
            lines += 1;
            let differ: Vec<_> = line.split_whitespace().filter(|w| !fixed.contains(w)).collect();
            println!("CHANGED {differ:?}");
        }
    }
    println!("{words} words, {lines} lines changed");
}
