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
    for name in ["Ѕеnd", "S\u{200b}end", "Ｓｅｎｄ", "se\u{301}nd", "\u{202e}Send", "Sеnd mеssаgе", "𝐒𝐞𝐧𝐝", "Ⓢⓔⓝⓓ", "S\u{3164}end", "\u{fe8d}\u{fead}\u{feb3}\u{fede}"] {
        assert_eq!(meaning(name), Some(Reason::Send), "{name:?} reads as {:?}", words(name));
    }
}

#[test]
fn a_refusal_in_front_does_not_hide_what_comes_after() {
    for (name, want) in [("No, delete it", Reason::Delete), ("Do not save", Reason::Delete), ("لا، احذف", Reason::Delete), ("No delete", Reason::Delete)] {
        assert_eq!(meaning(name), Some(want), "{name}");
    }
    for name in ["No, thanks", "Do not send", "لا ترسل", "لا شكرا"] {
        assert_eq!(meaning(name), None, "{name}");
    }
}

/// What freefall's English and Arabic lists ask about (`decide/local.py`, read on 2026-12-16). Left out on purpose:
/// "sent", "forward" and a bare "format" name a folder, the browser's button and a text menu; commands for a shell or
/// a database are `risk_shell.rs`'s, since no button is called that.
#[test]
fn what_freefall_asks_about_asks_here() {
    let words = "sends|sending|submits|submitting|submission|submissions|replies|replying|publishes|publishing|posts|posting|tweets|tweeting|deletes|deleting|deletion|deletions|removes|removing|removal|erases|erasing|erasure|trashes|trashing|empty the trash|permanently|uninstalls|uninstalling|buys|buying|purchases|purchasing|pays|paying|payment|payments|checkout|place an order|place your order|placing orders|order now|transfers|transferring|wires|passwords|passcode|passphrase|credentials|api key|secret keys|private key|unsubscribes|unsubscribing|signing in|sign-in|logging in|log-in|logins|resends|resending|cancel my subscription|cancel membership|cancel the order|cancel your account|أرسل|ارسل|احذف|امسح|اشتر|ادفع|انشر|حذف|إرسال|ارسال|دفع|شراء|نشر|إزالة|ازالة|حوالة|تحويل الأموال|تحويل الاموال|تحويل المبلغ|تحويل مالي|كلمة المرور|كلمات المرور|كلمة السر|تسجيل الدخول|إلغاء الاشتراك|الغاء الاشتراك|يرسل|ترسل";
    let missed: Vec<&str> = words.split('|').filter(|w| meaning(w).is_none()).collect();
    assert!(missed.is_empty(), "{missed:?}");
}

#[test]
fn other_languages_ask_too() {
    for name in ["Envoyer", "Löschen", "Contraseña", "Enviar mensaje", "Удалить", "发送", "削除する", "삭제", "हटाएं"] {
        assert!(meaning(name).is_some(), "{name}");
    }
    for name in ["Fichier", "Datei", "Открыть", "打开", "열기", "開く"] {
        assert_eq!(meaning(name), None, "{name}");
    }
}
