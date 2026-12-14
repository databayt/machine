use std::fs;

use super::*;

/// A kun checkout with one department whose `pack.json` is `pack`.
fn kun_with(dept: &str, pack: &str) -> tempfile::TempDir {
    let kun = tempfile::tempdir().unwrap();
    let dir = kun.path().join("departments").join(dept);
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("pack.json"), pack).unwrap();
    kun
}

#[test]
fn own_data_may_talk() {
    assert!(live_verdict(Some(DataClass::Own), false).is_ok());
}

#[test]
fn a_private_department_gets_no_live_voice() {
    assert!(matches!(live_verdict(Some(DataClass::Private), false), Err(VoiceError::PrivateLive)));
}

#[test]
fn a_private_chat_gets_no_live_voice_in_any_department() {
    assert!(matches!(live_verdict(Some(DataClass::Own), true), Err(VoiceError::PrivateLive)));
    assert!(matches!(live_verdict(Some(DataClass::Private), true), Err(VoiceError::PrivateLive)));
}

#[test]
fn a_class_nobody_could_read_is_refused() {
    assert!(matches!(live_verdict(None, false), Err(VoiceError::ClassUnknown)));
    assert!(matches!(live_verdict(None, true), Err(VoiceError::ClassUnknown)));
}

#[test]
fn only_own_audio_goes_to_a_remote_engine() {
    assert!(may_leave(Some(DataClass::Own)));
    assert!(!may_leave(Some(DataClass::Private)));
    assert!(!may_leave(None));
}

#[test]
fn a_private_pack_is_refused_through_the_real_lookup() {
    let kun = kun_with("sales", r#"{"data":"private"}"#);
    let class = class_in(kun.path(), "sales");
    assert_eq!(class, Some(DataClass::Private));
    assert!(matches!(live_verdict(class, false), Err(VoiceError::PrivateLive)));
    assert!(!may_leave(class));
}

#[test]
fn an_own_pack_talks_through_the_real_lookup() {
    let kun = kun_with("video", r#"{"data":"own"}"#);
    let class = class_in(kun.path(), "video");
    assert!(live_verdict(class, false).is_ok());
    assert!(may_leave(class));
    // A pack that names no class is own data, as for every other guard in the app.
    let bare = kun_with("image", "{}");
    assert_eq!(class_in(bare.path(), "image"), Some(DataClass::Own));
}

#[test]
fn a_name_that_cannot_be_a_department_is_refused() {
    let kun = kun_with("sales", r#"{"data":"private"}"#);
    for bad in ["../sales", "sales/..", ""] {
        let class = class_in(kun.path(), bad);
        assert_eq!(class, None, "{bad:?}");
        assert!(matches!(live_verdict(class, false), Err(VoiceError::ClassUnknown)));
    }
}

#[test]
fn both_refusals_speak_arabic_and_english() {
    for e in [VoiceError::PrivateLive, VoiceError::ClassUnknown] {
        let said = e.to_string();
        assert!(said.contains(" · "), "{said}");
        assert!(said.chars().any(|c| ('\u{600}'..='\u{6FF}').contains(&c)), "{said}");
        assert!(said.chars().any(|c| c.is_ascii_alphabetic()), "{said}");
    }
}

#[test]
fn the_chat_goes_only_from_own_data_and_a_chat_that_said_it_is_not_private() {
    for (class, private, want) in [
        (Some(DataClass::Own), Some(false), true),
        (Some(DataClass::Own), Some(true), false),
        (Some(DataClass::Own), None, false),
        (Some(DataClass::Private), Some(false), false),
        (Some(DataClass::Private), Some(true), false),
        (Some(DataClass::Private), None, false),
        (None, Some(false), false),
        (None, Some(true), false),
        (None, None, false),
    ] {
        assert_eq!(chat_may_go(class, private), want, "{class:?} {private:?}");
    }
}
