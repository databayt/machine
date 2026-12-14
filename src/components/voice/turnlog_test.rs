use serde_json::{Value, json};

use super::*;

fn row(mode: TurnMode, ms: StageMs) -> TurnRow {
    TurnRow {
        at: "1797154756".into(),
        mode,
        lang: Some("ar".into()),
        model: Some("base".into()),
        source: Some("haiku".into()),
        gate: None,
        forced: false,
        audio_ms: None,
        why: None,
        ms,
    }
}

fn converse(endpoint: u32, transcript: u32, first_sentence: u32, first_audio: u32) -> TurnRow {
    row(
        TurnMode::Converse,
        StageMs {
            endpoint: Some(endpoint),
            transcript: Some(transcript),
            first_token: Some(transcript + 100),
            first_sentence: Some(first_sentence),
            audio_ready: Some(first_sentence + 50),
            first_audio: Some(first_audio),
            ..StageMs::default()
        },
    )
}

fn measure<'a>(r: &'a Report, mode: TurnMode, name: &str) -> &'a Measure {
    let m = r.modes.iter().find(|m| m.mode == mode).unwrap();
    m.measures.iter().find(|x| x.name == name).unwrap()
}

#[test]
fn clean_clamps_numbers_and_drops_text() {
    let mut r = converse(1_000_000, 10, 20, 30);
    r.audio_ms = Some(u32::MAX);
    r.lang = Some("this is a whole sentence the person said".into());
    r.model = Some("عربي".into());
    r.source = Some("x".repeat(65));
    r.gate = Some("gate-1_a.b".into());
    r.at = "forged".into();
    let c = clean(r);
    assert_eq!(c.ms.endpoint, Some(600_000));
    assert_eq!(c.audio_ms, Some(600_000));
    assert_eq!((c.lang, c.model, c.source), (None, None, None));
    assert_eq!(c.gate.as_deref(), Some("gate-1_a.b"));
    assert_eq!(c.at, "");
    assert_eq!(clean(row(TurnMode::Reply, StageMs::default())).lang.as_deref(), Some("ar"));
}

#[test]
fn clean_drops_an_empty_string() {
    let mut r = row(TurnMode::Reply, StageMs::default());
    r.gate = Some(String::new());
    assert_eq!(clean(r).gate, None);
}

#[test]
fn append_then_read_round_trips_and_skips_broken_lines() {
    let dir = tempfile::tempdir().unwrap();
    let a = converse(400, 600, 1_000, 1_150);
    fs::write(dir.path().join(TURNS_FILE), format!("{}\nnot json\n\n{{\"mode\":\"nope\"}}\n", serde_json::to_string(&a).unwrap())).unwrap();
    append_in(dir.path(), &a).unwrap();
    let rows = read_in(dir.path(), 0);
    assert_eq!(rows, vec![a.clone(), a]);
}

#[test]
fn read_in_filters_by_time_and_tolerates_a_missing_file() {
    let dir = tempfile::tempdir().unwrap();
    assert_eq!(read_in(dir.path(), 0), Vec::<TurnRow>::new());
    let mut old = converse(1, 2, 3, 4);
    old.at = "100".into();
    let mut new = converse(5, 6, 7, 8);
    new.at = "200".into();
    append_in(dir.path(), &old).unwrap();
    append_in(dir.path(), &new).unwrap();
    assert_eq!(read_in(dir.path(), 150), vec![new]);
    assert_eq!(read_in(dir.path(), 0).len(), 2);
}

#[test]
fn a_serialised_row_holds_only_the_known_keys() {
    let mut r = converse(400, 600, 1_000, 1_150);
    r.gate = Some("g1".into());
    r.audio_ms = Some(5_000);
    r.forced = true;
    r.ms.cleaned = Some(1);
    r.ms.audio_end = Some(2);
    r.ms.interrupt = Some(3);
    r.ms.interrupt_stop = Some(4);
    let v: Value = serde_json::to_value(&r).unwrap();
    let top = ["at", "mode", "lang", "model", "source", "gate", "forced", "audio_ms", "ms"];
    let stages = [
        "endpoint", "transcript", "cleaned", "first_token", "first_sentence", "audio_ready", "first_audio", "audio_end", "interrupt",
        "interrupt_stop",
    ];
    assert!(v.as_object().unwrap().keys().all(|k| top.contains(&k.as_str())));
    assert!(v["ms"].as_object().unwrap().keys().all(|k| stages.contains(&k.as_str())));
    assert_eq!(v["mode"], "converse");
}

