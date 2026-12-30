use std::{fs, io, path::{Path, PathBuf}};

use super::{
    raw::{HomeFile, RawProfile, ReposFile},
    types::{Access, CodeAccess, Department, HomeCard, MachineProfile, ProfileError, RepoTag, Resolved, SkillRef},
    validation::{valid_id, valid_login, valid_secret_name},
};
use crate::{
    driver::DriverKind,
    pack::{self, PackError, PackMeta},
    settings,
};

/// The repos registry from the kun checkout; empty when it has not been generated.
fn repo_tags(kun: &Path) -> Vec<RepoTag> {
    fs::read_to_string(kun.join("public/r/kun/repos.json"))
        .ok()
        .and_then(|s| serde_json::from_str::<ReposFile>(&s).ok())
        .unwrap_or_default()
        .repos
}

/// The home cards from the kun checkout's registry; empty when it has not been generated.
fn home_cards(kun: &Path) -> Vec<HomeCard> {
    fs::read_to_string(kun.join("public/r/kun/home.json"))
        .ok()
        .and_then(|s| serde_json::from_str::<HomeFile>(&s).ok())
        .unwrap_or_default()
        .cards
}

/// A SKILL.md's `name` and `description`; the folder name stands in for a missing `name`.
fn skill_ref(kun: &Path, name: &str) -> Option<SkillRef> {
    let text = fs::read_to_string(kun.join(".claude/skills").join(name).join("SKILL.md")).ok()?;
    let block = text.strip_prefix("---")?;
    let block = &block[..block.find("\n---")?];
    let get = |key: &str| {
        block.lines().find_map(|l| {
            let (k, v) = l.split_once(':')?;
            (k.trim() == key).then(|| v.trim().trim_matches(['"', '\'']).to_owned())
        })
    };
    Some(SkillRef {
        name: name.to_owned(),
        title: get("name").unwrap_or_else(|| name.to_owned()),
        description: get("description").unwrap_or_default(),
    })
}

fn department(kun: &Path, name: &str, hidden: &[String]) -> Result<Department, PackError> {
    Ok(department_of(kun, name, pack::meta_in(kun, name)?, hidden))
}

/// The departments the profile's repos bring: only a repo the profile allows and `clone_of` finds on this computer.
pub(super) fn repo_departments(kun: &Path, p: &MachineProfile, clone_of: impl Fn(&str) -> Option<PathBuf>) -> Vec<Department> {
    pack::guest::repos()
        .filter(|r| repo_allowed(p, r))
        .filter_map(|r| {
            let (dept, root) = (pack::guest::department_of_repo(r)?, clone_of(r)?);
            let meta = pack::meta_from(&root, kun, dept).ok()?;
            Some(Department { home: Some(r.to_owned()), ..department_of(kun, dept, meta, &p.hidden) })
        })
        .collect()
}

fn department_of(kun: &Path, name: &str, meta: PackMeta, hidden: &[String]) -> Department {
    let home = home_cards(kun);
    let cards = meta.cards.iter().filter_map(|id| home.iter().find(|c| &c.id == id).cloned()).collect();
    let all_repos = repo_tags(kun);
    let repos = meta
        .repos
        .iter()
        .map(|r| all_repos.iter().find(|t| &t.name == r).cloned().unwrap_or_else(|| RepoTag { name: r.clone(), blocks: Vec::new() }))
        .collect();
    Department {
        home: None,
        cards,
        repos,
        name: name.to_owned(),
        title: meta.title_en.unwrap_or_else(|| name.to_owned()),
        title_ar: meta.title_ar,
        quick_actions: meta.quick_actions,
        subs: meta.subs,
        skills: meta
            .skills
            .iter()
            .filter(|s| !hidden.contains(&format!("skill:{s}")))
            .filter_map(|s| skill_ref(kun, s))
            .collect(),
    }
}

fn default_os() -> String {
    std::env::consts::OS.to_owned()
}

