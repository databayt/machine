use super::*;

const NEED: u64 = 5_000_000_000;

#[test]
fn it_downloads_only_from_nothing_with_room_and_memory() {
    assert!(should_auto_install(true, "none", NEED, NEED, Some(MIN_FREE_MB)));
    assert!(should_auto_install(true, "none", NEED + 1, NEED, None), "memory that cannot be read does not forbid it");
}

#[test]
fn every_other_case_leaves_it_alone() {
    assert!(!should_auto_install(false, "none", NEED, NEED, None), "Remove turned it off");
    for state in ["downloading", "paused", "preparing", "ready", "slow", "failed", "unsupported", ""] {
        assert!(!should_auto_install(true, state, NEED, NEED, None), "{state}");
    }
    assert!(!should_auto_install(true, "none", NEED - 1, NEED, None), "not enough disk");
    assert!(!should_auto_install(true, "none", NEED, NEED, Some(MIN_FREE_MB - 1)), "not enough memory");
}
