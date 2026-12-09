use super::{corrector::index_size, *};

#[test]
fn fixes_common_typos() {
    assert_eq!(fix("teh").as_deref(), Some("the"));
    assert_eq!(fix("recieve").as_deref(), Some("receive"));
    assert_eq!(fix("langauge").as_deref(), Some("language"));
    assert_eq!(fix("definately").as_deref(), Some("definitely"));
}

#[test]
fn keeps_the_case_of_the_first_letter() {
    assert_eq!(fix("Teh").as_deref(), Some("The"));
    assert_eq!(fix("Recieve").as_deref(), Some("Receive"));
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
