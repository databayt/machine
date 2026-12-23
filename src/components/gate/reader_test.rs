use super::{place, placed};
use crate::{
    gate::settle::{plain_gate, plain_task},
    intent::{Reading, slots::Outcome},
    pack::station::Match,
};

fn reading(dept: Option<&str>) -> Reading {
    let mut gate = plain_gate("x", "x", "typed", "tech", None);
    gate.dept = dept.map(str::to_owned);
    let task = plain_task(&gate, "i", &[]);
    Reading { gate, task, outcome: Outcome::default() }
}

#[test]
fn the_words_choose_where_the_matcher_looks_and_the_screen_decides_only_when_they_do_not() {
    assert_eq!(place("tech", Some(&reading(Some("sales")))), ("sales".to_owned(), false));
    assert_eq!(place("tech", Some(&reading(Some("tech")))), ("tech".to_owned(), true));
    assert_eq!(place("tech", Some(&reading(None))), ("tech".to_owned(), true));
    assert_eq!(place("tech", None), ("tech".to_owned(), true));
}

#[test]
fn a_department_is_named_only_when_the_request_leaves_the_screen() {
    let m = |dept: Option<&str>| Match { id: Some("a.b.c".to_owned()), confidence: 0.9, dept: dept.map(str::to_owned), ..Match::default() };
    assert_eq!(placed(m(None), "tech", "sales".to_owned()).dept.as_deref(), Some("sales"));
    assert_eq!(placed(m(None), "tech", "tech".to_owned()).dept, None);
    assert_eq!(placed(m(Some("video")), "tech", "sales".to_owned()).dept.as_deref(), Some("video"));
    assert_eq!(placed(m(Some("tech")), "tech", "sales".to_owned()).dept, None);
}
