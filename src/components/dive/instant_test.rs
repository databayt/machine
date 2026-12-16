use super::{MOD, instant, is_stop};
use crate::dive::line::Line;

#[test]
fn only_the_whole_phrase_stops() {
    for t in ["stop", "Stop!", "STOP.", "cancel", "توقف", "وقف", "قِف", "خلاص.", "إلغاء"] {
        assert!(is_stop(t), "{t}");
    }
    for t in ["stop the music", "cancel my meeting", "وقف الموسيقى", "", "don't stop"] {
        assert!(!is_stop(t), "{t}");
    }
}

#[test]
fn simple_commands_run_at_once_in_both_languages() {
    for t in ["scroll down", "Scroll down, please.", "انزل"] {
        assert!(matches!(instant(t), Some(Line::Scroll { direction: "down", .. })), "{t}");
    }
    assert_eq!(instant("كبّر"), Some(Line::Press(format!("{MOD}+="))));
    for t in ["next tab", "التبويب التالي"] {
        assert_eq!(instant(t), Some(Line::Press("ctrl+tab".into())), "{t}");
    }
    for (t, name) in [("open Safari", "Safari"), ("Open Visual Studio Code!", "Visual Studio Code"), ("افتح سفاري", "سفاري")] {
        assert_eq!(instant(t), Some(Line::Open(name.into())), "{t}");
    }
}

#[test]
fn anything_longer_goes_to_the_planner() {
    for t in [
        "open TextEdit and type hello",
        "open Safari then go to my mail",
        "open the file in Preview",
        "open Notes, write a list",
        "open example.com",
        "افتح سفاري ثم ابحث",
        "افتح سفاري وابحث عن المدرسة",
        "open",
        "scroll down and click Save",
        "type hello",
    ] {
        assert_eq!(instant(t), None, "{t}");
    }
}
