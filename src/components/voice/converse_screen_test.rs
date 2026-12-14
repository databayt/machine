use super::*;

fn turn(role: &str, text: &str) -> ChatTurn {
    ChatTurn { role: role.into(), text: text.into() }
}

#[test]
fn the_time_is_the_local_minute_with_its_offset() {
    assert_eq!(local_time(1_797_259_500, 120).as_deref(), Some("2026-12-14T16:45+02:00"));
    assert_eq!(local_time(1_797_259_500, 0).as_deref(), Some("2026-12-14T14:45+00:00"));
    assert_eq!(local_time(1_797_259_500, -330).as_deref(), Some("2026-12-14T09:15-05:30"));
    assert_eq!(local_time(1_797_259_500, 840).as_deref(), Some("2026-12-15T04:45+14:00"));
}

#[test]
fn the_day_rolls_over_in_both_directions() {
    // 2026-12-31T23:30Z is already the new year two hours east, and 2027-01-01T00:30Z is still the old one five hours west.
    assert_eq!(local_time(1_798_759_800, 120).as_deref(), Some("2027-01-01T01:30+02:00"));
    assert_eq!(local_time(1_798_763_400, -300).as_deref(), Some("2026-12-31T19:30-05:00"));
}

#[test]
fn a_leap_day_and_the_first_second_of_a_year() {
    assert_eq!(local_time(1_835_481_540, 0).as_deref(), Some("2028-02-29T23:59+00:00"));
    assert_eq!(local_time(1_835_481_540, 1).as_deref(), Some("2028-03-01T00:00+00:01"));
    assert_eq!(local_time(1_798_761_600, 0).as_deref(), Some("2027-01-01T00:00+00:00"));
    assert_eq!(local_time(0, 0).as_deref(), Some("1970-01-01T00:00+00:00"));
    assert_eq!(local_time(-1, 0).as_deref(), Some("1969-12-31T23:59+00:00"));
}

#[test]
fn an_offset_beyond_fourteen_hours_gives_no_time() {
    assert_eq!(local_time(0, 841), None);
    assert_eq!(local_time(0, -841), None);
    assert!(local_time(0, -840).is_some());
}

#[test]
fn the_chat_is_capped_whatever_the_page_sent() {
    let long = "ش".repeat(700);
    let mut chat: Vec<ChatTurn> = (0..9).map(|i| turn(if i % 2 == 0 { "user" } else { "assistant" }, &format!("m{i}"))).collect();
    chat.insert(3, turn("system", "hidden"));
    chat.insert(4, turn("user", "  \n"));
    chat.push(turn("assistant", &long));
    let kept = cap_chat(chat);
    assert_eq!(kept.len(), CHAT_MAX);
    assert_eq!(kept[0].text, "m4");
    assert_eq!(kept[5].text.chars().count(), CHAT_TEXT_MAX);
    assert!(kept.iter().all(|t| t.role == "user" || t.role == "assistant"));
    assert_eq!(cap_chat(vec![turn("user", "")]), Vec::<ChatTurn>::new());
}

#[test]
fn a_screen_must_fit_the_pattern() {
    for ok in ["chat", "settings/voice", "a.b_c-d", "x"] {
        assert!(screen_ok(ok), "{ok}");
    }
    for bad in ["", "has space", "شاشة", "a?b", &"a".repeat(65)] {
        assert!(!screen_ok(bad), "{bad}");
    }
    assert!(screen_ok(&"a".repeat(64)));
    assert_eq!(Look::new(Some("bad name".into()), None, None).screen(), None);
    assert_eq!(Look::new(Some("chat".into()), None, None).screen().as_deref(), Some("chat"));
}

#[test]
fn the_look_gives_a_time_only_for_a_usable_offset() {
    assert!(Look::new(None, None, None).time().is_none());
    assert!(Look::new(None, Some(900), None).time().is_none());
    let t = Look::new(None, Some(120), None).time().unwrap();
    assert!(t.len() == 22 && t.ends_with("+02:00"), "{t}");
}

#[test]
fn the_rule_runs_on_every_push_and_a_failing_push_clears_the_snapshot() {
    let look = Look::new(None, None, Some(DataClass::Own));
    let chat = vec![turn("user", "hi"), turn("assistant", "hello")];
    look.push_chat(chat.clone(), Some(false));
    assert_eq!(look.chat(), chat);
    // the chat turned private while the conversation was open
    look.push_chat(chat.clone(), Some(true));
    assert_eq!(look.chat(), Vec::<ChatTurn>::new());
    look.push_chat(chat.clone(), Some(false));
    assert_eq!(look.chat().len(), 2);
    // an absent answer reads as private
    look.push_chat(chat, None);
    assert_eq!(look.chat(), Vec::<ChatTurn>::new());
}

#[test]
fn a_private_or_unknown_department_never_sends_the_chat() {
    for class in [Some(DataClass::Private), None] {
        let look = Look::new(None, None, class);
        look.push_chat(vec![turn("user", "hi")], Some(false));
        assert_eq!(look.chat(), Vec::<ChatTurn>::new(), "{class:?}");
    }
}
