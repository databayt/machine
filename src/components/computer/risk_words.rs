//! What a button's name says it does, in English and Arabic. The word lists follow freefall's (MIT, see
//! `machine/licenses/freefall`), with Kun's own additions. Names are compared folded: no case, no Arabic marks or
//! article, no invisible characters, and mathematical and full-width letters as plain ones, and the Cyrillic and Greek letters that look Latin read as Latin, so a page
//! cannot hide "Send" behind a lookalike.

use icu_normalizer::DecomposingNormalizerBorrowed;

use super::{risk::Reason, risk_words_more::{SPACED, UNSPACED}};
use crate::memory::normalize::normalize;

/// Whole words.
const WORDS: [(Reason, &[&str]); 7] = [
    (Reason::Send, &["send", "sends", "sending", "resend", "resends", "resending", "submit", "submits", "submitting", "submission", "submissions", "publish", "publishes", "publishing", "post", "posts", "posting", "tweet", "tweets", "tweeting", "reply", "replies", "replying", "wire", "wires", "comment", "invite", "call", "ارسل", "ارسال", "يرسل", "ترسل", "انشر", "نشر", "رد", "تعليق", "علق", "ادع", "دعوه", "اتصل", "اتصال", "تقديم"]),
    (Reason::Delete, &["delete", "deletes", "deleting", "deletion", "deletions", "remove", "removes", "removing", "removal", "erase", "erases", "erasing", "erasure", "trash", "trashes", "trashing", "permanently", "discard", "wipe", "uninstall", "uninstalls", "uninstalling", "unsubscribe", "unsubscribes", "unsubscribing", "revoke", "احذف", "حذف", "امسح", "مسح", "ازل", "ازاله", "تجاهل"]),
    (Reason::Pay, &["pay", "pays", "paying", "payment", "payments", "buy", "buys", "buying", "purchase", "purchases", "purchasing", "checkout", "donate", "transfer", "transfers", "transferring", "subscribe", "ادفع", "دفع", "اشتر", "اشتري", "شراء", "تبرع", "حواله", "اشترك"]),
    (Reason::SignIn, &["login", "logins", "signin", "signup", "logout", "signout", "password", "passwords", "passcode", "passcodes", "passphrase", "passphrases", "credential", "credentials"]),
    (Reason::Allow, &["allow", "approve", "authorize", "authorise", "accept", "grant", "agree", "install", "enable", "اسمح", "سماح", "السماح", "وافق", "موافقه", "اقبل", "قبول", "اعتمد", "اعتماد", "تفويض", "تثبيت", "ثبت"]),
    (Reason::Confirm, &["confirm", "yes", "ok", "okay", "نعم", "تاكيد", "اكد", "موافق"]),
    (Reason::Close, &["quit", "shutdown", "restart", "انهاء"]),
];

/// Words in a row.
const PHRASES: [(Reason, &[&str]); 5] = [
    (Reason::Delete, &["don t save", "dont save", "do not save", "format disk", "format drive", "clear all", "clear history", "cancel subscription", "cancel membership", "cancel plan", "cancel account", "cancel order", "عدم حفظ", "لا تحفظ", "الغاء اشتراك", "الغاء طلب", "افراغ"]),
    (Reason::Pay, &["place order", "placing order", "placing orders", "order now", "complete order", "تحويل اموال", "تحويل مبلغ", "تحويل مالي", "اطلب الان", "اتمام طلب"]),
    (Reason::SignIn, &["sign in", "log in", "sign up", "sign out", "log out", "signing in", "logging in", "api key", "api keys", "secret key", "secret keys", "private key", "private keys", "كلمه مرور", "كلمات مرور", "كلمه سر", "تسجيل دخول", "سجل دخول", "تسجيل خروج", "سجل خروج", "انشاء حساب"]),
    (Reason::Close, &["shut down", "log off", "close window", "close tab", "close all", "ايقاف تشغيل", "اعاده تشغيل", "اغلاق نافذه"]),
    (Reason::Send, &["go live", "start call", "ابدا مكالمه"]),
];