/// The login, the name and the secret names of the one person in `machines/` whose `github` field is `github` (any case), for a computer signed in under a
/// GitHub login that has no file of its own (kun#568): kun answers such a computer under the person's login. Never the engine Mac's
/// person, never when two files claim the login, and the file must be named after its own `login`.
fn person_of(kun: &Path, github: &str) -> Option<(String, String, Vec<String>)> {
    let mut found: Vec<(String, String, Vec<String>)> = Vec::new();
    for entry in fs::read_dir(kun.join("machines")).ok()?.flatten() {
        let path = entry.path();
        if path.extension().is_none_or(|e| e != "json") || !path.is_file() {
            continue;
        }
        let Ok(text) = fs::read_to_string(&path) else { continue };
        let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) else { continue };
        let Some(login) = v["login"].as_str().filter(|l| valid_login(l) && path.file_stem().is_some_and(|s| s == *l)) else { continue };
        let power = |k: &str| v["access"][k].as_bool().unwrap_or(false);
        if v["github"].as_str().is_some_and(|g| g.eq_ignore_ascii_case(github)) && !power("engine") && !power("host") {
            let names = v["secrets"].as_array().into_iter().flatten().filter_map(|n| n.as_str());
            let secrets = names.filter(|n| valid_secret_name(n)).map(str::to_owned).collect();
            found.push((login.to_owned(), v["name"].as_str().unwrap_or_default().to_owned(), secrets));
        }
    }
    (found.len() == 1).then(|| found.remove(0))
}

/// Loads the profile for `login` from `<kun>/machines/`. No login or no file gives the full-access
/// default over every department that ships a pack; when another profile names `login` as its `github`, the default carries that
/// person's login, name and the names of the keys they may store, and nothing else of theirs, so the computer keeps the access it had.
///
/// # Errors
/// On an invalid login, or a profile file that exists but is damaged or names unsafe values.
pub fn resolve_in(
    kun: &Path,
    login: &str,
    fallback_driver: DriverKind,
) -> Result<Resolved, ProfileError> {
    let default = |person: Option<(String, String, Vec<String>)>| -> Result<Resolved, ProfileError> {
        let departments = pack::departments_in(kun)
            .iter()
            .map(|d| department(kun, d, &[]))
            .collect::<Result<Vec<_>, _>>()?;
        let (person, name, secrets) = person.unwrap_or_else(|| (login.to_owned(), String::new(), Vec::new()));
        Ok(Resolved {
            profile: MachineProfile {
                login: person,
                github: login.to_owned(),
                name,
                os: default_os(),
                driver: fallback_driver,
                department: departments.first().map(|d| d.name.clone()).unwrap_or_default(),
                departments,
                repo_departments: Vec::new(),
                repos: Vec::new(),
                access: Access::FULL,
                hidden: Vec::new(),
            },
            secrets,
            driver_locked: false,
            explicit: false,
        })
    };
    if login.is_empty() {
        return default(None);
    }
    if !valid_login(login) {
        return Err(ProfileError::BadLogin);
    }
    let corrupt = |why: String| ProfileError::Corrupt(login.to_owned(), why);
    let text = match fs::read_to_string(kun.join("machines").join(format!("{login}.json"))) {
        Ok(t) => t,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return default(person_of(kun, login)),
        Err(e) => return Err(corrupt(e.to_string())),
    };
    let raw: RawProfile = serde_json::from_str(&text).map_err(|e| corrupt(e.to_string()))?;
    if raw.login != login {
        return Err(corrupt(format!("login field is `{}`", raw.login)));
    }
    if let Some(bad) = raw
        .departments
        .iter()
        .chain(&raw.repos)
        .chain(raw.department.as_ref())
        .find(|n| !pack::valid_name(n))
    {
        return Err(corrupt(format!("unsafe name `{bad}`")));
    }
    if let Some(bad) = raw.secrets.iter().find(|n| !valid_secret_name(n)) {
        return Err(corrupt(format!("bad secret name `{bad}`")));
    }
    if let Some(bad) = raw.hidden.iter().find(|n| !valid_id(n)) {
        return Err(corrupt(format!("bad hidden id `{bad}`")));
    }
    let departments = raw
        .departments
        .iter()
        .map(|d| department(kun, d, &raw.hidden))
        .collect::<Result<Vec<_>, _>>()?;
    let default_department = raw
        .department
        .filter(|d| raw.departments.contains(d))
        .or_else(|| raw.departments.first().cloned())
        .unwrap_or_default();
    let a = raw.access;
    Ok(Resolved {
        profile: MachineProfile {
            github: raw.github.filter(|g| !g.is_empty()).unwrap_or_else(|| raw.login.clone()),
            login: raw.login,
            name: raw.name,
            os: if raw.os.is_empty() {
                default_os()
            } else {
                raw.os
            },
            driver: raw.driver.unwrap_or(fallback_driver),
            department: default_department,
            departments,
            repo_departments: Vec::new(),
            repos: raw.repos,
            access: Access {
                code: a.code,
                workspace: a.workspace,
                catalog: a.catalog,
                engine: a.engine,
                sales: a.sales == "run",
            },
            hidden: raw.hidden,
        },
        secrets: raw.secrets,
        driver_locked: raw.driver.is_some(),
        explicit: true,
    })
}

