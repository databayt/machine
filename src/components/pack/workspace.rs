//! Workspace: the folder a profile's runs live in, `~/Kun/<login>/`.
//!
//! ```text
//! ~/Kun/<login>/            CLAUDE.md AGENTS.md KNOWLEDGE.md .claude-settings.json .claude/skills/…
//!      <login>/work/        the only place a read-only profile may write
//! ~/Kun/repos/<name>/       the profile's public repos (the repos feature), read-only for the run
//! ```
//!
//! Everything but `work/` is regenerated on every call, so it is idempotent and never drifts.

use std::{fmt::Write as _, fs, path::{Path, PathBuf}};

use serde_json::json;

use crate::profile::{Access, CodeAccess, MachineProfile, WorkspaceAccess};

use super::{
    knowledge::knowledge_md,
    link,
    meta::meta_in,
    paths::{io_err, kun_dir, valid_name, workspace_root, write_if_changed},
    types::PackError,
};

/// The profile's workspace (`<root>/<login>/`), built on demand.
///
/// # Errors
/// See [`ensure_workspace_in`].
pub fn workspace(profile: &crate::profile::MachineProfile) -> Result<Workspace, PackError> {
    let repos = crate::repos::repos_root().map_err(|e| PackError::Profile(e.to_string()))?;
    ensure_workspace_with(&kun_dir()?, &workspace_root()?, &repos, profile)
}

/// The paths a run needs.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Workspace {
    pub dir: PathBuf,
    pub repos: PathBuf,
    pub work: PathBuf,
    pub settings_file: PathBuf,
}

/// A path as Claude Code's permission rules spell it: `//` + absolute POSIX path; on Windows
/// `C:\Users\x` becomes `//c/Users/x`.
#[must_use]
pub(super) fn rule_path(path: &Path) -> String {
    let raw = path.display().to_string().replace('\\', "/");
    let bytes = raw.as_bytes();
    let posix = if bytes.len() >= 2 && bytes[1] == b':' && bytes[0].is_ascii_alphabetic() {
        format!("/{}{}", raw[..1].to_ascii_lowercase(), &raw[2..])
    } else {
        raw
    };
    format!("/{}", posix.trim_end_matches('/'))
}

/// The `--settings` file: read-only code is a deny list, the workspace's `work/` an allow.
#[must_use]
pub fn settings_json(repos: &Path, work: &Path, access: &Access) -> String {
    let repos_rule = rule_path(repos);
    let work_rule = rule_path(work);
    let mut deny: Vec<String> = Vec::new();
    let mut allow: Vec<String> = Vec::new();
    if access.code == CodeAccess::Read {
        deny.extend([
            format!("Edit({repos_rule}/**)"),
            format!("Write({repos_rule}/**)"),
            "Bash(git push*)".into(),
            "Bash(git commit*)".into(),
            "Bash(rm *)".into(),
            // On Windows Claude runs commands through its PowerShell tool, which no Bash rule covers.
            "PowerShell(git push*)".into(),
            "PowerShell(git commit*)".into(),
            "PowerShell(Remove-Item *)".into(),
        ]);
    }
    if access.workspace == WorkspaceAccess::Write {
        allow.extend([
            format!("Edit({work_rule}/**)"),
            format!("Write({work_rule}/**)"),
        ]);
    } else {
        deny.extend([
            format!("Edit({work_rule}/**)"),
            format!("Write({work_rule}/**)"),
        ]);
    }
    let value = json!({ "permissions": { "allow": allow, "deny": deny } });
    let mut out = serde_json::to_string_pretty(&value).unwrap_or_default();
    out.push('\n');
    out
}

