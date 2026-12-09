//! The session and the department a run belongs to.

use crate::{
    driver::DriverKind,
    profile,
    sessions,
};

/// The session to resume on `kind`: an agent only knows its own sessions, so one another agent started is
/// dropped and the run starts fresh. A session the app has no record of is one of Claude Code's own (the
/// `cli_sessions` list).
pub(super) async fn resumable(session: Option<String>, kind: DriverKind) -> Option<String> {
    let id = session?;
    let owner = tokio::task::spawn_blocking({
        let id = id.clone();
        move || sessions::driver_of(&id)
    })
    .await
    .ok()
    .flatten();
    same_agent(owner, kind).then_some(id)
}

/// Whether `kind` can resume a session started by `owner` (`None`: not recorded, so Claude Code's own).
pub(super) fn same_agent(owner: Option<DriverKind>, kind: DriverKind) -> bool {
    owner.unwrap_or(DriverKind::Claude) == kind
}

/// The department a run belongs to: the gate's pick when the profile authorizes it, else the one chosen in
/// Settings (itself resolved against the profile).
pub(crate) fn department_for(profile: &profile::MachineProfile, saved: &str, pick: Option<&str>) -> String {
    match pick {
        Some(d) if profile.departments.iter().any(|x| x.name == d) => d.to_owned(),
        _ => profile::effective_department(profile, saved),
    }
}
