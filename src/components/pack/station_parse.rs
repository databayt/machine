use serde_json::Value;

use super::{
    config::MAX_OPTIONS,
    paths::valid_name,
    station_args::{valid_formula_id, valid_slot_key},
    station_types::{Board, BoardOption, BoardSprint, Filled, Match, Question, Questions, SprintTask, Words, private_by_default},
    types::PackError,
};

/// A whole number from the script: an integer, or a float with no fraction. Anything else is none.
#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
fn whole_u32(v: &Value) -> Option<u32> {
    match v.as_u64() {
        Some(n) => u32::try_from(n).ok(),
        None => v
            .as_f64()
            .filter(|f| f.is_finite() && f.fract() == 0.0 && (0.0..=f64::from(u32::MAX)).contains(f))
            .map(|f| f as u32),
    }
}

/// The JSON object in a script's stdout; it may follow log noise, so a later `{` is tried too.
pub(super) fn json_of(stdout: &str) -> Option<Value> {
    serde_json::from_str::<Value>(stdout.trim()).ok().or_else(|| {
        let start = stdout.find("{\n").or_else(|| stdout.find('{'))?;
        serde_json::from_str::<Value>(stdout[start..].trim()).ok()
    })
}

/// The board in the script's stdout. Options are read one by one (a bad one is skipped), the first
/// [`MAX_OPTIONS`] with an id are kept. Anything that is not a board is an empty one with its reason.
#[must_use]
pub fn parse_board(stdout: &str, dept: &str, repo: Option<&str>) -> Board {
    let empty = |error: Option<String>| Board {
        department: dept.to_owned(),
        repo: repo.filter(|r| !r.is_empty()).map(str::to_owned),
        options: Vec::new(),
        error,
        sprint: None,
        weights: None,
        candidates: None,
    };
    let Some(v) = json_of(stdout) else {
        return empty(Some("the station printed something that is not a board".to_owned()));
    };
    let options: Vec<BoardOption> = v
        .get("options")
        .and_then(Value::as_array)
        .map_or_else(Vec::new, |a| {
            a.iter()
                .filter_map(|o| serde_json::from_value::<BoardOption>(o.clone()).ok())
                .filter(|o| valid_formula_id(&o.id))
                .filter_map(|mut o| {
                    // A quick action is its prompt: one without a prompt cannot be tapped. A formula carries none.
                    o.prompt = o.prompt.map(|p| p.trim().to_owned()).filter(|p| !p.is_empty());
                    if o.kind == "quick" {
                        o.prompt.is_some().then_some(o)
                    } else {
                        "formula".clone_into(&mut o.kind);
                        o.prompt = None;
                        Some(o)
                    }
                })
                .take(MAX_OPTIONS)
                .collect()
        });
    let error = v.get("error").and_then(Value::as_str).map(str::to_owned);
    Board { options, error, sprint: parse_sprint(v.get("sprint")), ..empty(None) }
}

/// [`parse_board`] for a `--all` answer: the board plus the script's `weights` (an object) and
/// `candidates` (an array). An answer without a candidates array carries neither.
#[must_use]
pub fn parse_board_all(stdout: &str, dept: &str, repo: Option<&str>) -> Board {
    let board = parse_board(stdout, dept, repo);
    let Some(v) = json_of(stdout) else { return board };
    let candidates = v.get("candidates").filter(|c| c.is_array()).cloned();
    if candidates.is_none() {
        return board;
    }
    let weights = v.get("weights").filter(|w| w.is_object()).cloned();
    Board { weights, candidates, ..board }
}

/// One task of the sprint; one without an id or a title is skipped.
fn parse_sprint_task(v: &Value) -> Option<SprintTask> {
    let o = v.as_object()?;
    let text = |k: &str| o.get(k).and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty());
    let own = |k: &str| text(k).map(str::to_owned);
    Some(SprintTask {
        id: own("id")?,
        title: own("title")?,
        formula: own("formula").filter(|f| valid_formula_id(f)),
        issue: own("issue"),
        owner: own("owner"),
        points: o.get("points").and_then(whole_u32),
        due: own("due"),
        state: own("state"),
        private: o.get("private").and_then(Value::as_bool).unwrap_or_else(private_by_default),
    })
}

