use super::{mark, open};
use crate::meeting::summary::{Item, Minutes, markdown};

const URL: &str = "https://github.com/databayt/kun/issues/4";

fn note(lang: &str) -> String {
    let item = |who: &str, text: &str| Item { text: text.into(), who: who.into(), at: "1:01:05".into() };
    let m = Minutes { summary: "s".into(), decisions: vec![item("", "ship")], tasks: vec![item("Ali Aseel", "Call the school (again)"), item("", "Write it down")] };
    format!("- [ ] mine\n\n{}\n## Transcript\n\n- [ ] said aloud\n", markdown(&m, lang))
}

#[test]
fn it_reads_back_exactly_the_tasks_the_minutes_wrote_in_both_languages() {
    for lang in ["en", "ar"] {
        let got: Vec<_> = open(&note(lang)).into_iter().map(|a| (a.who, a.text)).collect();
        assert_eq!(got, [("Ali Aseel".to_owned(), "Call the school (again)".to_owned()), (String::new(), "Write it down".to_owned())], "{lang}");
    }
    assert!(open("### Proposed tasks\n\n- [x] done\n- [ ] \n").is_empty());
}

#[test]
fn a_filed_task_carries_its_issue_and_is_not_offered_again() {
    let n = note("en");
    let first = open(&n).remove(0);
    let after = mark(&n, &first.line, URL).unwrap();
    assert!(after.contains(&format!("{} → {URL}\n", first.line)));
    assert_eq!(open(&after).len(), 1);
    assert_eq!(after.len(), n.len() + " → ".len() + URL.len(), "nothing else moves");
    // Sent twice, taken out by the person, or not an address of ours.
    assert_eq!(mark(&after, &first.line, URL), None);
    assert_eq!(mark("empty", &first.line, URL), None);
    assert_eq!(mark(&n, &first.line, "https://evil.example/databayt/"), None);
}
