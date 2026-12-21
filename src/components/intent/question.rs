//! Whether a message only asks something. A question may match a formula by its words ("which posts do we publish most?" has
//! "publish" and "post"), but it is answered, never started as work.

/// Words a plain question opens with.
const OPENS: [&str; 28] = [
    "what", "which", "who", "whom", "whose", "when", "where", "why", "how", "what's", "who's", "where's", "how's", "when's",
    "ما", "ماذا", "من", "متى", "أين", "اين", "وين", "كيف", "لماذا", "ليش", "كم", "أي", "شنو", "ايش",
];
/// Words that make a question-shaped sentence a request ("can you publish it?").
const ASKS: [&str; 14] = [
    "can you", "could you", "would you", "will you", "can we", "please", "how about", "what about",
    "هل يمكنك", "ممكن", "لو سمحت", "من فضلك", "رجاء", "تقدر",
];

/// The message is a question and not a request for work. Unsure reads as no.
#[must_use]
pub fn is_question(text: &str) -> bool {
    let lower = text.trim().to_lowercase().replace('\u{2019}', "'");
    if ASKS.iter().any(|a| lower.contains(a)) {
        return false;
    }
    let first = lower.split_whitespace().next().unwrap_or_default().trim_matches(|c: char| !c.is_alphanumeric());
    // "من" is also "from": it asks only with a question mark.
    let marked = lower.ends_with(['?', '؟']);
    marked || (first != "من" && OPENS.contains(&first))
}

#[cfg(test)]
mod tests {
    use super::is_question;

    #[test]
    fn a_question_is_told_from_a_request() {
        for q in ["which three kinds of post do we publish most? one line", "what's the price for 300 students", "How many leads replied", "is it live?", "كم مدرسة ردت", "من نشر المنشور؟"] {
            assert!(is_question(q), "{q}");
        }
        for r in ["publish the post", "can you publish it?", "how about a post on exams", "write what we agreed", "من هذا الملف اكتب منشورا", "ممكن تنشر المنشور؟", "hey", ""] {
            assert!(!is_question(r), "{r}");
        }
    }
}
