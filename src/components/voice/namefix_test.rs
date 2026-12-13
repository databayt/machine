use super::*;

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
fn arabic_is_never_touched() {
    for text in ["في أي مكان", "سوق الخضار", "كن هادئاً", "شفاء عاجل", "افتح هوجورتس"] {
        assert_eq!(fix(text), text);
    }
}

#[test]
fn right_names_punctuation_and_spacing_stay() {
    let text = "hogwarts, mkan and databayt!  Then kun.";
    assert_eq!(fix(text), text);
    assert_eq!(fix(""), "");
    assert_eq!(fix("  data  bait "), "  data  bait ");
}
