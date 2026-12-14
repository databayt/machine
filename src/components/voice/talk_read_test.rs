use super::*;

fn run(chunks: &[&str], end: bool) -> (Vec<BrainEvent>, Vec<Step>, Option<Result<(), Why>>) {
    let (mut events, mut steps, mut r) = (Vec::new(), Vec::new(), Reader::new("en"));
    for c in chunks {
        let got = r.push(c.as_bytes(), &mut |e| events.push(e));
        let stop = got != Step::More;
        steps.push(got);
        if stop {
            return (events, steps, None);
        }
    }
    let ended = end.then(|| r.end(&mut |e| events.push(e)));
    (events, steps, ended)
}

#[test]
fn an_error_before_any_words_is_a_failed_try_with_its_code() {
    for (reason, why) in [("off", Why::Off), ("cap", Why::Cap), ("billing", Why::Billing), ("invalid", Why::Invalid), ("model_error", Why::Server), ("surprise", Why::Server)] {
        let line = format!("data: {{\"type\":\"error\",\"reason\":\"{reason}\"}}\n");
        let (events, steps, _) = run(&[&line], false);
        assert_eq!(steps, [Step::Failed(why)], "{reason}");
        assert!(events.is_empty(), "nothing is said for a failed try");
    }
}

#[test]
fn a_stream_that_ends_with_no_words_is_empty() {
    assert_eq!(run(&[], true).2, Some(Err(Why::Empty)));
    assert_eq!(run(&["data: {\"type\":\"delta\"}\n", ": keep-alive\n"], true).2, Some(Err(Why::Empty)));
}

#[test]
fn words_then_the_end_is_a_complete_turn() {
    let (events, _, ended) = run(&["data: {\"type\":\"delta\",\"text\":\"Hi\"}\n"], true);
    assert_eq!(ended, Some(Ok(())));
    assert_eq!(events, [BrainEvent::Delta("Hi".into()), BrainEvent::Done(ReplySource::Haiku)]);
}

#[test]
fn done_finishes_the_turn() {
    let (events, steps, _) = run(&["data: {\"type\":\"delta\",\"text\":\"Hi\"}\ndata: {\"type\":\"done\"}\n"], false);
    assert_eq!(steps, [Step::Finished]);
    assert_eq!(events.last(), Some(&BrainEvent::Done(ReplySource::Haiku)));
}

#[test]
fn an_error_after_words_is_said_once_as_server_then_done() {
    let (events, steps, _) = run(&["data: {\"type\":\"delta\",\"text\":\"Hi\"}\n", "data: {\"type\":\"error\",\"reason\":\"cap\"}\n"], false);
    assert_eq!(steps, [Step::More, Step::Finished]);
    assert!(matches!(&events[1], BrainEvent::Error { code: "server", msg } if msg.ends_with("(server)")), "{events:?}");
    assert_eq!(events[2], BrainEvent::Done(ReplySource::Haiku));
}

#[test]
fn a_handoff_counts_as_words() {
    let mut r = Reader::new("ar");
    r.push(b"data: {\"type\":\"handoff\",\"dept\":\"tech\",\"text\":\"fix\"}\n", &mut |_| {});
    assert!(r.spoke());
}

#[test]
fn a_timing_is_passed_on_and_is_not_words() {
    let mut r = Reader::new("en");
    let mut events = Vec::new();
    let line = "data: {\"type\":\"timing\",\"ms\":{\"total\":905},\"brief\":\"memory\"}\n";
    assert_eq!(r.push(line.as_bytes(), &mut |e| events.push(e)), Step::More);
    assert!(!r.spoke(), "a timing alone is not a word");
    assert!(matches!(events.as_slice(), [BrainEvent::Timing(t)] if t.total == Some(905) && t.from.as_deref() == Some("memory")), "{events:?}");
    assert_eq!(r.end(&mut |_| {}), Err(Why::Empty));
}

#[test]
fn a_timing_that_does_not_parse_changes_nothing() {
    let (events, steps, ended) = run(&["data: {\"type\":\"timing\",\"ms\":\"x\"}\n", "data: {\"type\":\"delta\",\"text\":\"Hi\"}\n"], true);
    assert_eq!(steps, [Step::More, Step::More]);
    assert_eq!(events, [BrainEvent::Delta("Hi".into()), BrainEvent::Done(ReplySource::Haiku)]);
    assert_eq!(ended, Some(Ok(())));
}
