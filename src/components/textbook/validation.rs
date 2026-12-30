use crate::production::ProductionError;

fn valid_id(id: &str) -> bool {
    id.len() <= 80
        && id.split('-').count() >= 3
        && id.split('-').all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit()))
}

/// The arguments of an action, after the script path: only the known actions, each with exactly what it takes.
///
/// # Errors
/// On an unknown action, a book id that is not one, or a verdict that is not one.
pub fn act_args(action: &str, id: Option<&str>, verdict: Option<&str>) -> Result<Vec<String>, ProductionError> {
    let bad = |what: &str| ProductionError::Bad(format!("{what} is invalid"));
    let mut args = vec![action.to_owned()];
    match action {
        "pause" | "resume" => {}
        "run" | "first" | "later" | "decide" => {
            args.push(id.filter(|i| valid_id(i)).ok_or_else(|| bad("book id"))?.to_owned());
            if action == "decide" {
                let v = verdict.filter(|v| matches!(*v, "retry" | "reviewed" | "same" | "different"));
                args.push(v.ok_or_else(|| bad("verdict"))?.to_owned());
            }
        }
        _ => return Err(bad("action")),
    }
    args.push("--json".to_owned());
    Ok(args)
}

/// The arguments that read a book's found links, or approve one chapter's without the ones in `drop`.
///
/// # Errors
/// On a book id, a chapter or a link id that is not one.
pub fn material_args(id: &str, approve: Option<(&str, &[String])>) -> Result<Vec<String>, ProductionError> {
    let bad = |what: &str| ProductionError::Bad(format!("{what} is invalid"));
    if !valid_id(id) {
        return Err(bad("book id"));
    }
    let mut args = vec![if approve.is_some() { "approve" } else { "materials" }.to_owned(), id.to_owned()];
    if let Some((chapter, drop)) = approve {
        let number = chapter.strip_prefix('c').unwrap_or_default();
        if number.is_empty() || number.len() > 3 || !number.chars().all(|c| c.is_ascii_digit()) {
            return Err(bad("chapter"));
        }
        args.push(chapter.to_owned());
        if drop.len() > 200 || !drop.iter().all(|d| valid_id(d)) {
            return Err(bad("link id"));
        }
        if !drop.is_empty() {
            args.push(drop.join(","));
        }
    }
    args.push("--json".to_owned());
    Ok(args)
}
