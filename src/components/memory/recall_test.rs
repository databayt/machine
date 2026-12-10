use super::*;
use crate::memory::{
    files::now,
    fixture::{Fx, age, fact},
};

fn ids(r: &[Recalled]) -> Vec<String> {
    r.iter().map(|x| x.row.slug.clone()).collect()
}

fn fx_with_three() -> Fx {
    let mut fx = Fx::new();
    fx.me("pricing.md", &fact("Hogwarts pricing", "24 SAR per student", "project", "The price is 24 SAR per student with a yearly minimum."));
    fx.me("voice.md", &fact("Voice notes", "Gemini stock voice", "feedback", "Use the stock voice, no captions."));
    fx.me("school.md", &fact("مدرسة الإبداع", "المدرسة على الإنترنت منذ نوفمبر", "project", "المدرسة تعمل بتطبيقها الخاص «الإبداع»."));
    fx.reindex();
    fx
}

#[test]
fn the_match_is_found_and_the_stranger_is_not() {
    let fx = fx_with_three();
    let hits = recall(&fx.store, "price per student", &[], None, 5, now()).unwrap();
    assert_eq!(ids(&hits), ["pricing"]);
}

#[test]
fn arabic_spellings_find_each_other() {
    let fx = fx_with_three();
    // the alef forms, ta marbuta and the article differ from the file's spelling
    for q in ["مدرسه الابداع", "المدرسة", "إبداع"] {
        let hits = recall(&fx.store, q, &[], None, 5, now()).unwrap();
        assert_eq!(ids(&hits), ["school"], "{q}");
    }
}

#[test]
fn a_query_full_of_fts_syntax_is_only_words() {
    let fx = fx_with_three();
    for q in ["\"price\" OR (", "price*", "NEAR(price voice)", "a AND NOT b", "title:price", "'; select 1; --", "((("] {
        recall(&fx.store, q, &[], None, 5, now()).unwrap_or_else(|e| panic!("{q}: {e}"));
    }
    assert_eq!(match_expr("Price, \"per\" student!").unwrap(), "\"price\" OR \"per\" OR \"student\"");
    assert_eq!(match_expr("  ?! "), None);
    assert_eq!(fx.store.count().unwrap(), 3);
}

#[test]
fn an_older_fact_scores_lower_than_the_same_fact_fresh() {
    let mut fx = Fx::new();
    let old = fx.me("old.md", &fact("Deploy rule", "deploy after nine", "feedback", "Deploy after nine in the evening."));
    fx.me("new.md", &fact("Deploy rule", "deploy after nine", "feedback", "Deploy after nine in the evening!"));
    age(&old, 180);
    fx.reindex();
    let hits = recall(&fx.store, "deploy after nine", &[], None, 5, now()).unwrap();
    assert_eq!(ids(&hits), ["new", "old"]);
    assert!(hits[0].score > hits[1].score * 10.0);
}

#[test]
fn importance_and_uses_lift_a_fact() {
    let mut fx = Fx::new();
    fx.me("a.md", "---\nname: Alpha rule\nimportance: 1\n---\n\nship rule text");
    fx.me("b.md", "---\nname: Beta rule\nimportance: 5\n---\n\nship rule text");
    fx.reindex();
    assert_eq!(ids(&recall(&fx.store, "ship rule", &[], None, 5, now()).unwrap()), ["b", "a"]);
    // a is used so often that 1 x (1 + ln(1 + uses)) passes 5 x (1 + ln 2)
    let a = fx.id("a");
    fx.store.bump(&vec![a; 5000], now()).unwrap();
    assert_eq!(ids(&recall(&fx.store, "ship rule", &[], None, 5, now()).unwrap())[0], "a");
}

#[test]
fn a_pinned_fact_is_always_a_candidate_and_a_closed_one_never() {
    let fx = fx_with_three();
    fx.store.set_pinned(fx.id("voice"), true).unwrap();
    let hits = recall(&fx.store, "price per student", &[], None, 5, now()).unwrap();
    assert!(ids(&hits).contains(&"voice".to_owned()) && ids(&hits).contains(&"pricing".to_owned()));
    // no words at all: only the pinned fact
    assert_eq!(ids(&recall(&fx.store, "", &[], None, 5, now()).unwrap()), ["voice"]);
    fx.store.close(fx.id("pricing"), now(), None, None).unwrap();
    assert!(!ids(&recall(&fx.store, "price per student", &[], None, 5, now()).unwrap()).contains(&"pricing".to_owned()));
    // a closed pinned fact is gone too
    fx.store.close(fx.id("voice"), now(), None, None).unwrap();
    assert_eq!(recall(&fx.store, "", &[], None, 5, now()).unwrap().len(), 0);
}

#[test]
fn scope_and_department_narrow_the_candidates() {
    let mut fx = Fx::new();
    fx.me("m.md", "---\nname: Shared tip\ndept: sales\n---\n\nquote in riyals");
    fx.org("o.md", "---\nname: Shared tip org\n---\n\nquote in riyals");
    fx.me("v.md", "---\nname: Video tip\ndept: video\n---\n\nquote in riyals");
    fx.reindex();
    let q = |scopes: &[&str], dept: Option<&str>| {
        let s: Vec<String> = scopes.iter().map(|s| (*s).to_owned()).collect();
        let mut v = ids(&recall(&fx.store, "quote riyals", &s, dept, 10, now()).unwrap());
        v.sort();
        v
    };
    assert_eq!(q(&[], None), ["m", "o", "v"]);
    assert_eq!(q(&["org"], None), ["o"]);
    assert_eq!(q(&[], Some("sales")), ["m", "o"]);
    assert_eq!(q(&["me"], Some("video")), ["v"]);
}

#[test]
fn recall_counts_a_use_and_k_limits_the_answer() {
    let fx = fx_with_three();
    let hits = recall(&fx.store, "price voice stock student", &[], None, 1, 1_800_000_000).unwrap();
    assert_eq!(hits.len(), 1);
    let row = fx.store.row(hits[0].row.id).unwrap().unwrap();
    assert_eq!((row.uses, row.last_used), (1, Some(1_800_000_000)));
    assert!(fx.store.list(None, false).unwrap().iter().filter(|r| r.id != row.id).all(|r| r.uses == 0));
}

#[test]
fn the_score_is_the_documented_formula() {
    let fx = fx_with_three();
    let mut row = fx.store.row(fx.id("pricing")).unwrap().unwrap();
    row.importance = 4;
    row.uses = 3;
    row.last_used = Some(row.valid_from + 30 * 86_400);
    let at = row.valid_from + 90 * 86_400;
    // 60 days since the last use
    let expected = 0.5 * (-1.0_f64).exp() * 4.0 * (1.0 + 4.0_f64.ln());
    assert!((score(&row, 0.5, at) - expected).abs() < 1e-9);
}
