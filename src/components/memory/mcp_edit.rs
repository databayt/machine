//! The two text edits of the memory tool, `str_replace` and `insert`: pure string work, no files.

pub(super) fn replace_once(text: &str, old: &str, new: &str) -> Result<String, String> {
    if old.is_empty() {
        return Err("old_str is empty".to_owned());
    }
    match text.matches(old).count() {
        0 => Err("old_str was not found in the file".to_owned()),
        1 => Ok(text.replacen(old, new, 1)),
        n => Err(format!("old_str appears {n} times: make it longer so it is unique")),
    }
}

pub(super) fn insert_at(text: &str, line: usize, add: &str) -> Result<String, String> {
    let mut lines: Vec<&str> = text.lines().collect();
    if line > lines.len() {
        return Err(format!("insert_line must be between 0 and {} (the number of lines)", lines.len()));
    }
    let add: Vec<&str> = add.trim_end_matches('\n').split('\n').collect();
    lines.splice(line..line, add);
    Ok(lines.join("\n") + "\n")
}