#[test]
fn a_row_the_page_sent_without_optional_keys_parses() {
    let r: TurnRow = serde_json::from_value(json!({ "mode": "dictation", "ms": { "transcript": 900 } })).unwrap();
    assert_eq!(r.mode, TurnMode::Dictation);
    assert_eq!(r.ms.transcript, Some(900));
    assert!(!r.forced);
}

#[test]
fn percentiles_are_nearest_rank() {
    assert_eq!(percentile(&[], 50), None);
    assert_eq!(percentile(&[7], 90), Some(7));
    assert_eq!(percentile(&[1, 2, 3, 4], 50), Some(2));
    assert_eq!(percentile(&[1, 2, 3, 4], 90), Some(4));
    let ten: Vec<u32> = (1..=10).collect();
    assert_eq!(percentile(&ten, 50), Some(5));
    assert_eq!(percentile(&ten, 90), Some(9));
    assert_eq!(percentile(&ten, 100), Some(10));
    assert_eq!(percentile(&ten, 0), Some(1));
}

#[test]
fn the_report_measures_each_stage_against_its_budget() {
    let rows = [converse(400, 600, 1_000, 1_150)];
    let r = report(&rows, &[]);
    let end = measure(&r, TurnMode::Converse, "end of turn");
    assert_eq!((end.n, end.p50, end.pass), (1, Some(400), Some(true)));
    assert_eq!(measure(&r, TurnMode::Converse, "transcript").p50, Some(200));
    assert_eq!(measure(&r, TurnMode::Converse, "first sentence").pass, Some(true));
    assert_eq!(measure(&r, TurnMode::Converse, "first audio").p50, Some(150));
    let total = measure(&r, TurnMode::Converse, "speech end to first audio");
    assert_eq!((total.p90, total.pass), (Some(1_150), Some(false)));
    let tok = measure(&r, TurnMode::Converse, "first token");
    assert_eq!((tok.p50, tok.budget, tok.pass), (Some(100), None, None));
    assert_eq!(measure(&r, TurnMode::Converse, "interrupt to silence").n, 0);
}

#[test]
fn forced_turns_are_counted_but_left_out_of_end_of_turn() {
    let mut forced = converse(1, 600, 1_000, 1_150);
    forced.forced = true;
    let r = report(&[converse(700, 900, 1_300, 1_400), forced], &[]);
    let m = r.modes.iter().find(|m| m.mode == TurnMode::Converse).unwrap();
    assert_eq!((m.count, m.forced), (2, 1));
    let end = measure(&r, TurnMode::Converse, "end of turn");
    assert_eq!((end.n, end.p50, end.pass), (1, Some(700), Some(false)));
}

#[test]
fn an_interrupted_turn_gets_the_interrupt_measure() {
    let mut r = converse(400, 600, 1_000, 1_150);
    r.ms.interrupt = Some(2_000);
    r.ms.interrupt_stop = Some(2_300);
    let rep = report(&[r], &[]);
    let m = measure(&rep, TurnMode::Converse, "interrupt to silence");
    assert_eq!((m.p50, m.pass), (Some(300), Some(false)));
}

#[test]
fn dictation_and_reply_measures() {
    let mut d = row(TurnMode::Dictation, StageMs { transcript: Some(1_000), cleaned: Some(1_400), ..StageMs::default() });
    d.audio_ms = Some(6_000);
    let reply = row(TurnMode::Reply, StageMs { first_token: Some(700), audio_end: Some(5_000), ..StageMs::default() });
    d.ms.mic = Some(120);
    d.ms.decode = Some(900);
    let r = report(&[d, reply], &[]);
    assert_eq!(measure(&r, TurnMode::Dictation, "mic opens").p50, Some(120));
    assert_eq!(measure(&r, TurnMode::Dictation, "speech model").p50, Some(900));
    assert_eq!(measure(&r, TurnMode::Dictation, "cleanup").p50, Some(400));
    let x = measure(&r, TurnMode::Dictation, "times real time");
    assert_eq!((x.unit, x.p50), ("x100", Some(600)));
    assert_eq!(measure(&r, TurnMode::Reply, "first token").p50, Some(700));
    assert_eq!(measure(&r, TurnMode::Reply, "audio end").p90, Some(5_000));
    assert!(render(&r).contains("6.00x"));
}

