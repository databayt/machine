#![allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right

use std::path::PathBuf;

use super::*;

fn home() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../src/components/support/fixtures/help/home")
}

/// 2026-12-10T10:00:00Z
const NOW: u64 = 1_796_896_800;

#[test]
fn the_doors_count_the_last_day_and_show_masked_text() {
    let doors = channels_in(&home(), NOW);
    assert_eq!(doors.iter().map(|d| d.door.as_str()).collect::<Vec<_>>(), ["whatsapp", "chatbot", "report", "help"]);
    let wa = &doors[0];
    assert_eq!((wa.ok, wa.reason.clone()), (Some(true), None));
    // 001, 002 and 005 (no door = whatsapp) are within a day, 003 (two days old) is not.
    assert_eq!(wa.count_24h, 3);
    assert_eq!(wa.latest.len(), 4);
    assert_eq!(wa.latest[0].case_id.as_deref(), Some("alabidae-20261210-005"));
    assert_eq!(wa.last_at.as_deref(), Some("2026-12-10T09:40:00.000Z"));
    let first = wa.latest.iter().find(|r| r.case_id.as_deref() == Some("alabidae-20261210-001")).expect("case 001");
    assert_eq!(first.text, "I cannot log in, call [PHONE_1] or [PHONE] or [EMAIL]");
    assert_eq!(first.chat, "admin");
    let five = wa.latest.iter().find(|r| r.case_id.as_deref() == Some("alabidae-20261210-005")).expect("case 005");
    assert_eq!(five.text, "", "no scrubbed text: the raw text is never a fallback");
}

#[test]
fn nothing_private_is_in_the_answer() {
    let json = serde_json::to_string(&channels_in(&home(), NOW)).expect("json");
    for secret in ["SECRET-SENDER", "RAW", "0912", "me@school.sd"] {
        assert!(!json.contains(secret), "{secret} leaked");
    }
}

#[test]
fn the_inbox_doors_are_unknown_while_it_is_off_and_help_is_not_wired() {
    let doors = channels_in(&home(), NOW);
    let (chatbot, report, help) = (&doors[1], &doors[2], &doors[3]);
    assert_eq!((chatbot.ok, chatbot.reason.as_deref()), (None, Some("off")));
    assert_eq!(chatbot.latest.len(), 1);
    assert_eq!((chatbot.latest[0].chat.as_str(), chatbot.count_24h), ("teacher", 1));
    assert_eq!((report.ok, report.reason.as_deref(), report.latest.len()), (None, Some("off"), 0));
    assert_eq!((help.ok, help.reason.as_deref()), (None, Some("not-wired")));
    assert!(channels_in(&PathBuf::from("/no/such/home"), NOW).iter().all(|d| d.latest.is_empty() && d.ok.is_none()));
}

#[test]
fn masking_cuts_and_folds() {
    assert_eq!(channels::masked("  a\n\n b  ", 10), "a b");
    assert_eq!(channels::masked("abcdefghij", 4), "abcd…");
    assert_eq!(channels::masked("رقمي ٠٩١٢٣٤٥٦٧٨", 40), "رقمي [PHONE]");
    assert_eq!(channels::masked("order 12 of 34", 40), "order 12 of 34");
}

#[test]
fn gaps_group_the_same_question_and_skip_what_triage_covered() {
    let gaps = gaps_in(&home());
    // 002 and 003 are one question ("report cards" vs "report-cards"); 004 is another; 001 is covered; 005 was never triaged.
    assert_eq!(gaps.len(), 2);
    assert_eq!((gaps[0].count, gaps[0].symptom.as_str()), (2, "How do I print the report cards?"));
    assert_eq!(gaps[0].case_id, "alabidae-20261210-002", "the newest case of the group");
    assert_eq!(gaps[0].last_at.as_deref(), Some("2026-12-10T08:00:00.000Z"));
    assert_eq!((gaps[1].count, gaps[1].topic.as_str()), (1, "other"));
    assert_eq!(gaps::symptom_key("أَحمد، إلى المدرسة"), gaps::symptom_key("احمد الى المدرسه"));
}

#[test]
fn guides_come_from_both_languages_and_match_videos_by_flow() {
    let g = guides_in(&home());
    assert_eq!(g.iter().map(|x| x.slug.as_str()).collect::<Vec<_>>(), ["add-student", "contact"], "the index page is skipped");
    assert_eq!((g[0].title_en.as_str(), g[0].title_ar.as_str()), ("Add a student", "إضافة طالب"));
    assert_eq!(g[0].langs, ["ar", "en"]);
    assert_eq!(g[0].videos, ["add-student/video-ar"]);
    assert_eq!(g[1].langs, ["en"]);
    assert_eq!((g[1].title_ar.as_str(), g[1].videos.clone()), ("Contact us", vec!["teacher-start/reel-ar".to_owned()]), "a FlowMedia in the body counts");
    assert!(guides_in(&PathBuf::from("/no/such/home")).is_empty());
}

#[test]
fn videos_take_the_h264_mp4_and_only_https() {
    let v = videos_in(&home());
    assert_eq!(v.iter().map(|x| x.id.as_str()).collect::<Vec<_>>(), ["add-student/video-ar", "story", "teacher-start/reel-ar"], "an image and an insecure url are left out");
    let story = &v[1];
    assert_eq!(story.url, "https://cdn.databayt.org/hogwarts/story.mp4?v=b");
    assert!(story.poster.is_some() && story.guides.is_empty());
    assert_eq!(v[0].guides, ["add-student"]);
    assert_eq!(v[0].seconds, Some(130.2));
    assert!(v[2].poster.is_none(), "a reel has no poster");
}

const REPORTS: &str = include_str!("fixtures/help/reports.json");

#[test]
fn reports_split_by_the_human_gate() {
    let open = parse_reports(REPORTS, "open").expect("open");
    assert_eq!(open.iter().map(|r| (r.repo.as_str(), r.number, r.lane.as_str())).collect::<Vec<_>>(), [("hogwarts", 12, "team"), ("hogwarts", 7, "legacy")], "a foreign link is dropped, the team lane first");
    let accepted = parse_reports(REPORTS, "accepted").expect("accepted");
    assert_eq!(accepted.iter().map(|r| (r.repo.as_str(), r.number)).collect::<Vec<_>>(), [("mkan", 30)], "the repo comes from nameWithOwner too");
    let fixing = parse_reports(REPORTS, "fixing").expect("fixing");
    assert_eq!(fixing.iter().map(|r| r.number).collect::<Vec<_>>(), [31, 32]);
    assert!(parse_reports(REPORTS, "closed").is_err());
    assert!(parse_reports("not json", "open").expect("empty").is_empty());
}
