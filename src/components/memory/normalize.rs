//! Arabic normalization, applied to indexed text and to queries alike, so a search for «المدرسة» finds «مدرسه».
//!
//! `SQLite`'s tokenizer only lowercases and strips Latin accents; Arabic needs this step first: tashkeel and tatweel
//! go, the alef forms become one, `ى` becomes `ي`, `ة` becomes `ه`, Latin is lowercased. [`fold`] goes one step
//! further for the index: a leading definite article `ال` is cut from long words.

/// The text with Arabic spelling variants unified and Latin lowercased.
#[must_use]
pub fn normalize(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            // tashkeel, the dagger alef and tatweel carry no meaning for a search
            '\u{064B}'..='\u{0652}' | '\u{0670}' | '\u{0640}' => {}
            'أ' | 'إ' | 'آ' => out.push('ا'),
            'ى' => out.push('ي'),
            'ة' => out.push('ه'),
            c => out.extend(c.to_lowercase()),
        }
    }
    out
}

/// The words of `s`, normalized, one character words dropped, repeats dropped, in order.
#[must_use]
pub fn terms(s: &str) -> Vec<String> {
    let mut seen: Vec<String> = Vec::new();
    for w in normalize(s).split(|c: char| !c.is_alphanumeric()) {
        let w = strip_article(w);
        if w.chars().count() >= 2 && !seen.iter().any(|x| x == w) {
            seen.push(w.to_owned());
        }
    }
    seen
}

/// `ال` is cut from the front of a word only when at least three letters stay behind.
fn strip_article(w: &str) -> &str {
    match w.strip_prefix("ال") {
        Some(rest) if rest.chars().count() >= 3 => rest,
        _ => w,
    }
}

/// What goes into the FTS index and what a query is matched against: the terms of `s`, space separated.
#[must_use]
pub fn fold(s: &str) -> String {
    terms(s).join(" ")
}

#[cfg(test)]
#[path = "normalize_test.rs"]
mod tests;
