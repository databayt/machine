use super::*;

#[test]
fn the_token_cap_follows_the_audio_with_room_for_fast_arabic() {
    assert_eq!(max_tokens(0), 16);
    assert_eq!(max_tokens(16_000), 28, "one second: 12 and 16");
    assert_eq!(max_tokens(16_001), 40, "a second begun counts whole");
    assert_eq!(max_tokens(5 * 16_000), 76);
    assert_eq!(max_tokens(25 * 16_000), 224, "never above whisper's own ceiling");
    assert_eq!(max_tokens(usize::MAX / 2), 224);
    // Faster than the fastest speech heard (about 6 words a second, two tokens each) still fits.
    assert!(max_tokens(3 * 16_000) >= 3 * 12);
}

#[test]
fn one_retry_and_the_cap_are_the_default() {
    assert_eq!(Limit::WHISPER, Limit { retry_step: 0.2, tokens: false });
    assert_eq!(Limit::DEFAULT, Limit { retry_step: 1.0, tokens: true });
    assert_eq!(current(), Limit::DEFAULT);
    assert!(!flash_on());
    assert_eq!(label(), "retry 1 · token cap on · flash off");
}
