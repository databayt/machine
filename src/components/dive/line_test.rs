use super::{Feed, Line, Spot, parse};

fn ok(t: &str) -> Line {
    parse(t).unwrap().unwrap()
}

#[test]
fn every_command_reads() {
    assert_eq!(ok("open \"TextEdit\""), Line::Open("TextEdit".into()));
    assert_eq!(ok("  click #12 "), Line::Click { spot: Spot::Item(12), button: "left", count: 1 });
    assert_eq!(ok("click 300,40 double"), Line::Click { spot: Spot::At(300, 40), button: "left", count: 2 });
    assert_eq!(ok("click #3 right"), Line::Click { spot: Spot::Item(3), button: "right", count: 1 });
    assert_eq!(ok("type \"hello\""), Line::Type { spot: Spot::Focus, text: "hello".into() });
    assert_eq!(ok(r#"type #4 "قال \"نعم\"\n""#), Line::Type { spot: Spot::Item(4), text: "قال \"نعم\"\n".into() });
    assert_eq!(ok("press cmd+l"), Line::Press("cmd+l".into()));
    assert_eq!(ok("menu \"File\" > \"Export as PDF…\""), Line::Menu(vec!["File".into(), "Export as PDF…".into()]));
    assert_eq!(ok("scroll down"), Line::Scroll { direction: "down", amount: 5, spot: Spot::Focus });
    assert_eq!(ok("scroll up 10 #7"), Line::Scroll { direction: "up", amount: 10, spot: Spot::Item(7) });
    assert_eq!(ok("wait 500"), Line::Wait(500));
    assert_eq!(ok("look"), Line::Look);
    assert_eq!(ok("say \"one moment\""), Line::Say("one moment".into()));
    assert_eq!(ok("done"), Line::Done(String::new()));
    assert_eq!(ok("done \"Typed it.\""), Line::Done("Typed it.".into()));
    assert_eq!(ok("fail \"no such file\""), Line::Fail("no such file".into()));
    assert!(parse("fail").is_err(), "a failure says why");
    assert_eq!(parse("  "), Ok(None));
    assert_eq!(parse("```"), Ok(None));
}

#[test]
fn anything_else_is_refused_and_never_guessed() {
    for t in [
        "I will open TextEdit",
        "Open \"TextEdit\"",
        "open TextEdit",
        "open \"\"",
        "open \"TextEdit\" now",
        "click 12",
        "click #",
        "click #-1",
        "click #1 hard",
        "type hello",
        "type \"half",
        "type \"a\" \"b\"",
        "type \"bad \\x\"",
        "press",
        "press cmd+a cmd+c",
        "menu \"File\" \"Save\"",
        "menu \"File\" >",
        "scroll",
        "scroll sideways",
        "scroll down 500",
        "wait 99999",
        "look again",
        "done it",
        "1. open \"TextEdit\"",
    ] {
        assert!(parse(t).is_err(), "{t}");
    }
    assert!(parse(&format!("type \"{}\"", "a".repeat(2001))).is_err());
}

#[test]
fn a_line_runs_when_it_ends_however_it_is_cut() {
    let mut f = Feed::default();
    assert!(f.push("op").is_empty());
    assert!(f.push("en \"Text").is_empty());
    assert_eq!(f.push("Edit\"\r\npress cmd+n\nty"), [Ok(Line::Open("TextEdit".into())), Ok(Line::Press("cmd+n".into()))]);
    assert!(f.push("pe \"hel").is_empty());
    assert_eq!(f.finish().unwrap().unwrap_err(), "type \"hel", "half a command never runs");
    assert_eq!(f.finish(), None);
}

#[test]
fn the_last_line_needs_no_line_break_and_an_endless_one_is_dropped() {
    let mut f = Feed::default();
    f.push("look");
    assert_eq!(f.finish(), Some(Ok(Line::Look)));
    assert!(f.push(&"a".repeat(5_000))[0].is_err());
    assert_eq!(f.finish(), None);
}
