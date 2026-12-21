use super::{corrector::index_size, *};

#[test]
fn fixes_common_typos() {
    assert_eq!(fix("teh").as_deref(), Some("the"));
    // "recieve" is left alone on purpose: a two-edit word (relieve) is nearly as common as receive.
    assert_eq!(fix("recieve"), None);
    assert_eq!(fix("langauge").as_deref(), Some("language"));
    assert_eq!(fix("definately").as_deref(), Some("definitely"));
}

#[test]
fn keeps_the_case_of_the_first_letter() {
    assert_eq!(fix("Teh").as_deref(), Some("The"));
    assert_eq!(fix("Definately").as_deref(), Some("Definitely"));
}

#[test]
fn leaves_what_it_is_not_sure_of() {
    assert_eq!(fix("hogwarts"), None, "an unknown proper noun");
    assert_eq!(fix("kunnn"), None);
    assert_eq!(fix("API"), None, "all caps");
    assert_eq!(fix("TEH"), None, "all caps");
    assert_eq!(fix("ok"), None, "too short");
    assert_eq!(fix("the"), None, "already a word");
    assert_eq!(fix("iPhone"), None, "mixed case");
    assert_eq!(fix("GitHub"), None, "mixed case");
    assert_eq!(fix("v2ray"), None, "not alphabetic");
    assert_eq!(fix("مرحبا"), None, "Arabic is not covered");
    assert_eq!(fix(""), None);
}

#[test]
fn two_edits_need_six_letters_and_no_capital() {
    assert_eq!(fix("tehm"), None, "short: one edit at most");
    assert_eq!(fix("wich"), None, "which or with: no runner-up 5x behind");
    // A capitalised word may be a name: two edits are not enough.
    for w in ["Recieveing", "Definatly", "Langaugee", "Seperatly"] {
        assert_eq!(fix(w), None, "{w}");
    }
    assert_eq!(fix("recieveing").as_deref(), Some("receiving"));
    assert_eq!(fix("definatly").as_deref(), Some("definitely"));
    assert_eq!(fix("accomodation").as_deref(), Some("accommodation"));
}

#[test]
fn the_index_is_big_enough() {
    assert!(index_size() > 29_000);
}

#[test]
fn leaves_valid_words_the_history_showed_it_changing() {
    for w in [
        "href", "async", "catalog", "favorite", "colored", "dashboards", "roadmap", "backend", "aws", "otp", "cta", "viewport",
        "fullname", "foreach", "unmount", "enrollment", "themself",
    ] {
        assert_eq!(fix(w), None, "{w}");
    }
}

#[test]
fn fixes_the_typos_that_are_sure() {
    for (typo, right) in [
        ("teh", "the"),
        ("desgin", "design"),
        ("vedios", "videos"),
        ("detials", "details"),
        ("langauge", "language"),
        ("wdith", "width"),
        ("peice", "piece"),
        ("seperate", "separate"),
        ("tottaly", "totally"),
        ("delopy", "deploy"),
    ] {
        assert_eq!(fix(typo).as_deref(), Some(right), "{typo}");
    }
}

/// Parity with the Python tuning: `SPELL_WORDS=<file of words> cargo test spell -- --ignored --nocapture` prints `word->fix`.
#[test]
#[ignore = "reads SPELL_WORDS; prints word->fix lines for a diff against the Python reference"]
fn print_fixes_for_a_word_list() {
    let path = std::env::var("SPELL_WORDS").expect("SPELL_WORDS");
    for w in std::fs::read_to_string(path).expect("word list").split_whitespace() {
        if let Some(f) = fix(w) {
            println!("PARITY {w}->{f}");
        }
    }
}

#[test]
fn a_real_word_is_known_and_a_typo_is_not() {
    for w in ["were", "main", "cost", "reads", "Recorded", "lanes", "refacing"] {
        assert!(is_real(w), "{w}");
    }
    for w in ["promt", "desgin", "teh", "hogwart", "", "\u{645}\u{62f}\u{631}\u{633}\u{629}"] {
        assert!(!is_real(w), "{w}");
    }
}
