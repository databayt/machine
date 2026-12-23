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

/// Two departments, one ordinary word each, and what kun's questions would teach about `tech`.
fn two() -> crate::intent::read::Engine {
    let pack = |d: &str, k: &str| {
        serde_json::json!({ "department": d, "keywords": { "en": [k], "ar": [] }, "items": [], "repos": [], "routes": [], "default_route": "plan", "lead": d, "formulas": [],
            "sub_rules": [{ "name": k, "keywords": { "en": [], "ar": [] }, "formulas": [] }] })
    };
    let packs: Vec<crate::intent::read::Pack> = serde_json::from_value(serde_json::json!([pack("tech", "bug"), pack("video", "edit")])).unwrap();
    let mut e = crate::intent::read::Engine::new(&packs, &serde_json::json!({ "categories": [] }), &[]);
    e.learned = super::Learned::new(vec!["tech".to_owned(), "video".to_owned()]);
    for t in ["change the title in the readme file", "update the readme of the repo", "change a line in the settings file"] {
        e.learned.add(t, "tech");
    }
    for t in ["cut the interview", "make the reel shorter", "join the two clips"] {
        e.learned.add(t, "video");
    }
    e
}

#[test]
fn one_ordinary_word_does_not_take_a_sentence_out_of_the_department_it_reads_like() {
    use crate::{gate::vocab::Vocab, intent::read::GateInput};
    let e = two();
    let v = e.fold_vocab(&Vocab::default());
    let from = |home: &str, raw: &str| e.run_gate(&v, &GateInput { raw, source: "typed", selected_dept: home, repo: None, hidden: &[] }).used_dept;
    assert_eq!(from("tech", "edit the title in the readme file"), "tech", "the word counts as a keyword and as a sub, and is still one word");
    assert_eq!(from("tech", "edit the interview and join the clips"), "video", "the whole sentence is about video");
    assert_eq!(from("video", "edit the title in the readme file"), "tech", "from elsewhere the whole sentence still leads there");
}
