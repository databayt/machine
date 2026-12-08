use super::{
    config::AUTH_TASKS,
    types::{InstallEvent, OrgStatus},
    validation::{clip, phase_from, valid_auth_code, valid_code, valid_login, valid_step_id},
};

/// `AUTH:<task>:<url>:<code>` (the code may be empty, the trailing colon is the contract's).
fn parse_auth(rest: &str) -> Option<InstallEvent> {
    let (task, tail) = rest.split_once(':')?;
    let task = task.trim();
    if !AUTH_TASKS.contains(&task) {
        return None;
    }
    let tail = tail.trim();
    // The url holds colons itself: the code is whatever follows the last one, unless that is part of the url.
    let (url, code) = match tail.rsplit_once(':') {
        Some((u, c)) if u.starts_with("https://") && !c.contains('/') => (u, c.trim()),
        _ => (tail, ""),
    };
    if !url.starts_with("https://") || url.len() > 2048 || url.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return None;
    }
    let code = match code {
        "" => None,
        c if valid_auth_code(c) => Some(c.to_owned()),
        _ => return None,
    };
    Some(InstallEvent::Auth { task: task.to_owned(), url: url.to_owned(), code })
}
/// One output line as an event, or `None` when it is log (§4 of the contract).
#[must_use]
pub fn parse_line(line: &str) -> Option<InstallEvent> {
    let line = line.trim();
    if line == "DONE" {
        return Some(InstallEvent::Done);
    }
    let (head, rest) = line.split_once(':')?;
    match head {
        "PROGRESS" => {
            let (name, label) = rest.split_once(':')?;
            Some(InstallEvent::Progress { phase: phase_from(name)?.to_owned(), label: clip(label, 200) })
        }
        "BRAIN_READY" => {
            let driver = rest.split_whitespace().next().unwrap_or_default();
            matches!(driver, "opencode" | "codex" | "claude" | "agy").then(|| InstallEvent::BrainReady { driver: driver.to_owned() })
        }
        "AUTH" => parse_auth(rest),
        "STEP_OK" => valid_step_id(rest.trim()).then(|| InstallEvent::StepOk { id: rest.trim().to_owned() }),
        "STEP_FAIL" => {
            let (id, message) = rest.split_once(':').unwrap_or((rest, ""));
            valid_step_id(id.trim()).then(|| InstallEvent::StepFail { id: id.trim().to_owned(), message: clip(message, 400) })
        }
        "GH_CODE" => valid_code(rest.trim()).then(|| InstallEvent::GhCode { code: rest.trim().to_owned() }),
        "GH_DONE" => valid_login(rest.trim()).then(|| InstallEvent::GhDone { login: rest.trim().to_owned() }),
        "ORG" => match rest.trim() {
            "active" => Some(InstallEvent::Org { status: OrgStatus::Active }),
            "pending" => Some(InstallEvent::Org { status: OrgStatus::Pending }),
            "none" => Some(InstallEvent::Org { status: OrgStatus::Absent }),
            _ => None,
        },
        "TOUCH" => Some(InstallEvent::Touch { label: clip(rest, 200) }),
        "FAILED" => Some(InstallEvent::Failed { message: clip(rest, 400) }),
        _ => None,
    }
}
