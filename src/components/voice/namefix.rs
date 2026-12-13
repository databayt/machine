//! Puts the product names back where the speech model wrote something close: "data bait" → databayt, "Hog warts" →
//! hogwarts. Whisper takes the names as hotwords but still misses some (2 of 4 on base, 1 of 4 on small, machine#202);
//! a turn is fixed before the brain reads it, so the reply is about the right product. Pure: `namefix_test.rs`.
//!
//! Conservative on purpose. A name is only matched in Latin letters: in Arabic, مكان, سوق, شفاء and كن are everyday
//! words. Short names (kun, mkan, souq, shifa) are fixed only from a known mishearing, never by distance, because
//! "can", "soak" and "coon" are words too. Long names (six letters or more) are also matched within one edit, as one
//! word or two neighbours joined; two edits would turn "database" into databayt.

/// Known mishearings, lower case, each to its name. Whole words only.
const HEARD: &[(&str, &str)] = &[
    ("data bait", "databayt"),
    ("data bite", "databayt"),
    ("data byte", "databayt"),
    ("databite", "databayt"),
    ("databyte", "databayt"),
    ("databait", "databayt"),
    ("hog warts", "hogwarts"),
    ("hogwards", "hogwarts"),
    ("bal qalam", "balqalam"),
    ("bil qalam", "balqalam"),
    ("balkalam", "balqalam"),
    ("m can", "mkan"),
    ("mcan", "mkan"),
    ("mekan", "mkan"),
    ("mecan", "mkan"),
    ("souk", "souq"),
    ("shiffa", "shifa"),
    ("koon", "kun"),
];

/// Names long enough to match by distance.
const LONG: &[&str] = &["hogwarts", "databayt", "balqalam", "codebase", "shadcn"];

fn edits(a: &str, b: &str) -> usize {
    let b: Vec<char> = b.chars().collect();
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, ca) in a.chars().enumerate() {
        let mut prev = row[0];
        row[0] = i + 1;
        for (j, cb) in b.iter().enumerate() {
            let cur = row[j + 1];
            row[j + 1] = (prev + usize::from(ca != *cb)).min(row[j] + 1).min(cur + 1);
            prev = cur;
        }
    }
    row[b.len()]
}

/// The long name `word` is close to, if any: same first letter and at most one edit.
fn near(word: &str) -> Option<&'static str> {
    if word.chars().count() < 6 || !word.chars().all(|c| c.is_ascii_alphabetic()) {
        return None;
    }
    LONG.iter().copied().find(|name| name.as_bytes()[0] == word.as_bytes()[0] && word != *name && edits(word, name) <= 1)
}

/// One token of the text: a run of ASCII letters (lower-cased for matching) or anything else, kept as it is.
fn tokens(text: &str) -> Vec<(bool, &str)> {
    let mut out = Vec::new();
    let mut start = 0;
    let mut letters = None;
    for (i, c) in text.char_indices() {
        let is = c.is_ascii_alphabetic();
        match letters {
            Some(was) if was == is => {}
            Some(was) => {
                out.push((was, &text[start..i]));
                start = i;
                letters = Some(is);
            }
            None => letters = Some(is),
        }
    }
    if let Some(was) = letters {
        out.push((was, &text[start..]));
    }
    out
}

/// The text with near-miss product names replaced. Everything else, spacing and punctuation included, is unchanged.
#[must_use]
pub(super) fn fix(text: &str) -> String {
    let toks = tokens(text);
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < toks.len() {
        let (is_word, tok) = toks[i];
        if !is_word {
            out.push_str(tok);
            i += 1;
            continue;
        }
        let one = tok.to_ascii_lowercase();
        // Two words joined by one space: "data bait", "hog warts".
        if let (Some((false, " ")), Some((true, next))) = (toks.get(i + 1).copied(), toks.get(i + 2).copied()) {
            let two = format!("{one} {}", next.to_ascii_lowercase());
            let joined = format!("{one}{}", next.to_ascii_lowercase());
            if let Some(name) = HEARD.iter().find(|(h, _)| *h == two).map(|(_, n)| *n).or_else(|| LONG.iter().copied().find(|n| *n == joined)).or_else(|| near(&joined)) {
                out.push_str(name);
                i += 3;
                continue;
            }
        }
        match HEARD.iter().find(|(h, _)| *h == one).map(|(_, n)| *n).or_else(|| near(&one)) {
            Some(name) => out.push_str(name),
            None => out.push_str(tok),
        }
        i += 1;
    }
    out
}

#[cfg(test)]
#[path = "namefix_test.rs"]
mod tests;
