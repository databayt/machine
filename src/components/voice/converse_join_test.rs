use super::*;

#[test]
fn only_a_silent_recent_reply_is_joined() {
    let soon = Duration::from_secs(2);
    assert!(should_join(true, false, soon));
    assert!(!should_join(false, false, soon), "no reply, nothing to join");
    assert!(!should_join(true, true, soon), "it has spoken: a barge-in");
    assert!(!should_join(true, false, JOIN_WINDOW + Duration::from_millis(1)), "an old silent reply is its own question");
    assert!(should_join(true, false, JOIN_WINDOW));
}
