use super::*;

fn film(id: &str, title: &str, status: &str, updated: &str, next: Option<&str>) -> FilmSummary {
    FilmSummary { id: id.into(), title: title.into(), brand: "hogwarts".into(), slug: id.into(), version: "V001".into(), status: status.into(), updated: updated.into(), next: next.map(Into::into), focus: vec![] }
}

fn gate(id: &str, title: &str, stage: &str, days: u32) -> QueueRow {
    QueueRow { film: id.into(), title: title.into(), kind: "gate".into(), stage: stage.into(), days: Some(days), since: String::new(), command: Some("node .x".into()), issue: None, issue_url: None }
}

#[test]
fn the_note_follows_the_order() {
    let films = [film("a", "Intro", "in-production", "2026-12-13", Some("edit")), film("b", "Spotlight", "in-production", "2026-12-01", Some("script")), film("c", "Old", "shipped", "2026-12-14", None)];
    let rows = [gate("b", "Spotlight", "script", 21), gate("a", "Intro", "look", 1)];
    assert_eq!(
        note(&films, &rows).as_deref(),
        Some("Open film: Intro (hogwarts). Next stage: edit. Gate waiting: Spotlight: script, 21 days. Gate waiting: Intro: look, 1 day. 1 other film open.")
    );
}

#[test]
fn nothing_to_say_is_no_note() {
    assert_eq!(note(&[], &[]), None);
    assert_eq!(note(&[film("c", "Old", "shipped", "2026-12-14", None)], &[]), None);
}

#[test]
fn the_note_is_cut_from_the_end_on_a_character() {
    let long = "فيلم ".repeat(12);
    let films: Vec<FilmSummary> = (0..9).map(|i| film(&format!("f{i}"), &long, "in-production", &format!("2026-12-0{i}"), Some("edit"))).collect();
    let rows: Vec<QueueRow> = (0..5).map(|i| gate(&format!("f{i}"), &long, "look", 3)).collect();
    let n = note(&films, &rows).expect("note");
    assert!(n.len() <= NOW_MAX_BYTES, "{}", n.len());
    assert!(n.starts_with("Open film:"));
    assert!(n.ends_with('.') && !n.contains('\n'));
    assert!(n.matches("Gate waiting").count() <= 3);
}

#[test]
fn paths_and_newlines_never_get_in() {
    let films = [film("a", "Intro\n/Users/abdout/media/x ~/secret C:\\tmp `rm` ok", "making", "2026-12-13", Some("edit"))];
    let n = note(&films, &[]).expect("note");
    assert_eq!(n, "Open film: Intro ok (hogwarts). Next stage: edit.");
}
