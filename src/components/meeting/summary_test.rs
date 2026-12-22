use super::{Item, Minutes, brief, markdown, place, read};
use crate::meeting::transcript_types::Line;

fn line(at_s: u32, name: &str, text: &str) -> Line {
    Line {
        name: name.into(),
        track: name.to_lowercase(),
        text: text.into(),
        lang: "en".into(),
        at_ms: at_s * 1000,
    }
}

fn talk() -> Vec<Line> {
    vec![
        line(65, "Ali", "agreed, we ship on Sunday"),
        line(3, "Sara", "can we ship   on Sunday?"),
        line(70, "Sara", "Omar will write the notes"),
    ]
}

#[test]
fn the_model_reads_the_lines_in_time_order_with_their_times() {
    assert_eq!(
        brief(&talk()),
        "The transcript:\n\n[00:03] Sara: can we ship on Sunday?\n[01:05] Ali: agreed, we ship on Sunday\n[01:10] Sara: Omar will write the notes"
    );
}

#[test]
fn what_cites_no_real_line_is_dropped_and_an_unknown_person_is_not_named() {
    let answer = r##"```json
{"summary":"# They agreed\n to ship.","decisions":[{"text":"Ship on Sunday","at":"[01:05]"},{"text":"Hire two people","at":"09:59"}],
"tasks":[{"text":"Write the notes","who":"Omar","at":"01:10"},{"text":"Call the bank","who":"Khalid","at":"00:03"},{"text":" ","who":"Ali","at":"00:03"}]}
```"##;
    let m = read(answer, &talk()).unwrap();
    assert_eq!(m.summary, "They agreed to ship.");
    assert_eq!(m.decisions, [Item { text: "Ship on Sunday".into(), who: String::new(), at: "01:05".into() }]);
    // Omar did not speak but was named; nobody ever said Khalid.
    assert_eq!(m.tasks.iter().map(|t| (t.who.as_str(), t.at.as_str())).collect::<Vec<_>>(), [("Omar", "01:10"), ("", "00:03")]);
}

#[test]
fn an_answer_that_is_not_minutes_is_nothing() {
    for bad in ["", "I cannot do that.", "{\"summary\":\"\"}", "}{", "{\"decisions\":[]}"] {
        assert_eq!(read(bad, &talk()), None, "{bad}");
    }
}

fn minutes() -> Minutes {
    let item = |who: &str| Item { text: "x".into(), who: who.into(), at: "01:05".into() };
    Minutes { summary: "s".into(), decisions: vec![item("")], tasks: vec![item("Ali"), item("")] }
}

#[test]
fn the_section_names_its_parts_in_the_notes_language_and_leaves_out_an_empty_one() {
    assert_eq!(
        markdown(&minutes(), "en"),
        "## Summary\n\ns\n\n### Decisions\n\n- x (01:05)\n\n### Proposed tasks\n\n- [ ] **Ali**: x (01:05)\n- [ ] x (01:05)\n"
    );
    let none = Minutes { decisions: vec![], tasks: vec![], ..minutes() };
    assert_eq!(markdown(&none, "ar"), "## الملخص\n\ns\n");
}

#[test]
fn it_goes_above_the_last_transcript_and_nothing_else_moves() {
    let note = "agenda ## Transcript\n\n## Transcript\n\nold\n\n## Transcript\n\nnew\n";
    assert_eq!(
        place(note, "## Summary\n\ns\n", "en", 1_000).as_deref(),
        Some("agenda ## Transcript\n\n## Transcript\n\nold\n\n## Summary\n\ns\n\n## Transcript\n\nnew\n")
    );
    // The person took the transcript out while Claude was writing, or the note is full.
    assert_eq!(place("agenda", "## Summary\n", "en", 1_000), None);
    assert_eq!(place(note, "## Summary\n", "en", 20), None);
}