/// The department a run works for: the saved one while this machine may use it, else the
/// profile's default (a stored value that is no longer authorized falls back).
#[must_use]
pub fn effective_department(profile: &MachineProfile, saved: &str) -> String {
    if !saved.is_empty() && profile.department_named(saved).is_some() {
        saved.to_owned()
    } else {
        profile.department.clone()
    }
}

/// The profile of the login saved in settings, from the local kun checkout.
///
/// # Errors
/// See [`resolve_in`]; also when settings cannot be read. In an own space databayt's repos and engine are not offered, and
/// no run skips asking (`CodeAccess::Read` never gets the bypass mode): kun's guard is not loaded there.
pub fn current() -> Result<Resolved, ProfileError> {
    let s = settings::load()?;
    let kun = pack::kun_dir()?;
    let mut r = resolve_in(&kun, &s.login, s.driver)?;
    r.profile.repo_departments = repo_departments(&kun, &r.profile, pack::guest::clone_of);
    let guarded = dirs::home_dir().is_some_and(|h| guard_installed(&h, cfg!(windows)));
    r.profile.access.code = code_here(r.profile.access.code, r.explicit, guarded);
    if crate::space::own() {
        r.profile.access = Access { code: CodeAccess::Read, engine: false, ..r.profile.access };
        r.profile.repo_departments.clear();
    }
    Ok(r)
}

/// What a teammate's profile really gives on this computer: write access (and the bypass mode that comes with it) waits
/// until the guard against destructive commands runs here. A computer without a profile is the owner's own. Pure.
pub(super) fn code_here(code: CodeAccess, explicit: bool, guarded: bool) -> CodeAccess {
    if explicit && !guarded { CodeAccess::Read } else { code }
}

/// Whether Claude Code starts kun's guard (`block-destructive-bash.sh`) before a shell command on this computer. On Windows
/// the commands go through the PowerShell tool, so a guard on Bash alone does not count.
pub(super) fn guard_installed(home: &Path, windows: bool) -> bool {
    const GUARD: &str = "block-destructive-bash.sh";
    let claude = home.join(".claude");
    let Ok(text) = fs::read_to_string(claude.join("settings.json")) else { return false };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(text.trim_start_matches('\u{feff}')) else { return false };
    let tools = if windows { &["Bash", "PowerShell"][..] } else { &["Bash"][..] };
    let covers = |group: &serde_json::Value| {
        let matcher = group["matcher"].as_str().unwrap_or("*");
        let all = matches!(matcher, "" | "*") || tools.iter().all(|t| matcher.split('|').any(|m| m.trim() == *t));
        all && group["hooks"].as_array().is_some_and(|hs| hs.iter().any(|h| h["command"].as_str().is_some_and(|c| c.contains(GUARD))))
    };
    v["disableAllHooks"] != true
        && claude.join("hooks").join(GUARD).is_file()
        && v["hooks"]["PreToolUse"].as_array().is_some_and(|groups| groups.iter().any(covers))
}

/// Whether this machine's profile lets a run work in the repo `name`: the name must be a safe one
/// and either the machine has engine access (the founder, or no profile at all) or the profile lists
/// it. Exact and case-sensitive.
#[must_use]
pub fn repo_allowed(p: &MachineProfile, name: &str) -> bool {
    pack::valid_name(name) && (p.access.engine || p.repos.iter().any(|r| r == name))
}
