use super::*;

fn line(name: &str, text: &str, at_ms: u32) -> Line {
    Line {
        name: name.into(),
        track: "id".into(),
        text: text.into(),
        lang: "en".into(),
        at_ms,
    }
}

#[test]
fn the_clock_shows_minutes_and_from_the_first_hour_hours() {
    assert_eq!(clock(0), "00:00");
    assert_eq!(clock(65_400), "01:05");
    assert_eq!(clock(3_599_999), "59:59");
    assert_eq!(clock(3_725_000), "1:02:05");
}

#[test]
fn english_lines_follow_the_heading_in_time_order() {
    let a = append(
        "# Standup\n",
        &[line("Bob", "second", 9_000), line("Alice", "first", 1_000)],
        "en",
        10_000,
    );
    assert_eq!(
        a.body,
        "# Standup\n\n## Transcript\n\n**Alice** (00:01): first\n\n**Bob** (00:09): second\n"
    );
    assert_eq!((a.kept, a.total), (2, 2));
}

#[test]
fn arabic_gets_the_arabic_heading_and_keeps_its_words() {
    let a = append(
        "",
        &[
            line("علي", "السلام عليكم", 61_000),
            line("Sara", "hello  there\nfriend", 62_000),
        ],
        "ar",
        10_000,
    );
    assert_eq!(
        a.body,
        "## النص\n\n**علي** (01:01): السلام عليكم\n\n**Sara** (01:02): hello there friend\n"
    );
}

#[test]
fn lines_that_do_not_fit_are_left_out_from_the_end() {
    let lines = [
        line("A", "one", 1_000),
        line("A", "two", 2_000),
        line("A", "three", 3_000),
    ];
    let full = append("", &lines, "en", 10_000);
    let max = full.body.len() - 3;
    let cut = append("", &lines, "en", max);
    assert_eq!((cut.kept, cut.total), (2, 3));
    assert!(cut.body.len() <= max && cut.body.ends_with("two\n"));
}

#[test]
fn a_note_with_no_room_comes_back_unchanged() {
    let a = append("x", &[line("A", "one", 1)], "en", 5);
    assert_eq!((a.body.as_str(), a.kept, a.total), ("x", 0, 1));
}

#[test]
fn names_and_text_cannot_break_the_markdown() {
    let l = line("**Al**\nice", "  ", 0);
    assert!(line_md(&l).is_none(), "no words, no line");
    let md = line_md(&line("**Al**\nice", "hi", 0)).unwrap();
    assert_eq!(md, "**Al ice** (00:00): hi");
    let md = line_md(&Line {
        name: " ".into(),
        track: "user-7".into(),
        ..line("", "hi", 0)
    })
    .unwrap();
    assert_eq!(md, "**user-7** (00:00): hi");
}
