use super::validation::act_args;

#[test]
fn each_verb_takes_exactly_its_target() {
    assert_eq!(
        act_args("make", Some("K7510")).unwrap(),
        ["act", "make", "K7510", "--json"]
    );
    assert_eq!(
        act_args("undo", Some("K1")).unwrap(),
        ["act", "undo", "K1", "--json"]
    );
    assert_eq!(act_args("batch", None).unwrap(), ["act", "batch", "--json"]);
    assert_eq!(act_args("post", None).unwrap(), ["act", "post", "--json"]);
    for key in [
        "mkan-home-sweep",
        "hermes:mkan-tiktok-post",
        "cf:mkan/api/cron/wa-outbox",
    ] {
        assert_eq!(
            act_args("run", Some(key)).unwrap(),
            ["act", "run", key, "--json"]
        );
    }
}

#[test]
fn anything_else_is_refused() {
    let no = [
        ("make", None),
        ("make", Some("K")),
        ("make", Some("K12345678")),
        ("make", Some("K7510 --apply")),
        ("undo", Some("--apply")),
        ("batch", Some("K1")),
        ("post", Some("x")),
        ("run", Some("social-drafts")),
        ("pause", Some("--mkan")),
        ("log", None),
        ("rm", None),
    ];
    for (verb, target) in no {
        assert!(act_args(verb, target).is_err(), "{verb} {target:?}");
    }
}
