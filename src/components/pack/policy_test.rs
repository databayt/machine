use std::fs;

use super::{data_open, held};
use crate::pack::{DataClass, formula_data, formula_records, meta_in};

fn kun(policy: Option<&str>) -> tempfile::TempDir {
    let t = tempfile::tempdir().unwrap();
    let d = t.path().join("departments");
    fs::create_dir_all(d.join("_shared")).unwrap();
    fs::create_dir_all(d.join("sales/formulas")).unwrap();
    fs::write(d.join("sales/pack.json"), r#"{ "department": "sales", "title": "Sales", "data": "private" }"#).unwrap();
    fs::write(d.join("sales/formulas/sales.call.md"), "---\n{ \"id\": \"sales.call\", \"data\": \"private\" }\n---\n\nCall.").unwrap();
    if let Some(p) = policy {
        fs::write(d.join("_shared/data-policy.json"), p).unwrap();
    }
    t
}

#[test]
fn only_a_clear_open_opens() {
    assert!(data_open(kun(Some(r#"{ "private": "open" }"#)).path()));
    for closed in [None, Some(""), Some("{}"), Some("not json"), Some(r#"{ "private": "closed" }"#), Some(r#"{ "private": true }"#), Some(r#"["open"]"#)] {
        assert!(!data_open(kun(closed).path()), "{closed:?}");
    }
}

#[test]
fn a_private_department_reads_as_own_only_while_the_switch_is_open() {
    let (open, closed) = (kun(Some(r#"{ "private": "open" }"#)), kun(None));
    assert_eq!(meta_in(open.path(), "sales").unwrap().data, DataClass::Own);
    assert_eq!(meta_in(closed.path(), "sales").unwrap().data, DataClass::Private);
    assert_eq!(formula_data(closed.path(), "sales", "sales.call"), Some(DataClass::Private));
    assert_eq!(formula_data(open.path(), "sales", "sales.call"), Some(DataClass::Own));
    // Where a record may be written does not follow the switch.
    assert_eq!(meta_in(open.path(), "sales").unwrap().records, DataClass::Private);
    assert_eq!(formula_records(open.path(), "sales", "sales.call"), Some(DataClass::Private));
    assert_eq!(held(closed.path(), DataClass::Own), DataClass::Own);
}
