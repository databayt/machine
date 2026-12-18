use super::*;

const ALL: [BlockedWhy; 6] = [BlockedWhy::Missing, BlockedWhy::Login, BlockedWhy::Plan, BlockedWhy::Private, BlockedWhy::NoFree, BlockedWhy::Seat];

#[test]
fn every_reason_has_a_fix_and_private_work_is_never_offered_free() {
    for why in ALL {
        assert!(!fixes(why, false).is_empty() && !fixes(why, true).is_empty(), "{why:?}");
        assert!(!fixes(why, true).contains(&BlockedFix::Free), "{why:?}");
    }
    assert_eq!(fixes(BlockedWhy::Login, false), [BlockedFix::Login, BlockedFix::Free]);
    assert_eq!(fixes(BlockedWhy::Private, true), [BlockedFix::Claude]);
}

#[test]
fn a_signed_out_seat_is_a_card_that_names_the_seat() {
    let err = |m: &str| Event::Error { message: m.into() };
    let Event::Blocked { why, seat, message, .. } = of_seat(err("login: ChatGPT needs you to sign in"), Some("chatgpt")) else { panic!("no card") };
    assert_eq!((why, seat.as_deref(), message.as_str()), (BlockedWhy::Seat, Some("chatgpt"), "ChatGPT needs you to sign in"));
    assert_eq!(of_seat(err("limit: wait"), Some("chatgpt")), err("limit: wait"));
    assert_eq!(of_seat(err("login: x"), None), err("login: x"));
}

#[test]
fn a_claude_that_cannot_be_used_ends_with_the_card_and_a_limit_does_not() {
    let card = |end: RunEnd, kind| match last_event(&end, kind, false, None, false) {
        Some(Event::Blocked { why, .. }) => Some(why),
        _ => None,
    };
    let claude = DriverKind::Claude;
    assert_eq!(card(RunEnd::Unavailable(Unavailable::NotSignedIn), claude), Some(BlockedWhy::Login));
    assert_eq!(card(RunEnd::Unavailable(Unavailable::NoSubscription), claude), Some(BlockedWhy::Plan));
    assert_eq!(card(RunEnd::Finished(Err(DriverError::NotInstalled("claude"))), claude), Some(BlockedWhy::Missing));
    assert_eq!(card(RunEnd::Finished(Err(DriverError::NotInstalled("codex"))), DriverKind::Codex), None, "the install step is Claude's");
    assert_eq!(card(RunEnd::Unavailable(Unavailable::UsageLimit { resets_at: None }), claude), None);
    assert!(last_event(&RunEnd::Finished(Ok(())), claude, false, None, false).is_none());
    assert!(matches!(last_event(&RunEnd::Stopped, claude, false, Some("s".into()), false), Some(Event::Done { ok: false, .. })));
}