/// The board's sprint, read leniently: anything that is not a sprint (no number, no title) is none.
fn parse_sprint(v: Option<&Value>) -> Option<BoardSprint> {
    let o = v?.as_object()?;
    let text = |k: &str| o.get(k).and_then(Value::as_str).map(str::trim).unwrap_or_default().to_owned();
    let title = text("title");
    if title.is_empty() {
        return None;
    }
    Some(BoardSprint {
        number: o.get("number").and_then(whole_u32)?,
        title,
        start: text("start"),
        end: text("end"),
        goal: o.get("goal").and_then(|g| serde_json::from_value::<Words>(g.clone()).ok()).unwrap_or_default(),
        tasks: o
            .get("tasks")
            .and_then(Value::as_array)
            .map_or_else(Vec::new, |a| a.iter().filter_map(parse_sprint_task).collect()),
    })
}

/// A filled formula from the script's stdout.
///
/// # Errors
/// When the output is not a fill, or the script reported an error.
pub fn parse_fill(stdout: &str) -> Result<Filled, PackError> {
    let v = json_of(stdout).ok_or_else(|| PackError::Station("the station printed something that is not a prompt".to_owned()))?;
    if let Some(e) = v.get("error").and_then(Value::as_str) {
        return Err(PackError::Station(e.to_owned()));
    }
    let mut f: Filled = serde_json::from_value(v)
        .map_err(|e| PackError::Station(format!("the station's prompt was not understood: {e}")))?;
    if f.id.is_empty() {
        return Err(PackError::Station("the station returned no formula".to_owned()));
    }
    // A formula may ask for a model; only the three Claude families pass, so Fable can never ride in.
    f.model = f.model.filter(|m| matches!(m.as_str(), "opus" | "sonnet" | "haiku"));
    f.effort = f.effort.filter(|e| matches!(e.as_str(), "low" | "medium" | "high" | "xhigh" | "max"));
    Ok(f)
}

/// The questions in the script's stdout. Questions without a slot, or with a bad slot name, are dropped.
///
/// # Errors
/// When the output is not a list of questions, or the script reported an error.
pub fn parse_questions(stdout: &str) -> Result<Questions, PackError> {
    let v = json_of(stdout).ok_or_else(|| PackError::Station("the station printed something that is not a list of questions".to_owned()))?;
    if let Some(e) = v.get("error").and_then(Value::as_str) {
        return Err(PackError::Station(e.to_owned()));
    }
    let id = v.get("id").and_then(Value::as_str).unwrap_or_default().to_owned();
    let questions = v
        .get("questions")
        .and_then(Value::as_array)
        .map_or_else(Vec::new, |a| {
            a.iter()
                .filter_map(|q| serde_json::from_value::<Question>(q.clone()).ok())
                .filter(|q| valid_slot_key(&q.slot))
                .collect()
        });
    let intro = v
        .get("intro")
        .and_then(|i| serde_json::from_value::<Words>(i.clone()).ok())
        .filter(|w| !w.en.is_empty() || !w.ar.is_empty());
    Ok(Questions { id, questions, intro })
}

/// The switch's answer; anything else is "no match".
#[must_use]
pub fn parse_match(stdout: &str) -> Match {
    let Some(v) = json_of(stdout) else {
        return Match::default();
    };
    let mut m: Match = serde_json::from_value(v).unwrap_or_default();
    m.id = m.id.filter(|i| valid_formula_id(i));
    m.dept = m.dept.filter(|d| valid_name(d));
    if !m.confidence.is_finite() {
        m.confidence = 0.0;
    }
    m
}
