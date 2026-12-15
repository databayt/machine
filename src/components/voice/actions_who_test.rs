use std::cell::Cell;

use super::*;

#[test]
fn the_note_is_in_the_conversations_language_and_says_only_what_is_true() {
    assert_eq!(learned_note(Some("en")), "I know your voice now. It stays on this computer.");
    assert_eq!(learned_note(None), learned_note(Some("en")));
    assert!(learned_note(Some("ar")).contains("أعرف صوتك"));
    for l in [Some("ar"), Some("en")] {
        assert!(!learned_note(l).to_lowercase().contains("only"), "it does not yet listen only to the owner");
    }
}

#[test]
fn nothing_is_fetched_while_learning_is_off() {
    let fetched = Cell::new(0);
    fetch_if_on(false, || fetched.set(fetched.get() + 1));
    assert_eq!(fetched.get(), 0);
    fetch_if_on(true, || fetched.set(fetched.get() + 1));
    assert_eq!(fetched.get(), 1);
}
