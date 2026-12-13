use super::*;

fn all(parts: &[&str]) -> Vec<String> {
    let mut s = Splitter::default();
    let mut out: Vec<String> = parts.iter().flat_map(|p| s.push(p)).collect();
    out.extend(s.finish());
    out
}

#[test]
fn the_first_piece_is_cut_at_its_first_comma_once_the_text_passes_forty_characters() {
    let text = "I can look at the sprint board, then tell you which tasks are late.";
    assert_eq!(all(&[text]), ["I can look at the sprint board,", "then tell you which tasks are late."]);
    // Under 40 characters nothing is cut yet; the comma is used when the text has grown past 40.
    let mut s = Splitter::default();
    assert_eq!(s.push("I can look at the sprint board today,").len(), 0);
    assert_eq!(s.push(" then"), ["I can look at the sprint board today,"]);
}

#[test]
fn an_early_comma_is_not_a_cut_the_first_piece_is_at_least_twenty_characters() {
    let text = "Well, I think we should look at the sprint board together, then decide";
    assert_eq!(all(&[text]), ["Well, I think we should look at the sprint board together,", "then decide"]);
    assert_eq!(all(&["Sure, yes, okay, fine, that is all good with me today, then"]), ["Sure, yes, okay, fine,", "that is all good with me today, then"]);
}

#[test]
fn a_comma_in_a_number_or_a_short_reply_is_not_a_cut() {
    assert_eq!(all(&["It is 1,000 dollars for the whole school year, in total"]), ["It is 1,000 dollars for the whole school year,", "in total"]);
    assert_eq!(all(&["Well, yes, of course"]), ["Well, yes, of course"]);
}

#[test]
fn a_sentence_end_before_the_comma_still_wins_and_ends_the_first_piece_too() {
    let text = "That is done. And here is the rest of it, which is long enough";
    assert_eq!(all(&[text]), ["That is done.", "And here is the rest of it, which is long enough"]);
    assert_eq!(all(&["I can look at it, and the sprint board. Then more"]), ["I can look at it, and the sprint board.", "Then more"]);
}

#[test]
fn arabic_commas_cut_the_first_piece() {
    let text = "تمام أنا أشوف اللوح الآن، وأقول ليك المهام المتأخرة كلها";
    assert!(text.chars().count() > FIRST_AT);
    assert_eq!(all(&[text]), ["تمام أنا أشوف اللوح الآن،", "وأقول ليك المهام المتأخرة كلها"]);
}

#[test]
fn after_the_first_piece_a_clause_waits_for_a_hundred_and_twenty_characters() {
    let mut s = Splitter::default();
    assert_eq!(s.push("Here is what I found in the sprint board, today"), ["Here is what I found in the sprint board,"]);
    // A comma now, with the open text well over 40 characters but under 120: no cut.
    assert_eq!(s.push(", and the rest of the list goes on and on, so keep listening").len(), 0);
    assert_eq!(s.finish().as_deref(), Some("today, and the rest of the list goes on and on, so keep listening"));
}
