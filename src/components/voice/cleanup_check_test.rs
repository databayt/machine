use std::collections::HashSet;

use super::{check, sounds};

fn names() -> HashSet<String> {
    ["hogwarts", "mkan", "kun", "databayt", "مدارسالوادي", "مدارسالوافي"].map(str::to_owned).into()
}

fn text(heard: &str, answer: &str) -> Option<String> {
    check(heard, answer, &names()).map(|c| c.text)
}

#[test]
fn a_translation_is_refused_whole() {
    // Haiku, 22 Dec: about the same length, so the length check let it through.
    assert_eq!(text("افتح صفحة المبيعات وشوف آخر الردود", "Open the sales section and see the latest replies"), None);
    assert_eq!(text("open the sales page now", "افتح صفحة المبيعات الآن"), None);
}

#[test]
fn a_real_correction_is_kept() {
    for (heard, fixed) in [
        ("Ask Klog Kog to review the Tory build", "Ask Claude Code to review the Tauri build"),
        ("Add a Shadpen dialog to the page", "Add a shadcn dialog to the page"),
        ("Open them can listing", "Open the mkan listing"),
        ("deploy the hog warts app", "deploy the hogwarts app"),
        ("لخصا لي ما حدثا اليوم", "لخص لي ما حدث اليوم"),
        // One script for the other, when it is the same word by ear.
        ("راجع قبل ما نعمل ميرض", "راجع قبل ما نعمل merge"),
        ("أعمل ديتلوي للتطبيق", "أعمل deploy للتطبيق"),
    ] {
        assert_eq!(text(heard, fixed).as_deref(), Some(fixed), "{heard}");
    }
}

#[test]
fn a_bad_change_is_refused_and_the_good_one_beside_it_stays() {
    // A word nobody said, beside a right one.
    let c = check("راجع مدرسة النور في الطبيق اليوم", "راجع مدرسة النور أونلاين في التطبيق اليوم", &names()).unwrap();
    assert_eq!((c.text.as_str(), c.kept, c.refused), ("راجع مدرسة النور في التطبيق اليوم", 1, 1));
    // Another word for the same thing is a rewrite.
    assert_eq!(text("send the bill to the school today", "send the invoice to the school today").as_deref(), Some("send the bill to the school today"));
    // One Arabic word put in English.
    assert_eq!(text("افتح صفحة المبيعات الآن", "Open صفحة المبيعات الآن").as_deref(), Some("افتح صفحة المبيعات الآن"));
}

#[test]
fn a_known_name_is_never_changed_for_another() {
    assert_eq!(text("اتصل على مدارس الوادي اليوم", "اتصل على مدارس الوافي اليوم").as_deref(), Some("اتصل على مدارس الوادي اليوم"));
    assert_eq!(text("open kun and wait", "open mkan and wait").as_deref(), Some("open kun and wait"));
    // Two letters give too little to tell a name by.
    assert_eq!(text("run ka on the page", "run kun on the page").as_deref(), Some("run ka on the page"));
}

#[test]
fn numbers_and_a_no_are_the_speakers_own() {
    assert_eq!(text("send 15 letters", "send 50 letters").as_deref(), Some("send 15 letters"));
    assert_eq!(text("do not run it on production", "do now run it on production").as_deref(), Some("do not run it on production"));
    assert_eq!(text("ولا ترسلها لا الآن", "ولا ترسلها الآن").as_deref(), Some("ولا ترسلها لا الآن"));
}

#[test]
fn only_a_repeat_or_a_filler_may_go() {
    assert_eq!(text("open um the the page", "open the page").as_deref(), Some("open the page"));
    assert_eq!(text("open the sales page", "open the page").as_deref(), Some("open the sales page"));
}

#[test]
fn case_and_punctuation_are_the_models() {
    let c = check("open next.js docs", "Open Next.js docs.", &names()).unwrap();
    assert_eq!((c.text.as_str(), c.kept, c.refused), ("Open Next.js docs.", 0, 0));
    assert_eq!(check("", "x", &names()), None);
    assert_eq!(check("x", "  ", &names()), None);
}

#[test]
fn the_two_scripts_meet_in_the_consonants() {
    assert_eq!(sounds("ديبلوي"), sounds("deploy"));
    assert_ne!(sounds("افتح"), sounds("open"));
}
