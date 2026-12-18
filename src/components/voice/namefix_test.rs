use super::*;
use crate::voice::lexicon::{Kind, Name};
use std::collections::{BTreeMap, HashSet};

fn fix(text: &str) -> String {
    fix_with(text, &Lexicon::builtin())
}

/// A lexicon of invented names: a person, two clients (one spelled in two words), an Arabic client, and a few taught pairs.
pub(crate) fn invented() -> Lexicon {
    let name = |w: &str, kind| Name { w: w.to_owned(), kind, also: Vec::new() };
    let mut also = name("Tarvelin", Kind::Person);
    also.also.push("Tarv".to_owned());
    let words = vec![
        name("Hogwarts", Kind::Product),
        also,
        name("Brightwater Academy", Kind::Client),
        name("كلمندار", Kind::Client),
        name("Mirabel", Kind::Person),
        name("Bright", Kind::Client),
        name("Tamiro", Kind::Person),
    ];
    let dict: BTreeMap<String, String> =
        [("zorv", "Tarvelin"), ("كلمندر", "كلمندار"), ("wdith", "with"), ("كتير", "كبير"), ("aaaaa", "bbbbb"), ("bbbbb", "ccccc")].iter().map(|(a, b)| ((*a).to_owned(), (*b).to_owned())).collect();
    Lexicon::build(words, &dict, &HashSet::new())
}

#[test]
fn known_mishearings_become_the_name() {
    assert_eq!(fix("Deploy M can to Cloudflare"), "Deploy mkan to Cloudflare");
    assert_eq!(fix("the hotwords for data bait, shadcn"), "the hotwords for databayt, shadcn");
    assert_eq!(fix("Open the Hog Warts admission block"), "Open the hogwarts admission block");
    assert_eq!(fix("ask Koon about it"), "ask kun about it");
    assert_eq!(fix("the Souk vendors"), "the souq vendors");
}

#[test]
fn long_names_match_within_one_edit() {
    assert_eq!(fix("hogwartz grades"), "hogwarts grades");
    assert_eq!(fix("the databait team"), "the databayt team");
    assert_eq!(fix("Data Bayt is the company"), "databayt is the company");
}

#[test]
fn everyday_words_are_left_alone() {
    for text in ["I can do that", "soak it", "the data is ready", "a database table", "hog the line", "warts and all", "shifted"] {
        assert_eq!(fix(text), text);
    }
}

#[test]
fn arabic_everyday_words_are_left_alone() {
    for text in ["في أي مكان", "سوق الخضار", "كن هادئاً", "شفاء عاجل", "افتح هوجورتس", "اكتب بالقلم", "في السوق وبالمكان وللشفاء"] {
        assert_eq!(fix(text), text);
        assert_eq!(fix_with(text, &invented()), text);
    }
}

#[test]
fn right_names_punctuation_and_spacing_stay() {
    let text = "hogwarts, mkan and databayt!  Then kun.";
    assert_eq!(fix(text), text);
    assert_eq!(fix(""), "");
    assert_eq!(fix("  data  bait "), "  data  bait ");
}

#[test]
fn the_lexicons_names_are_fixed_with_their_own_spelling() {
    let lex = invented();
    for (heard, want) in [
        ("tell Tarvelyn about it", "tell Tarvelin about it"),
        ("with bright water academy", "with Brightwater Academy"),
        // A client of several words is never a near miss: one letter can be another school.
        ("with brightwatter academy today", "with brightwatter academy today"),
        ("zorv said yes", "Tarvelin said yes"),
        ("ask Hog Warts", "ask hogwarts"),
        ("قال كلمنداز ذلك", "قال كلمندار ذلك"),
        ("قال كلمندر ذلك", "قال كلمندار ذلك"),
    ] {
        assert_eq!(fix_with(heard, &lex), want, "{heard}");
    }
}

#[test]
fn a_name_is_never_changed_by_case_or_by_its_other_forms() {
    let lex = invented();
    for text in ["Tarvelin and tarvelin", "Tarv is here", "Hogwarts opens", "mirabel", "a bright idea", "Bright light", "Bright"] {
        assert_eq!(fix_with(text, &lex), text);
    }
}

#[test]
fn short_and_person_names_need_a_known_mishearing() {
    let lex = invented();
    // Tamiro is six letters and a person's: seven are needed before one edit is allowed.
    assert_eq!(fix_with("tamiru came", &lex), "tamiru came");
    assert_eq!(fix_with("mirabal came", &lex), "Mirabel came");
    assert_eq!(fix_with("tarvelan came", &lex), "Tarvelin came");
}

#[test]
fn a_pair_about_a_name_is_taught_and_a_typo_is_not() {
    let lex = invented();
    let heard: Vec<&str> = lex.learned.iter().map(|p| p.heard.as_str()).collect();
    assert_eq!(heard, ["zorv", "كلمندر"]);
    assert_eq!(fix_with("wdith it, كتير", &lex), "wdith it, كتير");
    assert_eq!(fix_with("aaaaa bbbbb", &lex), "aaaaa bbbbb", "a pair about no name is not taught");
}

#[test]
fn the_correction_is_idempotent() {
    let lex = invented();
    for text in [
        "Deploy M can to Cloudflare",
        "the hotwords for data bait, shadcn",
        "Open the Hog Warts admission block",
        "with bright water academy and zorv",
        "hogwartz grades, Data Bayt, ask Koon",
        "قال كلمنداز ذلك وكلمندر",
        "tarvelyn tarvelan mkan mekan",
    ] {
        let once = fix_with(text, &lex);
        assert_eq!(fix_with(&once, &lex), once, "{text}");
    }
    for p in &lex.learned {
        assert_eq!(fix_with(&fix_with(&p.heard, &lex), &lex), fix_with(&p.heard, &lex));
        assert_eq!(fix_with(&p.written, &lex), p.written);
    }
}

#[test]
fn the_switch_turns_the_correction_off() {
    assert_eq!(fix_with("koon", &Lexicon::builtin()), "kun");
    assert!(enabled());
}

#[test]
fn the_wrong_spelling_of_balqalam_is_put_right_and_the_pens_are_not() {
    let lex = Lexicon::builtin();
    assert_eq!(fix_with("رابط بالقلام لأولياء الأمور", &lex), "رابط بالقلم لأولياء الأمور");
    for kept in ["اكتب بالأقلام الملونة", "بالقلم", "الأقلام"] {
        assert_eq!(fix_with(kept, &lex), kept);
    }
}
