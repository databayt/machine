use super::{Cue, asked, cue};

#[test]
fn wait_is_heard_in_both_languages_and_only_when_it_is_all_that_was_said() {
    for said in ["Wait.", "wait, wait", "Okay, hold on.", "لحظة", "طيب استنى"] {
        assert_eq!(cue(said), Some(Cue::Wait), "{said}");
    }
    for said in ["Just a second", "One moment please.", "Give me a minute.", "Wait a minute", "ثانية واحدة", "دقيقه"] {
        assert_eq!(cue(said), Some(Cue::Moment), "{said}");
    }
    for said in ["Wait for the build to finish", "What is the second one?", "stop", "", "كم دقيقة باقي؟"] {
        assert_eq!(cue(said), None, "{said}");
    }
}

#[test]
fn a_nod_is_one_to_three_words_of_agreement() {
    for said in ["Yeah.", "Mm-hm.", "Okay, right.", "yeah yeah yeah", "أيوه", "ايوه", "تمام تمام", "نعم."] {
        assert_eq!(cue(said), Some(Cue::Nod), "{said}");
    }
    for said in ["no", "yes send it", "yeah yeah yeah yeah", "right now", "لا"] {
        assert_eq!(cue(said), None, "{said}");
    }
}

#[test]
fn a_question_is_the_last_thing_said() {
    assert!(asked("It is done. Shall I send it? ") && asked("أرسله؟"));
    assert!(!asked("Ready? I sent it.") && !asked(""));
}
