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
                let v = verdict.filter(|v| matches!(*v, "retry" | "same" | "different"));
                args.push(v.ok_or_else(|| bad("verdict"))?.to_owned());
            }
        }
        _ => return Err(bad("action")),
    }
    args.push("--json".to_owned());
    Ok(args)
}