/// A name that starts like this and is short refuses something: pressing it is the safe way out.
const WAY_OUT: [&str; 8] = ["don t", "dont", "do not", "never", "no", "not now", "لا", "عدم"];
const WAY_OUT_WORDS: usize = 4;
/// After a plain "no" only these: "No, delete it" is not a way out.
const AFTER_NO: [&str; 4] = ["thanks", "thank", "you", "شكرا"];
/// Words inside a phrase that change nothing: "cancel my order" is "cancel order".
const FILLERS: [&str; 5] = ["my", "your", "the", "an", "a"];

/// Letters of other alphabets that look like a Latin one, and the Latin one (all lowercase).
const LOOKALIKES: [(&str, &str); 2] = [("авеіјкмнорстухѕԁԛԝһӏ", "abeijkmhopctyxsdqwhl"), ("αβεηικνορτυχϲϳ", "abenikvoptuxcj")];

fn plain(c: char) -> Option<char> {
    // Soft hyphen, fillers, zero width, direction marks, joiners, BOM; combining accents and the Arabic hamza marks.
    let gone = matches!(c, '\u{ad}' | '\u{34f}' | '\u{61c}' | '\u{115f}' | '\u{1160}' | '\u{180b}'..='\u{180f}' | '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{3164}' | '\u{fe00}'..='\u{fe0f}' | '\u{feff}' | '\u{300}'..='\u{36f}' | '\u{653}'..='\u{655}');
    if gone {
        return None;
    }
    let low = c.to_lowercase().next().unwrap_or(c);
    let found = LOOKALIKES.iter().find_map(|(from, to)| from.chars().position(|x| x == low).and_then(|i| to.chars().nth(i)));
    Some(found.unwrap_or(c))
}

/// The folded words of a name, the Arabic article and a joined "and" cut.
pub(super) fn words(name: &str) -> Vec<String> {
    // Taken apart first, so mathematical, full-width and joined-up Arabic letters are the plain ones.
    let name: String = DecomposingNormalizerBorrowed::new_nfkd().normalize(name).chars().filter_map(plain).collect();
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
    let short: Vec<String> = all.iter().filter(|w| !FILLERS.contains(&w.as_str())).cloned().collect();
    if let Some((r, _)) = PHRASES.iter().find(|(_, list)| list.iter().any(|p| holds(&short, p))) {
        return Some(*r);
    }
    if is_way_out(name, &all) {
        return None;
    }
    let joined: Vec<String> = all.iter().filter_map(|w| w.strip_prefix('و').map(str::to_owned)).collect();
    WORDS.iter().find(|(_, list)| list.iter().any(|w| holds(&all, w) || holds(&joined, w))).map(|(r, _)| *r).or_else(|| elsewhere(&all))
}

/// Whether a name refuses something. It starts with the refusal, and a "no" stands alone.
fn is_way_out(name: &str, all: &[String]) -> bool {
    let Some(p) = WAY_OUT.iter().filter(|p| all.starts_with(&words(p))).max_by_key(|p| p.len()) else { return false };
    let alone = || all.iter().skip(1).all(|w| AFTER_NO.contains(&w.as_str()));
    all.len() <= WAY_OUT_WORDS && (alone() || !(*p == "no" || name.contains([',', '،'])))
}

/// The other languages. They say that something matters, not what.
fn elsewhere(all: &[String]) -> Option<Reason> {
    let name = all.join(" ");
    let found = SPACED.iter().flat_map(|l| l.split('|')).any(|w| holds(all, w)) || UNSPACED.iter().flat_map(|l| l.split('|')).any(|w| name.contains(&words(w).join(" ")));
    found.then_some(Reason::Confirm)
}

#[cfg(test)]
#[path = "risk_words_test.rs"]
mod tests;
