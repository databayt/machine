//! intent — the details a sentence already gives for a formula that matched it: "a school with 300 students" answers "the
//! number of students". Only a figure that stands beside its own noun counts; anything less certain is asked, since a wrong
//! figure would price the wrong school.

use std::collections::BTreeMap;

use super::{cache, fold::{js_words, norm_word}, slots::Formula};

/// The Arabic words of the things a formula counts.
const ARABIC: [(&str, &[&str]); 1] = [("students", &["طالب", "طلاب", "طالبا", "طالبه", "طلبه", "تلميذ", "تلاميذ"])];
/// "grade 5 students" counts no one.
const RANKS: [&str; 10] = ["grade", "grades", "class", "year", "phase", "level", "الصف", "صف", "صفوف", "مرحله"];

/// The noun of "the number of students the school has": `students`. None for a detail that is not a count.
#[must_use]
pub(super) fn counted(ask: &str) -> Option<String> {
    let noun = ask.trim().to_lowercase().strip_prefix("the number of ")?.split_whitespace().next()?.to_owned();
    Some(noun.trim_matches(|c: char| !c.is_alphanumeric()).to_owned()).filter(|n| !n.is_empty())
}

/// "300", "1,200" and "٣٠٠" as plain digits. None for anything else, a code such as K7510 included.
fn figure(word: &str) -> Option<String> {
    let mut out = String::new();
    for c in word.chars() {
        match c {
            '0'..='9' => out.push(c),
            '\u{660}'..='\u{669}' => out.push(char::from_digit(u32::from(c) - 0x660, 10)?),
            '\u{6f0}'..='\u{6f9}' => out.push(char::from_digit(u32::from(c) - 0x6f0, 10)?),
            ',' | '\u{66c}' => {}
            _ => return None,
        }
    }
    (!out.is_empty() && out.len() <= 9).then_some(out)
}

/// How many of `noun` the text says there are; None when it says none, or two different numbers.
#[must_use]
pub(super) fn count_in(text: &str, noun: &str) -> Option<String> {
    let words: Vec<&str> = js_words(text).map(|w| w.trim_matches(|c: char| !c.is_alphanumeric())).filter(|w| !w.is_empty()).collect();
    let single = noun.strip_suffix('s').unwrap_or(noun);
    let arabic = ARABIC.iter().find(|(n, _)| *n == noun).map_or(&[][..], |(_, a)| *a);
    let is_noun = |w: &str| {
        let w = norm_word(w);
        w == noun || w == single || arabic.contains(&w.as_str())
    };
    let mut found: Option<String> = None;
    for (i, w) in words.iter().enumerate() {
        let Some(n) = figure(w) else { continue };
        let before = i.checked_sub(1).map(|b| words[b]);
        if before.is_some_and(|b| RANKS.contains(&norm_word(b).as_str())) {
            continue;
        }
        let after = words.get(i + 1).copied();
        // "300 students", or "students: 300" with nothing after it that the figure could count instead.
        if !(after.is_some_and(is_noun) || (after.is_none() && before.is_some_and(is_noun))) {
            continue;
        }
        if found.as_ref().is_some_and(|f| *f != n) {
            return None;
        }
        found = Some(n);
    }
    found
}

/// Every count the formula asks for that the text gives.
#[must_use]
pub(super) fn in_formula(formula: &Formula, text: &str) -> BTreeMap<String, String> {
    formula.slots.iter().filter_map(|s| Some((s.id.clone(), count_in(text, s.counts.as_deref()?)?))).collect()
}

/// The details `text` gives for a formula of this computer. Empty when it gives none, and on any failure.
pub async fn in_text(dept: &str, id: &str, text: &str) -> BTreeMap<String, String> {
    let (dept, id, text) = (dept.to_owned(), id.to_owned(), text.to_owned());
    cache::off_thread(move || Ok(cache::current().formulas.get(&dept).and_then(|f| f.get(&id)).map(|f| in_formula(f, &text)).unwrap_or_default())).await.unwrap_or_default()
}

#[cfg(test)]
#[path = "details_test.rs"]
mod tests;
