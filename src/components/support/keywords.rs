//! Up to six keywords from a symptom's words, for a knowledge draft the form gave none for. Moved from the page (`pure.ts`'s
//! `deriveKeywords`); `keywords.fixture.json` holds what the page answered.

use std::collections::HashSet;
use std::sync::LazyLock;

use regex::Regex;

#[allow(clippy::unwrap_used)] // a fixed pattern
static NOT_WORD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[^\p{L}\p{N}]+").unwrap());

/// The symptom's words in lower case, each of 4 to 40 characters (counted as the page counts, in UTF-16 units), each once,
/// the first six.
#[must_use]
pub fn derive_keywords(symptom: &str) -> Vec<String> {
    let mut seen = HashSet::new();
    NOT_WORD
        .split(&symptom.to_lowercase())
        .filter(|w| {
            let n = w.encode_utf16().count();
            n > 3 && n <= 40
        })
        .filter(|w| seen.insert(*w))
        .take(6)
        .map(str::to_owned)
        .collect()
}

#[cfg(test)]
#[path = "keywords_test.rs"]
mod tests;
