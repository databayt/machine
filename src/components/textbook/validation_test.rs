use super::act_args;

#[test]
fn an_action_takes_exactly_what_it_needs() {
    assert_eq!(act_args("pause", None, None).unwrap(), ["pause", "--json"]);
    assert_eq!(act_args("run", Some("sd-g12-arabic-grammar"), None).unwrap(), ["run", "sd-g12-arabic-grammar", "--json"]);
    assert_eq!(act_args("decide", Some("sd-g12-biology"), Some("same")).unwrap(), ["decide", "sd-g12-biology", "same", "--json"]);
}

#[test]
fn nothing_else_reaches_the_script() {
    assert!(act_args("list", None, None).is_err());
    assert!(act_args("run", None, None).is_err());
    assert!(act_args("decide", Some("sd-g12-biology"), Some("maybe")).is_err());
    for id in ["", "--force", "sd-g12-", "../sd-g12-x", "sd-g12-x y", "SD-g12-x", "biology"] {
        assert!(act_args("run", Some(id), None).is_err(), "{id}");
    }
}
