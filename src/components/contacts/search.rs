use std::collections::HashSet;

use super::model::Contact;

/// Case-insensitive and Arabic-safe: lower case, no marks (tashkeel), no tatweel, one alef, one yaa
/// and one haa, so «أحمد» finds «احمد».
#[must_use]
pub fn fold(s: &str) -> String {
    s.chars()
        .filter(|c| !matches!(*c, '\u{064B}'..='\u{065F}' | '\u{0670}' | '\u{0640}'))
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'أ' | 'إ' | 'آ' => 'ا',
            'ى' => 'ي',
            'ة' => 'ه',
            other => other,
        })
        .collect()
}

/// How well folded `text` answers folded `q`: 0 starts with it, 1 a word of it starts with it,
/// 2 holds it; none otherwise.
fn grade(text: &str, q: &str) -> Option<u8> {
    if text.starts_with(q) {
        Some(0)
    } else if text.split(|c: char| !c.is_alphanumeric()).any(|w| !w.is_empty() && w.starts_with(q)) {
        Some(1)
    } else if text.contains(q) {
        Some(2)
    } else {
        None
    }
}

/// The best `limit` suggestions for `query` among `contacts`: prefix of a name or an address, then
/// word prefix, then contains; one row per address (the best), each narrowed to that address.
#[must_use]
pub fn rank(contacts: &[Contact], query: &str, limit: usize) -> Vec<Contact> {
    let q = fold(query.trim());
    if q.is_empty() {
        return Vec::new();
    }
    let mut hits: Vec<(u8, String, Contact)> = Vec::new();
    for c in contacts {
        let name = fold(&c.name);
        let by_name = grade(&name, &q);
        let by_org = c.org.as_deref().and_then(|o| fold(o).contains(&q).then_some(2));
        for e in &c.emails {
            let best = [by_name, by_org, grade(&fold(e), &q)].into_iter().flatten().min();
            if let Some(score) = best {
                let mut one = c.clone();
                one.emails = vec![e.clone()];
                hits.push((score, name.clone(), one));
            }
        }
    }
    // Stable: the best grade first, then the name, then the address; among equals, the first held.
    hits.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)).then_with(|| a.2.emails.cmp(&b.2.emails)));
    let mut seen = HashSet::new();
    hits.into_iter().filter(|(_, _, c)| seen.insert(c.emails[0].to_lowercase())).map(|(_, _, c)| c).take(limit).collect()
}
