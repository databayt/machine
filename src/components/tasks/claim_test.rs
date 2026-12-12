use super::{claim::mark_private, model::Task, *};

fn task(id: &str, private: bool) -> Task {
    Task {
        id: id.into(),
        repo: "kun".into(),
        number: 1,
        title: "t".into(),
        url: String::new(),
        department: "sales".into(),
        status: model::TaskStatus::Todo,
        holder: None,
        priority: None,
        sprint: None,
        order: 0,
        auto: false,
        kun: model::KunBlock::default(),
        after_open: Vec::new(),
        body: String::new(),
        updated_at: String::new(),
        created_at: None,
        assignee: None,
        film: None,
        formula: None,
        points: None,
        is_private: private,
    }
}

#[test]
fn the_marker_follows_the_task_started_last() {
    let dir = tempfile::tempdir().unwrap();
    mark_private(dir.path(), &task("databayt/kun#1", true)).unwrap();
    assert!(task_is_private(dir.path(), "databayt/kun#1"));
    // Starting a task that is not private clears the earlier marker; clearing twice is fine.
    mark_private(dir.path(), &task("databayt/kun#2", false)).unwrap();
    assert!(!task_is_private(dir.path(), "databayt/kun#1"));
    mark_private(dir.path(), &task("databayt/kun#2", false)).unwrap();
    assert!(!dir.path().join(PRIVATE_FILE).exists());
}
