//! Tests for seats.rs: the per-repo project files a config task is handed.

use super::*;

fn known() -> Vec<String> {
    vec!["chatgpt".to_owned()]
}

fn seat(home: &Path, index: &str, files: &[(&str, &str)]) {
    let dir = home.join("seats/chatgpt");
    std::fs::create_dir_all(dir.join("projects")).unwrap();
    std::fs::write(dir.join("instructions.txt"), "Be brief.\n").unwrap();
    std::fs::write(dir.join("marker"), "m-1\n").unwrap();
    std::fs::write(dir.join("projects/index.json"), index).unwrap();
    for (name, text) in files {
        std::fs::write(dir.join("projects").join(name), text).unwrap();
    }
}

const ONE: &str = r#"[{"name":"databayt · alpha","file":"alpha.md","marker":"kun:1"}]"#;

#[test]
fn the_listed_projects_are_read_with_their_names() {
    let home = tempfile::tempdir().unwrap();
    seat(
        home.path(),
        r#"[{"name":"databayt · alpha","file":"alpha.md","marker":"kun:1"},{"name":"databayt · b","file":"b.md","marker":"kun:2"}]"#,
        &[
            ("alpha.md", "alpha rules\n"),
            ("b.md", "b rules"),
            ("stray.md", "never read"),
        ],
    );
    let input = read_config_input(home.path(), "chatgpt", &known()).unwrap();
    assert_eq!(
        input.projects,
        vec![
            ProjectInput {
                name: "databayt · alpha".into(),
                text: "alpha rules\n".into()
            },
            ProjectInput {
                name: "databayt · b".into(),
                text: "b rules".into()
            },
        ]
    );
    assert_eq!(
        (input.text.as_str(), input.marker.as_str()),
        ("Be brief.\n", "m-1")
    );
}

#[test]
fn a_seat_without_a_projects_folder_has_none() {
    let home = tempfile::tempdir().unwrap();
    seat(home.path(), "[]", &[]);
    std::fs::remove_dir_all(home.path().join("seats/chatgpt/projects")).unwrap();
    assert_eq!(
        read_config_input(home.path(), "chatgpt", &known())
            .unwrap()
            .projects,
        Vec::<ProjectInput>::new()
    );
}

#[test]
fn a_bad_project_is_refused_not_skipped() {
    let home = tempfile::tempdir().unwrap();
    seat(home.path(), ONE, &[]);
    assert!(
        read_config_input(home.path(), "chatgpt", &known()).is_err(),
        "listed but missing"
    );
    seat(home.path(), ONE, &[("alpha.md", "  \n")]);
    assert!(
        read_config_input(home.path(), "chatgpt", &known())
            .unwrap_err()
            .contains("empty")
    );
    seat(home.path(), ONE, &[("alpha.md", &"x".repeat(8 * 1024 + 1))]);
    assert!(
        read_config_input(home.path(), "chatgpt", &known())
            .unwrap_err()
            .contains("larger")
    );
    seat(home.path(), ONE, &[("alpha.md", &"x".repeat(8 * 1024))]);
    assert!(read_config_input(home.path(), "chatgpt", &known()).is_ok());
    for file in [
        "../instructions.txt",
        "a/b.md",
        "/etc/passwd",
        ".md",
        "A.md",
        "alpha.txt",
        "",
    ] {
        seat(
            home.path(),
            &format!(r#"[{{"name":"n","file":"{file}"}}]"#),
            &[],
        );
        assert!(
            read_config_input(home.path(), "chatgpt", &known()).is_err(),
            "{file:?}"
        );
    }
    seat(home.path(), "not json", &[]);
    assert!(read_config_input(home.path(), "chatgpt", &known()).is_err());
}

#[cfg(unix)]
#[test]
fn a_link_in_place_of_a_project_or_the_folder_is_refused() {
    let home = tempfile::tempdir().unwrap();
    seat(home.path(), ONE, &[]);
    let secret = home.path().join("secret.txt");
    std::fs::write(&secret, "do not read").unwrap();
    let file = home.path().join("seats/chatgpt/projects/alpha.md");
    std::os::unix::fs::symlink(&secret, &file).unwrap();
    assert!(read_config_input(home.path(), "chatgpt", &known()).is_err());
    let moved = home.path().join("elsewhere");
    std::fs::rename(home.path().join("seats/chatgpt/projects"), &moved).unwrap();
    std::os::unix::fs::symlink(&moved, home.path().join("seats/chatgpt/projects")).unwrap();
    assert!(read_config_input(home.path(), "chatgpt", &known()).is_err());
}

#[test]
fn a_terminal_agents_sign_in_page_shares_the_seat_of_the_same_account() {
    let known = vec!["chatgpt".to_owned(), "claude".to_owned()];
    assert_eq!(task_store_key("claude-login", &known), "claude");
    assert_eq!(task_store_key("codex-device", &known), "chatgpt");
    assert_eq!(task_store_key("hermes-login", &known), "task-hermes-login");
    assert_eq!(task_store_key("claude-login", &[]), "task-claude-login", "kun is not cloned yet");
}
