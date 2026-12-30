use super::{act_args, material_args};

#[test]
fn an_action_takes_exactly_what_it_needs() {
    assert_eq!(act_args("pause", None, None).unwrap(), ["pause", "--json"]);
    assert_eq!(act_args("run", Some("sd-g12-arabic-grammar"), None).unwrap(), ["run", "sd-g12-arabic-grammar", "--json"]);
    assert_eq!(act_args("decide", Some("sd-g12-biology"), Some("same")).unwrap(), ["decide", "sd-g12-biology", "same", "--json"]);
    assert_eq!(act_args("decide", Some("sd-g12-art"), Some("reviewed")).unwrap()[2], "reviewed");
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

#[test]
fn an_approval_names_one_chapter_and_real_links() {
    let drop = ["sd-g12-biology-c3-l4-m1".to_owned(), "sd-g12-biology-c3-l4-m2".to_owned()];
    assert_eq!(material_args("sd-g12-biology", None).unwrap(), ["materials", "sd-g12-biology", "--json"]);
    assert_eq!(material_args("sd-g12-biology", Some(("c3", &[]))).unwrap(), ["approve", "sd-g12-biology", "c3", "--json"]);
    assert_eq!(material_args("sd-g12-biology", Some(("c3", &drop))).unwrap()[3], drop.join(","));
    for chapter in ["", "c", "3", "c3/..", "--c3", "c1234"] {
        assert!(material_args("sd-g12-biology", Some((chapter, &[]))).is_err(), "{chapter}");
    }
    assert!(material_args("sd-g12-biology", Some(("c3", &["--apply".to_owned()]))).is_err());
    assert!(material_args("--force", None).is_err());
}
