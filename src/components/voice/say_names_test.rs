use super::*;

fn ar(text: &str) -> String {
    for_voice(text, "ar").into_owned()
}

#[test]
fn each_name_alone_is_said_in_arabic() {
    for (name, said) in SPOKEN {
        assert_eq!(ar(name), *said, "{name}");
    }
    assert_eq!(ar("kun"), "كُن");
    assert_eq!(ar("databayt"), "داتا بيت");
}

#[test]
fn a_name_inside_an_arabic_sentence() {
    assert_eq!(ar("افتح hogwarts الآن"), "افتح هوغوارتس الآن");
    assert_eq!(ar("mkan و souq جاهزان"), "مكان و سوق جاهزان");
    assert_eq!(ar("شغّل codebase ثم databayt"), "شغّل كود بيس ثم داتا بيت");
}

#[test]
fn case_does_not_matter() {
    assert_eq!(ar("Hogwarts"), "هوغوارتس");
    assert_eq!(ar("KUN"), "كُن");
    assert_eq!(ar("DataBayt"), "داتا بيت");
}

#[test]
fn a_name_inside_a_longer_word_is_left() {
    for text in ["kunafa", "mkandinsky", "preshifa", "mykun", "souqs", "codebases", "xhogwarts"] {
        assert!(matches!(for_voice(text, "ar"), Cow::Borrowed(_)), "{text}");
    }
}

#[test]
fn a_name_in_a_url_or_a_path_is_left() {
    for text in ["https://kun.databayt.org", "افتح ~/kun/docs", "see kun.md", "/Users/x/hogwarts/src", "a@databayt.org", "kun_2", "kun2", "kun-cli", "localhost:3000 kun://x", "kun:8080"] {
        assert_eq!(ar(text), text);
    }
}

#[test]
fn a_sentences_own_full_stop_does_not_hide_a_name() {
    assert_eq!(ar("هذا kun."), "هذا كُن.");
    assert_eq!(ar("kun. ثم hogwarts"), "كُن. ثم هوغوارتس");
    assert_eq!(ar("افتح (mkan)"), "افتح (مكان)");
}

#[test]
fn an_english_turn_is_untouched_and_borrowed() {
    for lang in ["en", "", "ar-SD"] {
        assert!(matches!(for_voice("Open hogwarts and mkan.", lang), Cow::Borrowed(_)), "{lang}");
    }
}

#[test]
fn a_sentence_with_no_name_is_borrowed() {
    assert!(matches!(for_voice("مرحبا بك في المنزل", "ar"), Cow::Borrowed(_)));
    assert!(matches!(for_voice("", "ar"), Cow::Borrowed(_)));
    assert!(matches!(for_voice("open the database", "ar"), Cow::Borrowed(_)));
}

#[test]
fn punctuation_and_spacing_next_to_a_name_survive() {
    assert_eq!(ar("hogwarts،"), "هوغوارتس،");
    assert_eq!(ar("«mkan»؟ نعم!"), "«مكان»؟ نعم!");
    assert_eq!(ar("  databayt  و  kun  "), "  داتا بيت  و  كُن  ");
}