fn claude_md(kun: &Path, repos: &Path, work: &Path, profile: &MachineProfile) -> String {
    let mut out = format!(
        "# {} — Kun workspace\n\n",
        if profile.name.is_empty() {
            &profile.login
        } else {
            &profile.name
        }
    );
    out.push_str(
        "## Knowledge rules — قواعد المعرفة\n\
         - Answer from `KNOWLEDGE.md` and the code it points to. Read the file first; cite its path.\n\
         - Arabic first (RTL), English mirrored.\n\
         - Say \"I did not find it\" instead of guessing. Never invent a feature, a price or a number.\n\
         - اجعل الجواب بالعربية أولاً، واذكر الملف الذي قرأته.\n\n",
    );
    out.push_str("## Folders\n");
    let _ = writeln!(out, "- Repos (read-only): `{}`", repos.display());
    for r in &profile.repos {
        let _ = writeln!(out, "  - `{}`", repos.join(r).display());
    }
    let _ = writeln!(out, "- Write here only: `{}`\n", work.display());
    for dept in profile
        .departments
        .iter()
        .map(|d| d.name.as_str())
        .filter(|d| valid_name(d))
    {
        let prompt = fs::read_to_string(kun.join("departments").join(dept).join("prompt.md"))
            .unwrap_or_default();
        if !prompt.trim().is_empty() {
            let _ = write!(out, "---\n\n{}\n\n", prompt.trim_end());
        }
    }
    let _ = write!(out, "---\n\n{}\n", super::ask_protocol(kun));
    if let Some(company) = super::company_brief(kun) {
        let _ = write!(out, "\n---\n\n{company}\n");
    }
    let _ = write!(out, "\n---\n\n{}\n\n{}\n", super::brain_rule(kun), super::ending_rule(kun));
    out
}

/// Builds (or refreshes) the profile's workspace.
///
/// # Errors
/// On a login or department that is not a plain name, or a filesystem failure.
pub fn ensure_workspace_in(
    kun: &Path,
    root: &Path,
    profile: &MachineProfile,
) -> Result<Workspace, PackError> {
    ensure_workspace_with(kun, root, &root.join("repos"), profile)
}

/// [`ensure_workspace_in`] with the clones' folder given: the repos root is a setting, so it need
/// not sit beside the workspace.
///
/// # Errors
/// On a login or department that is not a plain name, or a filesystem failure.
pub fn ensure_workspace_with(
    kun: &Path,
    root: &Path,
    repos: &Path,
    profile: &MachineProfile,
) -> Result<Workspace, PackError> {
    if !valid_name(&profile.login) {
        return Err(PackError::BadName);
    }
    let dir = root.join(&profile.login);
    // A repos root that contains the workspace (the home folder) would put the workspace under the
    // read-only `repos/**` deny rule, so such a run keeps its own `<root>/repos` instead.
    let repos = if root.starts_with(repos) {
        root.join("repos")
    } else {
        repos.to_path_buf()
    };
    let work = dir.join("work");
    let settings_file = dir.join(".claude-settings.json");
    fs::create_dir_all(&work).map_err(io_err(&work))?;
    fs::create_dir_all(&repos).map_err(io_err(&repos))?;

    let claude = claude_md(kun, &repos, &work, profile);
    write_if_changed(&dir.join("CLAUDE.md"), &claude)?;
    write_if_changed(&dir.join("AGENTS.md"), &claude)?;
    write_if_changed(
        &dir.join("KNOWLEDGE.md"),
        &knowledge_md(kun, &repos, profile),
    )?;
    write_if_changed(
        &settings_file,
        &settings_json(&repos, &work, &profile.access),
    )?;

    let mut wanted: Vec<String> = Vec::new();
    for dept in &profile.departments {
        for name in meta_in(kun, &dept.name)?.skills {
            if !wanted.contains(&name) && !profile.hidden.contains(&format!("skill:{name}")) {
                wanted.push(name);
            }
        }
    }
    link::link_skills(
        &kun.join(".claude/skills"),
        &dir.join(".claude/skills"),
        &wanted,
    )?;
    let agents = kun.join(".agents/skills");
    if agents.is_dir() {
        link::link_skills(&agents, &dir.join(".agents/skills"), &wanted)?;
    }
    Ok(Workspace {
        dir,
        repos,
        work,
        settings_file,
    })
}
