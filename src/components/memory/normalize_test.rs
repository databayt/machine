use super::*;

#[test]
fn tashkeel_and_tatweel_are_stripped() {
    assert_eq!(normalize("مَدْرَسَةٌ"), "مدرسه");
    assert_eq!(normalize("كـــتاب"), "كتاب");
    assert_eq!(normalize("الله\u{0670}"), "الله");
}

#[test]
fn alef_ya_and_ta_marbuta_are_unified() {
    assert_eq!(normalize("أحمد إبراهيم آدم"), "احمد ابراهيم ادم");
    assert_eq!(normalize("مستشفى"), "مستشفي");
    assert_eq!(normalize("المدرسة"), "المدرسه");
}

#[test]
fn latin_is_lowercased_and_mixed_text_survives() {
    assert_eq!(normalize("Hogwarts مدرسةٌ SSPL"), "hogwarts مدرسه sspl");
}

#[test]
fn the_same_word_in_two_spellings_folds_to_one_term() {
    assert_eq!(terms("المدرسة"), terms("مَدْرَسَه"));
    assert_eq!(terms("أبو بكر"), terms("ابو بكر"));
}

#[test]
fn the_article_is_cut_only_from_long_words() {
    assert_eq!(terms("الطلاب"), vec!["طلاب"]);
    // «الله» and «الي» keep their letters
    assert_eq!(terms("الله"), vec!["الله"]);
}

#[test]
fn terms_drop_punctuation_one_letter_words_and_repeats() {
    assert_eq!(terms("Pilot, price! a pilot — 24 SAR؟"), vec!["pilot", "price", "24", "sar"]);
    assert_eq!(terms("  ?! ").len(), 0);
}

#[test]
fn fold_joins_terms_with_spaces() {
    assert_eq!(fold("The Win Horse، الحصان الرابح"), "the win horse حصان رابح");
}
