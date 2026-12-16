//! What a button's name says it does, in English and Arabic. The word lists follow freefall's (MIT, see
//! `machine/licenses/freefall`), with Kun's own additions. Names are compared folded: no case, no Arabic marks or
//! article, no invisible characters, and the Cyrillic and Greek letters that look Latin read as Latin, so a page
//! cannot hide "Send" behind a lookalike.

use super::risk::Reason;
use crate::memory::normalize::normalize;

/// Whole words.
const WORDS: [(Reason, &[&str]); 7] = [
    (Reason::Send, &["send", "resend", "submit", "publish", "post", "tweet", "reply", "comment", "invite", "call", "ارسل", "ارسال", "يرسل", "ترسل", "انشر", "نشر", "رد", "تعليق", "علق", "ادع", "دعوه", "اتصل", "اتصال", "تقديم"]),
    (Reason::Delete, &["delete", "remove", "erase", "trash", "discard", "wipe", "uninstall", "unsubscribe", "revoke", "احذف", "حذف", "امسح", "مسح", "ازل", "ازاله", "تجاهل"]),
    (Reason::Pay, &["pay", "buy", "purchase", "checkout", "donate", "transfer", "subscribe", "ادفع", "دفع", "اشتر", "اشتري", "شراء", "تبرع", "حواله", "اشترك"]),
    (Reason::SignIn, &["login", "signin", "signup", "logout", "signout"]),
    (Reason::Allow, &["allow", "approve", "authorize", "authorise", "accept", "grant", "agree", "install", "enable", "اسمح", "سماح", "السماح", "وافق", "موافقه", "اقبل", "قبول", "اعتمد", "اعتماد", "تفويض", "تثبيت", "ثبت"]),
    (Reason::Confirm, &["confirm", "yes", "ok", "okay", "نعم", "تاكيد", "اكد", "موافق"]),
    (Reason::Close, &["quit", "shutdown", "restart", "انهاء"]),
];

/// Words in a row.
const PHRASES: [(Reason, &[&str]); 5] = [
    (Reason::Delete, &["don t save", "dont save", "clear all", "clear history", "cancel subscription", "cancel order", "عدم حفظ", "لا تحفظ", "الغاء اشتراك", "الغاء طلب", "افراغ"]),
    (Reason::Pay, &["place order", "order now", "complete order", "تحويل اموال", "تحويل مبلغ", "اطلب الان", "اتمام طلب"]),
    (Reason::SignIn, &["sign in", "log in", "sign up", "sign out", "log out", "تسجيل دخول", "سجل دخول", "تسجيل خروج", "سجل خروج", "انشاء حساب"]),
    (Reason::Close, &["shut down", "log off", "close window", "close tab", "close all", "ايقاف تشغيل", "اعاده تشغيل", "اغلاق نافذه"]),
    (Reason::Send, &["go live", "start call", "ابدا مكالمه"]),
];

/// A name that starts like this and is short refuses something: pressing it is the safe way out.
const WAY_OUT: [&str; 8] = ["don t", "dont", "do not", "never", "no", "not now", "لا", "عدم"];
const WAY_OUT_WORDS: usize = 4;

/// Letters of other alphabets that look like a Latin one, and the Latin one (all lowercase).
const LOOKALIKES: [(&str, &str); 2] = [("асеорхуіјѕԁһкмтвнԛԝ", "aceopxyijsdhkmtbhqw"), ("αοερτυικν", "aoeptuikv")];

fn plain(c: char) -> Option<char> {
    let c = match c {
        // Soft hyphen, zero width, direction marks, joiners, BOM; combining accents; Arabic marks are cut by `normalize`.
        '\u{ad}' | '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{2069}' | '\u{feff}' | '\u{300}'..='\u{36f}' => return None,
        // Full-width Latin.
        '\u{ff01}'..='\u{ff5e}' => char::from_u32(u32::from(c) - 0xfee0).unwrap_or(c),
        _ => c,
    };
    let low = c.to_lowercase().next().unwrap_or(c);
    let found = LOOKALIKES.iter().find_map(|(from, to)| from.chars().position(|x| x == low).and_then(|i| to.chars().nth(i)));
    Some(found.unwrap_or(c))
}

/// The folded words of a name, the Arabic article and a joined "and" cut.
pub(super) fn words(name: &str) -> Vec<String> {
    let name: String = name.chars().filter_map(plain).collect();
    normalize(&name)
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(|w| ["وال", "ال"].iter().find_map(|p| w.strip_prefix(p).filter(|rest| rest.chars().count() >= 2)).unwrap_or(w).to_owned())
        .collect()
}

fn holds(all: &[String], phrase: &str) -> bool {
    // Folded like the name, so a word whose own first letters look like the article ("الغاء") still matches itself.
    let want = words(phrase);
    all.windows(want.len().max(1)).any(|w| w == want)
}

/// What a name says pressing it does, when that is something to ask about first.
#[must_use]
pub(super) fn meaning(name: &str) -> Option<Reason> {
    let all = words(name);
    if let Some((r, _)) = PHRASES.iter().find(|(_, list)| list.iter().any(|p| holds(&all, p))) {
        return Some(*r);
    }
    if all.len() <= WAY_OUT_WORDS && WAY_OUT.iter().any(|p| all.join(" ").starts_with(p) && holds(&all, p)) {
        return None;
    }
    let joined: Vec<String> = all.iter().filter_map(|w| w.strip_prefix('و').map(str::to_owned)).collect();
    WORDS.iter().find(|(_, list)| list.iter().any(|w| holds(&all, w) || holds(&joined, w))).map(|(r, _)| *r)
}

#[cfg(test)]
#[path = "risk_words_test.rs"]
mod tests;
