use super::*;

fn v(id: &str, name: &str, locale: &str, quality: i64) -> VoiceInfo {
    VoiceInfo { id: id.into(), name: name.into(), locale: locale.into(), quality }
}

fn installed() -> Vec<VoiceInfo> {
    vec![
        v("com.apple.voice.compact.en-US.Samantha", "Samantha", "en-US", 1),
        v("com.apple.speech.synthesis.voice.Albert", "Albert", "en-US", 1),
        v("com.apple.voice.compact.ar-001.Maged", "Majed", "ar-001", 1),
        v("com.apple.siri.natural.Nora", "Nora", "en-US", 2),
    ]
}

#[test]
fn a_higher_quality_beats_a_better_name_and_premium_beats_enhanced_beats_compact() {
    assert_eq!(pick_voice(&installed(), "en").as_deref(), Some("com.apple.siri.natural.Nora"));
    let mut all = installed();
    all.push(v("premium.Daniel", "Daniel", "en-GB", 3));
    assert_eq!(pick_voice(&all, "en").as_deref(), Some("premium.Daniel"));
    all.push(v("enhanced.Ava", "Ava", "en-US", 2));
    assert_eq!(pick_voice(&all, "en").as_deref(), Some("premium.Daniel"), "premium still first");
    all.retain(|x| x.quality != 3);
    assert_eq!(pick_voice(&all, "en").as_deref(), Some("enhanced.Ava"), "a preferred name breaks a tie in quality");
}

#[test]
fn a_novelty_voice_is_never_chosen_even_when_it_is_all_there_is() {
    let only = vec![v("a", "Albert", "en-US", 3), v("b", "Bad News", "en-US", 3), v("c", "Fred", "en_US", 2), v("d", "x", "en-US", 3)];
    assert_eq!(pick_voice(&only[..3], "en"), None);
    let mut list = only;
    list.push(v("com.apple.eloquence.en-US.Reed", "Reed", "en-US", 3));
    list.push(v("com.apple.speech.synthesis.voice.Zarvox", "Zarvox", "en-US", 3));
    assert_eq!(pick_voice(&list, "en").as_deref(), Some("d"), "an unknown name is fine, a novelty one is not");
    assert_eq!(pick_voice(&[v("com.apple.eloquence.x", "Y", "en-US", 3)], "en"), None);
}

#[test]
fn arabic_picks_majed_compact_when_nothing_is_better() {
    assert_eq!(pick_voice(&installed(), "ar").as_deref(), Some("com.apple.voice.compact.ar-001.Maged"));
    let mut all = installed();
    all.push(v("laila", "Laila", "ar-001", 2));
    assert_eq!(pick_voice(&all, "ar").as_deref(), Some("laila"));
}

#[test]
fn a_voice_of_another_language_is_never_chosen() {
    let list = vec![v("fr", "Thomas", "fr-FR", 3), v("de", "Anna", "de_DE", 3)];
    assert_eq!(pick_voice(&list, "en"), None);
    assert_eq!(pick_voice(&installed(), "fr"), None);
    assert_eq!(pick_voice(&[v("en", "Samantha", "en-US", 1)], "ar"), None);
}

#[test]
fn names_then_regions_rank_inside_a_quality() {
    let list = vec![v("au", "Karen", "en-AU", 1), v("gb", "Karen", "en-GB", 1), v("us", "Karen", "en-US", 1)];
    assert_eq!(pick_voice(&list, "en").as_deref(), Some("us"));
    let list = vec![v("k", "Karen", "en-US", 1), v("d", "Daniel (English (UK))", "en-GB", 1)];
    assert_eq!(pick_voice(&list, "en").as_deref(), Some("d"));
}

fn win(name: &str, language: &str, default: bool) -> VoiceInfo {
    let id = format!(r"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Speech_OneCore\Voices\Tokens\MSTTS_V110_{}_{}", language.replace('-', ""), name.replace(' ', ""));
    win_voice(&id, name, language, default)
}

#[test]
fn a_windows_name_loses_its_microsoft_prefix_and_desktop_tail() {
    assert_eq!(win("Microsoft David", "en-US", false).name, "David");
    assert_eq!(win("Microsoft Naayf", "ar-SA", false).name, "Naayf");
    assert_eq!(win("Microsoft David Desktop", "en-US", false).name, "David");
    assert_eq!(win("Zira", "en-US", false).name, "Zira");
    assert_eq!(win("Microsoft Hoda", "ar-EG", false).locale, "ar-EG");
}

#[test]
fn a_windows_voice_is_ranked_by_default_then_natural_then_the_rest() {
    assert_eq!(win("Microsoft Zira", "en-US", true).quality, 3);
    assert_eq!(win("Microsoft Aria Online (Natural)", "en-US", false).quality, 2);
    assert_eq!(win("Microsoft Mark", "en-US", false).quality, 1);
}

#[test]
fn the_default_windows_voice_wins_for_its_language() {
    let list = vec![win("Microsoft Zira", "en-US", false), win("Microsoft David", "en-US", true), win("Microsoft Mark", "en-US", false)];
    assert_eq!(pick_voice(&list, "en"), Some(list[1].id.clone()));
}

#[test]
fn without_a_default_zira_is_english_and_naayf_is_arabic() {
    let list = vec![
        win("Microsoft Mark", "en-US", false),
        win("Microsoft David", "en-US", false),
        win("Microsoft Zira", "en-US", false),
        win("Microsoft Hoda", "ar-EG", false),
        win("Microsoft Naayf", "ar-SA", false),
    ];
    assert_eq!(pick_voice(&list, "en"), Some(list[2].id.clone()));
    assert_eq!(pick_voice(&list, "ar"), Some(list[4].id.clone()));
}

#[test]
fn english_only_gives_no_arabic_voice_and_a_default_arabic_voice_is_never_english() {
    let english = vec![win("Microsoft David", "en-US", true), win("Microsoft Zira", "en-US", false)];
    assert_eq!(pick_voice(&english, "ar"), None);
    let list = vec![win("Microsoft Hoda", "ar-EG", true), win("Microsoft Mark", "en-US", false)];
    assert_eq!(pick_voice(&list, "en"), Some(list[1].id.clone()));
    assert_eq!(pick_voice(&list, "ar"), Some(list[0].id.clone()));
    assert_eq!(pick_voice(&list[..1], "en"), None);
}
