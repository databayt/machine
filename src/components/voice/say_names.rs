//! How a product name is said inside an Arabic reply. The Arabic system voices read `hogwarts` or `mkan` letter by letter,
//! or skip them, so the sentence that goes to the voice (and only that: never the text shown, kept in the history or sent
//! anywhere) has its Latin names swapped for Arabic spellings of how they sound. Pure: `say_names_test.rs`.
//!
//! The table is for the ear of an Arabic voice and a person checks it by listening: change a spelling here, nowhere else.

use std::borrow::Cow;

/// Written name (lower case) and how an Arabic voice should say it.
const SPOKEN: &[(&str, &str)] = &[
    ("hogwarts", "هوغوارتس"),
    ("databayt", "داتا بيت"),
    ("balqalam", "بالقلم"),
    ("mkan", "مكان"),
    ("souq", "سوق"),
    ("shifa", "شفاء"),
    ("kun", "كُن"),
    ("codebase", "كود بيس"),
];

fn spoken(word: &str) -> Option<&'static str> {
    SPOKEN.iter().find(|(name, _)| word.eq_ignore_ascii_case(name)).map(|(_, said)| *said)
}

/// A letter-run that belongs to a longer token is not a name on its own: a URL (`https://kun.databayt.org`), a path
/// (`~/kun/docs`), an address, an identifier (`kun_2`, `kun-cli`) or a file name (`kun.md`). `before` and `after` are the
/// text around the run. A sentence's own full stop (`then kun.`) is not a sign of one: a dot counts only before a letter or digit.
fn is_part_of_token(before: &str, after: &str) -> bool {
    let joins = |c: char| c.is_ascii_digit() || matches!(c, '_' | '/' | '\\' | '@' | '~' | '#');
    let (prev, next) = (before.chars().next_back(), after.chars().next());
    let mut ahead = after.chars();
    let (a, b) = (ahead.next(), ahead.next());
    let tail = |c: Option<char>| c.is_some_and(|c| c.is_ascii_alphanumeric());
    prev.is_some_and(joins)
        || next.is_some_and(joins)
        || (matches!(a, Some('.' | '-')) && tail(b))
        || (a == Some(':') && (tail(b) || b == Some('/')))
        || (matches!(prev, Some('.' | '-' | ':')) && tail(before.chars().rev().nth(1)))
}

/// `sentence` as the voice should get it. When `lang` is not `ar`, or no name occurs, it is borrowed untouched. A name is a
/// whole word of ASCII letters in any case; spacing and punctuation around it (`hogwarts،`) survive.
#[must_use]
pub(super) fn for_voice<'a>(sentence: &'a str, lang: &str) -> Cow<'a, str> {
    if lang != "ar" {
        return Cow::Borrowed(sentence);
    }
    let mut out: Option<String> = None;
    let mut copied = 0;
    let mut start = None;
    // One extra step past the end closes a run that ends the text.
    for (i, c) in sentence.char_indices().map(|(i, c)| (i, Some(c))).chain([(sentence.len(), None)]) {
        match (start, c.is_some_and(|c| c.is_ascii_alphabetic())) {
            (None, true) => start = Some(i),
            (Some(from), false) => {
                start = None;
                let word = &sentence[from..i];
                if let Some(said) = spoken(word).filter(|_| !is_part_of_token(&sentence[..from], &sentence[i..])) {
                    let buf = out.get_or_insert_with(|| String::with_capacity(sentence.len()));
                    buf.push_str(&sentence[copied..from]);
                    buf.push_str(said);
                    copied = i;
                }
            }
            _ => {}
        }
    }
    match out {
        Some(mut text) => {
            text.push_str(&sentence[copied..]);
            Cow::Owned(text)
        }
        None => Cow::Borrowed(sentence),
    }
}

#[cfg(test)]
#[path = "say_names_test.rs"]
mod tests;
