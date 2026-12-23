use crate::production::ProductionError;

fn valid_code(code: &str) -> bool {
    code.strip_prefix('K')
        .is_some_and(|n| !n.is_empty() && n.len() <= 7 && n.chars().all(|c| c.is_ascii_digit()))
}

/// A job key as `jobs.mjs` prints them. kun checks it again against the live list of Mkan jobs.
fn valid_job(key: &str) -> bool {
    key.len() <= 160
        && !key.starts_with('-')
        && key.contains("mkan")
        && key.chars().all(|c| c.is_ascii_graphic() || c == ' ')
}

/// The arguments of an action, after the script path: only the known verbs, each with exactly what it takes.
///
/// # Errors
/// On an unknown verb, a home code or a job key that is not one, or a target where none belongs.
pub fn act_args(verb: &str, target: Option<&str>) -> Result<Vec<String>, ProductionError> {
    let bad = |what: &str| ProductionError::Bad(format!("{what} is invalid"));
    let mut args = vec!["act".to_owned(), verb.to_owned()];
    match verb {
        "batch" | "post" => {
            if target.is_some() {
                return Err(bad("target"));
            }
        }
        "make" | "undo" => args.push(
            target
                .filter(|t| valid_code(t))
                .ok_or_else(|| bad("home code"))?
                .to_owned(),
        ),
        "run" | "pause" | "resume" => args.push(
            target
                .filter(|t| valid_job(t))
                .ok_or_else(|| bad("job"))?
                .to_owned(),
        ),
        _ => return Err(bad("action")),
    }
    args.push("--json".to_owned());
    Ok(args)
}
