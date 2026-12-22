//! A developer's build only: `KUN_REHEARSE=<file>` names a JSON list of messages the chat sends by itself, one after the
//! other, through the same page and the same commands as a person's. What came of each is added to `rehearsal.jsonl` in
//! Kun's folder. So the chat can be tried in the real app, and read afterwards, without anyone's pointer or keyboard.

use std::io::Write as _;

use serde_json::Value;

const FILE: &str = "KUN_REHEARSE";
const LOG: &str = "rehearsal.jsonl";

/// The list the variable names; None in a release, without the variable, or when the file is not a list.
fn list_in(file: Option<std::ffi::OsString>) -> Option<Value> {
    let bytes = std::fs::read(file.filter(|f| !f.is_empty())?).ok()?;
    serde_json::from_slice::<Value>(&bytes).ok().filter(Value::is_array)
}

/// A rehearsal is running. What the app does by itself for other people (an approved reply, a report's fix) waits for the real app.
#[must_use]
pub fn rehearsing() -> bool {
    cfg!(debug_assertions) && std::env::var_os(FILE).is_some_and(|f| !f.is_empty())
}

/// The messages to send; None when there is nothing to rehearse.
#[tauri::command]
pub(super) async fn rehearsal() -> Option<Value> {
    if cfg!(debug_assertions) { list_in(std::env::var_os(FILE)) } else { None }
}

/// Adds what came of one message to the log. Nothing outside a rehearsal.
#[tauri::command]
pub(super) async fn rehearsed(line: Value) {
    if !cfg!(debug_assertions) || std::env::var_os(FILE).is_none() {
        return;
    }
    let Ok(dir) = crate::pack::machine_dir() else { return };
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(dir.join(LOG)) {
        let _ = writeln!(f, "{line}");
    }
}

#[cfg(test)]
mod tests {
    use super::list_in;

    #[test]
    fn only_a_list_is_rehearsed() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("list.json");
        assert!(list_in(None).is_none());
        assert!(list_in(Some(file.clone().into())).is_none());
        std::fs::write(&file, r#"{"text":"hi"}"#).unwrap();
        assert!(list_in(Some(file.clone().into())).is_none());
        std::fs::write(&file, r#"[{"text":"hi"}]"#).unwrap();
        assert_eq!(list_in(Some(file.into())).unwrap()[0]["text"], "hi");
    }
}
