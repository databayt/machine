use super::*;

fn kun_with(dept: &str, pack: Option<&str>) -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    if let Some(p) = pack {
        let d = dir.path().join("departments").join(dept);
        std::fs::create_dir_all(&d).unwrap();
        std::fs::write(d.join("pack.json"), p).unwrap();
    }
    dir
}

#[test]
fn only_own_data_is_saved() {
    assert!(may_save(Some(DataClass::Own)));
    assert!(!may_save(Some(DataClass::Private)));
    assert!(!may_save(None), "a class nobody could read is private");
}

#[test]
fn a_private_department_is_not_saved_and_an_own_one_is() {
    let private = kun_with("legal", Some(r#"{"data":"private"}"#));
    assert!(!may_save(class_in(private.path(), "legal")));
    let own = kun_with("sales", Some(r#"{"title":"Sales"}"#));
    assert!(may_save(class_in(own.path(), "sales")));
    let bare = kun_with("support", None);
    assert!(
        may_save(class_in(bare.path(), "support")),
        "a pack that names no class is own data, as for every other guard"
    );
}

#[test]
fn a_name_that_cannot_be_a_department_is_not_saved() {
    let kun = kun_with("sales", Some("{}"));
    assert!(!may_save(class_in(kun.path(), "../sales")));
    assert!(!may_save(class_in(kun.path(), "")));
}
