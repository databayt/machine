use super::{Choices, brief, read};
use crate::{
    ending::Owner,
    meeting::{agreed::Agreed, agreed_types::SubChoice},
};

fn choices() -> Choices {
    let sub = |name: &str, dept: &str| SubChoice { name: name.into(), path: format!("{dept}.{name}"), title: name.into(), title_ar: name.into() };
    let owner = |login: &str, name: &str| Owner { login: login.into(), name: name.into() };
    Choices {
        repos: vec!["hogwarts".into(), "kun".into()],
        subs: vec![sub("outreach", "sales"), sub("web", "tech")],
        owners: vec![owner("abdout", "Abdout"), owner("aseel", "Ali Aseel"), owner("ali2", "Ali Omar")],
        me: "abdout".into(),
    }
}

fn task(who: &str) -> Agreed {
    Agreed { line: format!("- [ ] **{who}**: Call"), text: "Call the school".into(), who: who.into() }
}

#[test]
fn only_values_that_exist_are_kept_and_the_name_in_the_note_wins() {
    let answer = r#"Here: [{"i":1,"title":" Call the\nschool ","repo":"hogwarts","sub":"outreach","kind":"ops","priority":"P1","owner":"abdout"},
      {"i":"x"},{"i":2,"title":"","repo":"secret","sub":"legal","kind":"party","priority":"P9","owner":"nobody"}]"#;
    let got = read(answer, &[task("aseel"), task("Khalid"), task("Ali")], &choices());
    let row = |i: usize| [&got[i].title, &got[i].repo, &got[i].sub, &got[i].kind, &got[i].priority, &got[i].owner].map(String::as_str);
    assert_eq!(row(0), ["Call the school", "hogwarts", "outreach", "ops", "P1", "aseel"]);
    assert_eq!(row(1), ["Call the school", "kun", "web", "chore", "P2", "abdout"]);
    assert_eq!(got.iter().map(|t| t.cleaned).collect::<Vec<_>>(), [true, false, false]);
    assert_eq!(row(2), row(1), "two people are called Ali: nobody is guessed");
}

#[test]
fn without_claude_every_task_still_has_a_place() {
    for bad in ["", "][", "I cannot do that."] {
        let got = read(bad, &[task("")], &choices());
        assert_eq!((got.len(), got[0].repo.as_str(), got[0].owner.as_str(), got[0].cleaned), (1, "kun", "abdout", false), "{bad}");
    }
}

#[test]
fn the_brief_lists_every_choice_and_every_task() {
    let b = brief(&[task("Ali"), task("")], &choices());
    for has in ["repo: hogwarts, kun", "outreach (outreach, sales.outreach)", "aseel (Ali Aseel)", "1. [Ali] Call the school", "2. [nobody named] Call"] {
        assert!(b.contains(has), "{has}\n{b}");
    }
}
