use super::*;

fn table() -> Learned {
    let mut t = Learned::new(["sales", "tech", "video"].map(str::to_owned).to_vec());
    for s in ["quote a price for a school", "follow up with the school about the contract", "write the proposal with price and timeline", "عرض سعر للمدرسة", "تابع مع المدرسة"] {
        t.add(s, "sales");
    }
    for s in ["fix the login page bug", "the build fails on the server", "check the page for errors", "صلح صفحة الدخول"] {
        t.add(s, "tech");
    }
    for s in ["cut the intro film", "record a demo of the app", "render the final film with captions"] {
        t.add(s, "video");
    }
    t.add("plan the party", "nobody");
    t
}

fn pick(t: &Learned, text: &str, picked: Option<&str>) -> Option<String> {
    t.instead(&words_of(text), picked, None).map(str::to_owned)
}

#[test]
fn a_reworded_request_finds_its_department() {
    let t = table();
    assert_eq!(pick(&t, "what price and timeline fit this school", None).as_deref(), Some("sales"));
    assert_eq!(pick(&t, "what price and timeline fit this school", Some("video")).as_deref(), Some("sales"));
    assert_eq!(pick(&t, "what price and timeline fit this school", Some("sales")), None, "already right");
    assert_eq!(pick(&t, "السعر والمدرسة والعرض", None).as_deref(), Some("sales"), "joined Arabic words still count");
}

#[test]
fn unknown_short_or_torn_words_change_nothing() {
    let t = table();
    assert_eq!(pick(&t, "good morning how are you", None), None);
    assert_eq!(pick(&t, "school price", None), None, "two words are too few");
    assert_eq!(pick(&t, "the page of the film", None), None, "two departments share it");
    assert_eq!(Learned::default().guess(&words_of("fix the login page"), None), None);
}

#[test]
fn a_question_is_examined_without_its_own_example() {
    let mut t = table();
    t.add("reticulate splines quickly please", "video");
    let w = words_of("reticulate splines quickly please");
    assert_eq!(t.guess(&w, None).map(|g| g.0), Some("video"));
    assert_ne!(t.guess(&w, Some("video")).map(|g| g.0), Some("video"));
}

/// Small talk and a bare yes must stay where the person is, with kun's real questions (skipped without a kun checkout).
#[test]
fn small_talk_moves_nobody() {
    let Ok(kun) = crate::pack::kun_dir() else { return };
    let all = crate::pack::departments_in(&kun);
    if all.len() < 2 {
        return;
    }
    let mut t = Learned::new(all);
    t.read_kun(&kun);
    for s in ["good morning how are you", "thanks a lot that was great", "yes please go ahead", "صباح الخير كيف حالك", "شكرا جزيلا ما قصرت", "ok lets continue from where we stopped", "what did you just say"] {
        assert_eq!(pick(&t, s, None), None, "{s}");
    }
}
