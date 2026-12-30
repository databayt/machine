use super::{args, joined, short, subs_in};
use crate::meeting::agreed_types::{AgreedTask, Joined};

fn task() -> AgreedTask {
    AgreedTask {
        line: "- [ ] **Ali**: call Mr Omar on Sunday (01:05)".into(),
        title: "Call the  school".into(),
        repo: "hogwarts".into(),
        sub: "outreach".into(),
        kind: "ops".into(),
        priority: "P1".into(),
        owner: "aseel".into(),
        cleaned: true,
    }
}

#[test]
fn an_issue_says_only_the_approved_title_and_the_same_task_is_the_same_issue() {
    let a = args(&task(), "n.md", true).unwrap();
    let after = |flag: &str| a.iter().position(|x| x == flag).map(|i| a[i + 1].as_str());
    assert_eq!((after("--title"), after("--dept"), after("--label")), (Some("Call the school"), Some("outreach"), Some("needs:human")));
    assert!(!a.iter().any(|x| x.contains("Omar") || x.contains("n.md")), "the meeting's own words stay in the note");
    assert!(a.contains(&"--guard".to_owned()), "the script refuses what must not be public");
    let retitled = AgreedTask { title: "Ring".into(), ..task() };
    let key = |a: &[String]| a[a.iter().position(|x| x == "--key").unwrap() + 1].clone();
    assert_eq!(key(&a), key(&args(&retitled, "n.md", false).unwrap()));
    assert_ne!(key(&a), key(&args(&task(), "other.md", true).unwrap()));
    assert!(!args(&task(), "n.md", false).unwrap().contains(&"needs:human".to_owned()));
}

#[test]
fn what_is_not_a_choice_is_refused() {
    let t = task();
    for bad in [
        AgreedTask { title: " ".into(), ..t.clone() },
        AgreedTask { title: "x".repeat(201), ..t.clone() },
        AgreedTask { repo: "../x".into(), ..t.clone() },
        AgreedTask { sub: "--json".into(), ..t.clone() },
        AgreedTask { owner: String::new(), ..t.clone() },
        AgreedTask { kind: "party".into(), ..t.clone() },
        AgreedTask { priority: "P9".into(), ..t },
    ] {
        assert!(args(&bad, "n.md", true).is_err(), "{bad:?}");
    }
}

#[test]
fn the_sprint_scripts_answer_is_read() {
    assert_eq!(short("https://github.com/databayt/kun/issues/4").as_deref(), Some("kun#4"));
    assert_eq!(short("https://github.com/databayt/kun/pull/4"), None);
    let out = r#"{"action":"joined","added":[{"issue":"kun#4"}],"skipped":[{"issue":"kun#5","reason":"already in a sprint"}],"errors":[]}"#;
    assert_eq!(joined(out), Some(Joined { added: 1, skipped: vec!["kun#5: already in a sprint".into()] }));
    assert_eq!(joined("nothing"), None);
}

#[test]
fn a_department_with_private_data_still_takes_tasks() {
    let kun = tempfile::tempdir().unwrap();
    for (dept, data, sub) in [("tech", "private", "web"), ("video", "own", "edit")] {
        let d = kun.path().join("departments").join(dept);
        std::fs::create_dir_all(&d).unwrap();
        std::fs::write(d.join("prompt.md"), "x").unwrap();
        std::fs::write(d.join("pack.json"), format!(r#"{{ "department": "{dept}", "title": "T", "data": "{data}", "subs": [{{ "name": "{sub}", "title": "S" }}] }}"#)).unwrap();
    }
    assert_eq!(subs_in(kun.path()).iter().map(|s| s.path.as_str()).collect::<Vec<_>>(), ["tech.web", "video.edit"]);
}
