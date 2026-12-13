use super::*;

#[test]
fn only_compact_voices_or_none_give_the_hint() {
    assert!(wants_notice(&[Some(1)]));
    assert!(wants_notice(&[None]));
    assert!(wants_notice(&[Some(1), None]));
    assert!(!wants_notice(&[Some(2)]));
    assert!(!wants_notice(&[Some(3)]));
}

#[test]
fn an_unknown_language_gives_the_hint_only_when_both_are_poor() {
    assert!(wants_notice(&[Some(1), Some(1)]));
    assert!(!wants_notice(&[Some(3), Some(1)]), "one good voice is enough when either language may come");
    assert_eq!(asked(None), ["en", "ar"]);
    assert_eq!(asked(Some("ar")), ["ar"]);
}

#[test]
fn the_text_follows_the_conversation_language() {
    assert!(notice_text(Some("ar")).starts_with("عشان صوت أطبع"));
    assert!(notice_text(Some("en")).starts_with("For a more natural voice"));
    assert!(notice_text(None).contains("Premium"));
}
