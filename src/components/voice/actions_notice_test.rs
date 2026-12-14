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

#[test]
fn nothing_missing_gives_no_windows_notice() {
    assert_eq!(win_notice_text(Some("ar"), &[]), None);
    assert_eq!(win_notice_text(None, &[]), None);
}

#[test]
fn a_missing_arabic_voice_is_named_in_the_page_language() {
    assert_eq!(
        win_notice_text(Some("en"), &["ar"]).as_deref(),
        Some("No Arabic voice is installed on this computer, so Arabic replies stay text. To add one: Settings → Time & language → Speech → Manage voices → Add voices → Arabic.")
    );
    assert_eq!(win_notice_text(None, &["ar"]), win_notice_text(Some("en"), &["ar"]), "English when the language is not known");
    assert_eq!(
        win_notice_text(Some("ar"), &["ar"]).as_deref(),
        Some("لا يوجد صوت عربي مثبّت على هذا الجهاز، فتبقى الردود العربية نصاً. لإضافته: الإعدادات ← الوقت واللغة ← الكلام ← إدارة الأصوات ← إضافة أصوات ← العربية.")
    );
}

#[test]
fn a_missing_english_voice_says_english() {
    let en = win_notice_text(Some("en"), &["en"]).expect("a notice");
    assert!(en.starts_with("No English voice is installed") && en.ends_with("Add voices → English."), "{en}");
    assert_eq!(
        win_notice_text(Some("ar"), &["en"]).as_deref(),
        Some("لا يوجد صوت إنجليزي مثبّت على هذا الجهاز، فتبقى الردود الإنجليزية نصاً. لإضافته: الإعدادات ← الوقت واللغة ← الكلام ← إدارة الأصوات ← إضافة أصوات ← الإنجليزية.")
    );
}

#[test]
fn both_languages_are_named_when_both_are_missing() {
    let en = win_notice_text(Some("en"), &["en", "ar"]).expect("a notice");
    assert!(en.starts_with("No English and Arabic voices are installed") && en.contains("English and Arabic replies stay text"), "{en}");
    assert!(en.ends_with("Add voices → English or Arabic."), "{en}");
    let ar = win_notice_text(Some("ar"), &["en", "ar"]).expect("a notice");
    assert!(ar.contains("عربي ولا إنجليزي") && ar.contains("العربية والإنجليزية"), "an Arabic page names both too: {ar}");
}

#[test]
fn windows_asks_about_both_voices_whatever_the_page_so_a_turn_in_the_other_language_is_not_a_surprise() {
    // The start-up check on Windows asks `every_language()`, not `asked(page)`: an English page with no Arabic voice is told.
    assert_eq!(every_language(), ["en", "ar"]);
    for page in [Some("en"), Some("ar"), None] {
        let text = win_notice_text(page, &["ar"]).expect("a notice");
        assert!(text.contains("Arabic") || text.contains("عربي"), "{text}");
    }
}