#[test]
fn the_seat_summary_matches_the_script() {
    let dir = tempfile::tempdir().unwrap();
    let lines = [
        r#"{"at":"1797154756","brief_bytes":9612,"briefed_ms":12683,"engine":"chatgpt","live_ms":14352,"ok":true}"#,
        r#"{"at":"1797154900","briefed_ms":10000,"engine":"chatgpt","live_ms":12000,"ok":true}"#,
        r#"{"at":"1797155000","engine":"chatgpt","ok":false,"reason":"limit"}"#,
        r#"{"at":"1797155100","ok":true,"probe":true,"briefed_ms":1}"#,
        "broken",
    ];
    fs::write(dir.path().join(SEAT_FILE), lines.join("\n")).unwrap();
    let seat = read_seat_in(dir.path(), 0);
    assert_eq!(seat.len(), 3);
    assert_eq!(seat[2].reason.as_deref(), Some("limit"));
    let s = report(&[], &seat).seat;
    assert_eq!((s.sessions, s.ok, s.success_pct), (3, 2, Some(67)));
    assert_eq!((s.briefed_median_ms, s.live_median_ms), (Some(11_342), Some(13_176)));
    let text = render(&report(&[], &seat));
    assert!(text.contains("briefed 11.3 s, live 13.2 s"), "seconds are rounded to a tenth, as the script does: {text}");
    assert_eq!(read_seat_in(dir.path(), 1_797_154_950).len(), 1);
}

#[test]
fn an_empty_report_renders() {
    let text = render(&report(&[], &[]));
    assert!(text.contains("Converse: 0 turns"));
    assert!(text.contains("seat: 0 sessions"));
}

#[test]
fn the_turn_log_is_its_own_file_and_leaves_the_gate_ledger_alone() {
    let dir = tempfile::tempdir().unwrap();
    let ledger = crate::gate::ledger::path_in(dir.path());
    assert_ne!(ledger, dir.path().join(TURNS_FILE), "the gate sync uploads the ledger; turn rows must never be in it");
    fs::write(&ledger, "{\"id\":\"g-1\"}\n").unwrap();
    let before = fs::read(&ledger).unwrap();
    append_in(dir.path(), &converse(400, 600, 1_000, 1_150)).unwrap();
    assert_eq!(fs::read(&ledger).unwrap(), before, "a turn row changed the ledger");
    assert_eq!(read_in(dir.path(), 0).len(), 1);
}

#[test]
fn words_ready_before_the_end_of_turn_count_as_no_transcript_wait() {
    // The early final: the text was ready 150 ms before the pause ended. The row stays in the numbers, at 0.
    let r = report(&[converse(500, 350, 900, 1_000)], &[]);
    let m = measure(&r, TurnMode::Converse, "transcript");
    assert_eq!((m.n, m.p50, m.pass), (1, Some(0), Some(true)));
}

#[test]
fn a_failed_turn_keeps_its_code_and_an_old_row_still_parses() {
    let mut failed = converse(400, 500, 900, 1_100);
    failed.why = Some("offline".into());
    let line = serde_json::to_string(&failed).unwrap();
    assert!(line.contains(r#""why":"offline""#), "{line}");
    assert_eq!(serde_json::from_str::<TurnRow>(&line).unwrap().why.as_deref(), Some("offline"));
    // a successful turn writes no `why` at all, and a row written before the field existed reads as none
    let ok = serde_json::to_string(&converse(400, 500, 900, 1_100)).unwrap();
    assert!(!ok.contains("why"), "{ok}");
    let old = r#"{"at":"1797154756","mode":"converse","lang":"ar","forced":false,"ms":{"endpoint":400}}"#;
    assert_eq!(serde_json::from_str::<TurnRow>(old).unwrap().why, None);
}

#[test]
fn clean_lets_only_a_short_code_through_as_why() {
    let mut row = converse(400, 500, 900, 1_100);
    row.why = Some("I cannot answer right now".into());
    assert_eq!(clean(row.clone()).why, None);
    row.why = Some("no_token".into());
    assert_eq!(clean(row).why.as_deref(), Some("no_token"));
}

#[test]
fn the_report_counts_failed_turns_by_code_when_there_are_any() {
    let mut rows = vec![converse(400, 500, 900, 1_100)];
    assert!(report(&rows, &[]).failed.is_empty());
    assert!(!render(&report(&rows, &[])).contains("failed turns"));
    for why in ["offline", "cap", "offline"] {
        let mut r = converse(400, 500, 900, 1_100);
        r.why = Some(why.into());
        rows.push(r);
    }
    let r = report(&rows, &[]);
    assert_eq!(r.failed.get("offline"), Some(&2));
    assert_eq!(r.failed.get("cap"), Some(&1));
    assert!(render(&r).contains("failed turns: 3 (cap 1, offline 2)"), "{}", render(&r));
}
