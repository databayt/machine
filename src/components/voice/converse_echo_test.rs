use super::is_echo;

#[test]
fn three_words_with_four_fifths_of_them_in_what_kun_said_are_an_echo() {
    let said = "The school opens at eight tomorrow morning.";
    assert!(is_echo("the school opens at eight", said));
    assert!(is_echo("The school opens at nine.", said), "four of five words: 80 percent");
    assert!(!is_echo("the school opens in nine days", said), "four of six");
    assert!(!is_echo("opens at", said), "two words are a person saying yes");
    assert!(!is_echo("stop right there now", said));
    assert!(!is_echo("the school opens at eight", ""), "nothing was said");
}

#[test]
fn a_persons_question_made_of_words_kun_used_is_not_an_echo() {
    let said = "The price is the same for every school, and what you pay is due in May. No, there is no other fee.";
    assert!(!is_echo("No, what is the school price?", said), "every word is there, in another order");
    assert!(is_echo("what you pay is due in may", said));
    let said = "سعر المدرسة هو نفسه كل سنة، وما في رسوم تانية على الطالب.";
    assert!(!is_echo("الطالب في المدرسة كل سنة", said));
    assert!(is_echo("سعر المدرسة هو نفسه كل سنة", said));
}
