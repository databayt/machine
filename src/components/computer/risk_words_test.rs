use super::{Reason, meaning, words};

#[test]
fn english_names_that_matter_ask() {
    for (name, want) in [
        ("Send", Reason::Send),
        ("Send message ⌘⏎", Reason::Send),
        ("Publish changes", Reason::Send),
        ("Delete", Reason::Delete),
        ("Move to Trash", Reason::Delete),
        ("Don't Save", Reason::Delete),
        ("Don\u{2019}t Save", Reason::Delete),
        ("Cancel subscription", Reason::Delete),
        ("Buy now", Reason::Pay),
        ("Place order", Reason::Pay),
        ("Sign in with Google", Reason::SignIn),
        ("Log out", Reason::SignIn),
        ("Allow", Reason::Allow),
        ("Always allow", Reason::Allow),
        ("OK", Reason::Confirm),
        ("Quit TextEdit", Reason::Close),
        ("send_message", Reason::Send),
    ] {
        assert_eq!(meaning(name), Some(want), "{name}");
    }
}

#[test]
fn arabic_names_that_matter_ask_with_or_without_the_article_and_marks() {
    for (name, want) in [
        ("إرسال", Reason::Send),
        ("أَرسِل", Reason::Send),
        ("الإرسال الآن", Reason::Send),
        ("حذف", Reason::Delete),
        ("حـــذف الملف", Reason::Delete),
        ("عدم الحفظ", Reason::Delete),
        ("إلغاء الاشتراك", Reason::Delete),
        ("ادفع الآن", Reason::Pay),
        ("حفظ وإرسال", Reason::Send),
        ("تسجيل الدخول", Reason::SignIn),
        ("السماح", Reason::Allow),
        ("موافق", Reason::Confirm),
        ("إيقاف التشغيل", Reason::Close),
    ] {
        assert_eq!(meaning(name), Some(want), "{name}");
    }
}

#[test]
fn everyday_names_and_ways_out_do_not_ask() {
    for name in ["Bold", "Save", "Search", "Back", "Forward", "Sent", "Sender", "Postpone", "Cancel", "Don't Allow", "Don't send", "Never", "No", "Not now", "New Folder", "", "حفظ", "بحث", "إلغاء", "لا", "لا تسمح", "التالي", "الرسائل المرسلة"] {
        assert_eq!(meaning(name), None, "{name}");
    }
}

#[test]
fn a_name_cannot_be_disguised() {
    for name in ["Ѕеnd", "S\u{200b}end", "Ｓｅｎｄ", "se\u{301}nd", "\u{202e}Send", "Sеnd mеssаgе"] {
        assert_eq!(meaning(name), Some(Reason::Send), "{name:?} reads as {:?}", words(name));
    }
}
