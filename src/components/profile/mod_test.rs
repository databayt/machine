#![allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right; the lint's `assert_eq!(x, [] as [T; 0])` needs Debug + PartialEq on every element type

use std::{cell::RefCell, collections::HashMap, fs};

use super::*;
#[cfg(target_os = "macos")]
use super::mac_keychain;
use crate::driver::DriverKind;

fn kun() -> tempfile::TempDir {
    let kun = tempfile::tempdir().unwrap();
    for dept in ["sales", "video"] {
        let d = kun.path().join("departments").join(dept);
        fs::create_dir_all(&d).unwrap();
        fs::write(d.join("prompt.md"), "prompt").unwrap();
    }
    fs::write(
        kun.path().join("departments/sales/pack.json"),
        r#"{"name":"sales","title":"Sales","title_ar":"المبيعات","items":["skill:proposal","skill:ghost","agent:lead"],
            "quickActions":[{"label_ar":"عرض","label_en":"Quote","prompt":"Quote a school"}]}"#,
    )
    .unwrap();
    let skill = kun.path().join(".claude/skills/proposal");
    fs::create_dir_all(&skill).unwrap();
    fs::write(
        skill.join("SKILL.md"),
        "---\nname: proposal\ndescription: \"Generate a client proposal\"\n---\n# body\n",
    )
    .unwrap();
    let machines = kun.path().join("machines");
    fs::create_dir_all(&machines).unwrap();
    fs::write(
        machines.join("moed.json"),
        r#"{"login":"moed","name":"معد","os":"windows","driver":"claude","departments":["sales"],"repos":["kun","hogwarts"],
            "access":{"code":"read","workspace":"write","catalog":"profile","engine":false},
            "secrets":["TWENTY_API_KEY","GEMINI_API_KEY"]}"#,
    )
    .unwrap();
    kun
}

#[test]
fn loads_moeds_profile() {
    let kun = kun();
    let r = resolve_in(kun.path(), "moed", DriverKind::Codex).unwrap();
    assert!(r.explicit && r.driver_locked);
    let p = r.profile;
    assert_eq!(
        (p.login.as_str(), p.name.as_str(), p.os.as_str(), p.driver),
        ("moed", "معد", "windows", DriverKind::Claude)
    );
    assert_eq!(p.repos, ["kun", "hogwarts"]);
    assert_eq!(
        p.access,
        Access {
            code: CodeAccess::Read,
            workspace: WorkspaceAccess::Write,
            catalog: CatalogAccess::Profile,
            engine: false,
            sales: false
        }
    );
    assert_eq!(r.secrets, ["TWENTY_API_KEY", "GEMINI_API_KEY"]);
    let sales = &p.departments[0];
    assert_eq!(
        (sales.title.as_str(), sales.title_ar.as_deref()),
        ("Sales", Some("المبيعات"))
    );
    assert_eq!(sales.quick_actions.len(), 1);
    assert_eq!(
        sales.skills,
        vec![SkillRef {
            name: "proposal".into(),
            title: "proposal".into(),
            description: "Generate a client proposal".into()
        }],
        "skills without a SKILL.md and agents are not listed"
    );
}

#[test]
fn no_login_or_no_file_is_full_access() {
    let kun = kun();
    for login in ["", "abdout"] {
        let r = resolve_in(kun.path(), login, DriverKind::Opencode).unwrap();
        assert!(!r.explicit && !r.driver_locked);
        assert_eq!(r.profile.access, Access::FULL);
        assert_eq!(r.profile.driver, DriverKind::Opencode);
        let names: Vec<&str> = r
            .profile
            .departments
            .iter()
            .map(|d| d.name.as_str())
            .collect();
        assert_eq!(names, ["sales", "video"]);
    }
}

#[test]
fn bad_logins_and_damaged_files_are_errors_not_full_access() {
    let kun = kun();
    for login in ["Moed", "../x", "a b"] {
        assert!(
            matches!(
                resolve_in(kun.path(), login, DriverKind::Claude),
                Err(ProfileError::BadLogin)
            ),
            "{login}"
        );
    }
    let machines = kun.path().join("machines");
    fs::write(machines.join("bad.json"), "{nope").unwrap();
    fs::write(machines.join("liar.json"), r#"{"login":"moed"}"#).unwrap();
    fs::write(
        machines.join("evil.json"),
        r#"{"login":"evil","repos":["../x"]}"#,
    )
    .unwrap();
    fs::write(
        machines.join("keys.json"),
        r#"{"login":"keys","secrets":["lower"]}"#,
    )
    .unwrap();
    for login in ["bad", "liar", "evil", "keys"] {
        assert!(
            matches!(
                resolve_in(kun.path(), login, DriverKind::Claude),
                Err(ProfileError::Corrupt(..))
            ),
            "{login}"
        );
    }
}

#[test]
fn a_profile_without_access_gets_the_least() {
    let kun = kun();
    fs::write(
        kun.path().join("machines/lite.json"),
        r#"{"login":"lite","departments":["video"]}"#,
    )
    .unwrap();
    let r = resolve_in(kun.path(), "lite", DriverKind::Claude).unwrap();
    assert_eq!(r.profile.access, Access::LEAST);
    assert!(!r.driver_locked);
}

#[test]
fn only_the_word_run_gives_the_sales_right_and_an_unknown_value_keeps_the_profile() {
    let kun = kun();
    for (value, right) in [(r#""run""#, true), (r#""read""#, false), (r#""RUN""#, false), ("true", false), ("3", false), ("null", false), (r#"{"run":1}"#, false)] {
        fs::write(kun.path().join("machines/lite.json"), format!(r#"{{"login":"lite","departments":["video"],"access":{{"sales":{value}}}}}"#)).unwrap();
        let r = resolve_in(kun.path(), "lite", DriverKind::Claude).unwrap();
        assert_eq!((r.profile.access.sales, r.profile.access.engine), (right, false), "{value}");
    }
    assert!(!resolve_in(kun.path(), "", DriverKind::Claude).unwrap().profile.access.sales, "a computer with no profile has no right");
}

#[test]
fn the_ts_shape_is_the_contract() {
    let kun = kun();
    let json = serde_json::to_value(
        resolve_in(kun.path(), "moed", DriverKind::Claude)
            .unwrap()
            .profile,
    )
    .unwrap();
    let mut keys: Vec<&str> = json
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort_unstable();
    assert_eq!(
        keys,
        [
            "access",
            "department",
            "departments",
            "driver",
            "github",
            "hidden",
            "login",
            "name",
            "os",
            "repo_departments", "repos"
        ]
    );
    assert_eq!(json["access"]["code"], "read");
    assert_eq!(json["departments"][0]["skills"][0]["name"], "proposal");
}

#[derive(Default)]
struct Memory(RefCell<HashMap<String, String>>);

impl SecretStore for Memory {
    fn set(&self, account: &str, value: &str) -> Result<(), String> {
        self.0.borrow_mut().insert(account.into(), value.into());
        Ok(())
    }
    fn get(&self, account: &str) -> Result<Option<String>, String> {
        Ok(self.0.borrow().get(account).cloned())
    }
}

#[test]
fn secrets_only_for_listed_names_and_trimmed() {
    let kun = kun();
    let r = resolve_in(kun.path(), "moed", DriverKind::Claude).unwrap();
    let store = Memory::default();
    assert!(!secret_present(&store, &r, "GEMINI_API_KEY").unwrap());
    store_secret(&store, &r, "GEMINI_API_KEY", "  key-1\n").unwrap();
    assert!(secret_present(&store, &r, "GEMINI_API_KEY").unwrap());
    assert_eq!(
        store.get("moed/GEMINI_API_KEY").unwrap().as_deref(),
        Some("key-1")
    );
    assert!(matches!(
        store_secret(&store, &r, "AWS_SECRET", "x"),
        Err(ProfileError::NotAllowed(_))
    ));
    assert!(matches!(
        secret_present(&store, &r, "AWS_SECRET"),
        Err(ProfileError::NotAllowed(_))
    ));
    for bad in ["", "  ", "a\u{0}b", &"x".repeat(9000)] {
        assert!(matches!(
            store_secret(&store, &r, "TWENTY_API_KEY", bad),
            Err(ProfileError::BadValue)
        ));
    }
    assert!(store.0.borrow().get("moed/TWENTY_API_KEY").is_none());
}

#[test]
fn a_run_gets_only_the_secrets_that_are_stored() {
    let kun = kun();
    let r = resolve_in(kun.path(), "moed", DriverKind::Claude).unwrap();
    let store = Memory::default();
    assert!(secret_env(&store, &r).unwrap().is_empty());
    store_secret(&store, &r, "GEMINI_API_KEY", "g").unwrap();
    assert_eq!(
        secret_env(&store, &r).unwrap(),
        vec![("GEMINI_API_KEY".to_owned(), "g".to_owned())]
    );
}

#[test]
fn hidden_skills_leave_the_menu_and_bad_ids_are_refused() {
    let kun = kun();
    fs::write(
        kun.path().join("machines/gated.json"),
        r#"{"login":"gated","departments":["sales"],"hidden":["skill:proposal"]}"#,
    )
    .unwrap();
    let r = resolve_in(kun.path(), "gated", DriverKind::Claude).unwrap();
    assert!(
        r.profile.departments[0]
            .skills
            .iter()
            .all(|s| s.name != "proposal")
    );
    assert_eq!(r.profile.hidden, vec!["skill:proposal".to_string()]);

    fs::write(
        kun.path().join("machines/bad.json"),
        r#"{"login":"bad","hidden":["../etc"]}"#,
    )
    .unwrap();
    assert!(matches!(
        resolve_in(kun.path(), "bad", DriverKind::Claude),
        Err(ProfileError::Corrupt(..))
    ));
}

#[test]
fn department_cards_come_from_the_home_registry_in_pack_order() {
    let kun = kun();
    fs::write(
        kun.path().join("departments/sales/pack.json"),
        r#"{"name":"sales","title":"Sales","items":[],"cards":["social-hub","ghost","captain"]}"#,
    )
    .unwrap();
    let reg = kun.path().join("public/r/kun");
    fs::create_dir_all(&reg).unwrap();
    fs::write(
        reg.join("home.json"),
        r#"{"cards":[
            {"id":"captain","title":"Captain","description":"CEO brain.","image":"ceo.png","href":"/engine/captain"},
            {"id":"social-hub","title":"Social","description":"Manage social posts.","image":"like.png","href":"/social"}]}"#,
    )
    .unwrap();
    let r = resolve_in(kun.path(), "moed", DriverKind::Claude).unwrap();
    let cards: Vec<&str> = r.profile.departments[0].cards.iter().map(|c| c.id.as_str()).collect();
    assert_eq!(cards, ["social-hub", "captain"], "unknown ids drop, order is the pack's");
    assert_eq!(r.profile.departments[0].cards[0].image.as_deref(), Some("like.png"));
}

#[test]
fn the_registry_department_is_the_default_and_falls_back_to_the_first() {
    let kun = kun();
    let machines = kun.path().join("machines");
    // Missing: the first authorized department.
    let r = resolve_in(kun.path(), "moed", DriverKind::Claude).unwrap();
    assert_eq!(r.profile.department, "sales");
    // Present and authorized: it wins over the order.
    fs::write(
        machines.join("both.json"),
        r#"{"login":"both","departments":["sales","video"],"department":"video"}"#,
    )
    .unwrap();
    let r = resolve_in(kun.path(), "both", DriverKind::Claude).unwrap();
    assert_eq!(r.profile.department, "video");
    // Not in the authorized list: the first.
    fs::write(
        machines.join("stray.json"),
        r#"{"login":"stray","departments":["sales","video"],"department":"hr"}"#,
    )
    .unwrap();
    let r = resolve_in(kun.path(), "stray", DriverKind::Claude).unwrap();
    assert_eq!(r.profile.department, "sales");
    // Full access: the first department of the pack.
    let r = resolve_in(kun.path(), "", DriverKind::Claude).unwrap();
    assert_eq!(r.profile.department, "sales");
    // An unsafe name is a damaged file.
    fs::write(
        machines.join("evil2.json"),
        r#"{"login":"evil2","departments":["sales"],"department":"../x"}"#,
    )
    .unwrap();
    assert!(matches!(
        resolve_in(kun.path(), "evil2", DriverKind::Claude),
        Err(ProfileError::Corrupt(..))
    ));
}

#[test]
fn a_saved_department_counts_only_while_it_is_authorized() {
    let kun = kun();
    let p = resolve_in(kun.path(), "moed", DriverKind::Claude)
        .unwrap()
        .profile;
    assert_eq!(effective_department(&p, "sales"), "sales");
    assert_eq!(effective_department(&p, "video"), "sales");
    assert_eq!(effective_department(&p, ""), "sales");
}

#[cfg(target_os = "macos")]
#[test]
fn mac_keychain_parses_security_output() {
    assert_eq!(mac_keychain::parse("keychain: x\npassword: \"nvapi-Abc_1.x\"\n").as_deref(), Some("nvapi-Abc_1.x"));
    assert_eq!(mac_keychain::parse("password: 0xC3A9 \n").as_deref(), Some("é"));
    assert_eq!(mac_keychain::parse("password: 0x616222635C64  \"ab\"c\\134d\"\n").as_deref(), Some("ab\"c\\d"));
    assert_eq!(mac_keychain::parse("password: \n").as_deref(), Some(""));
    assert_eq!(mac_keychain::parse("no line"), None);
}

/// Round-trips through the real login Keychain under a throwaway service.
#[cfg(target_os = "macos")]
#[test]
fn mac_keychain_round_trips() {
    let svc = "org.databayt.kun.machine.test";
    let acct = format!("rt-{}", std::process::id());
    for v in ["plain-key_1", "a b\"c\\d é"] {
        mac_keychain::set(svc, &acct, v).unwrap();
        assert_eq!(mac_keychain::get(svc, &acct).unwrap().as_deref(), Some(v));
    }
    mac_keychain::delete(svc, &acct).unwrap();
    assert_eq!(mac_keychain::get(svc, &acct).unwrap(), None);
    mac_keychain::delete(svc, &acct).unwrap();
}

fn menu_names(p: &MachineProfile) -> Vec<String> {
    crate::chat::repo_menu::allowed_menu(p).into_iter().map(|e| e.name).collect()
}

#[test]
fn a_run_may_use_only_the_repos_the_profile_lists_unless_it_has_engine_access() {
    let kun = kun();
    let machines = kun.path().join("machines");
    fs::write(
        machines.join("aseel.json"),
        r#"{"login":"aseel","departments":["sales"],"repos":["kun","hogwarts","codebase"],"access":{"engine":false}}"#,
    )
    .unwrap();
    fs::write(
        machines.join("founder.json"),
        r#"{"login":"founder","departments":["sales"],"repos":[],"access":{"code":"write","workspace":"write","catalog":"all","engine":true}}"#,
    )
    .unwrap();
    let load = |login: &str| resolve_in(kun.path(), login, DriverKind::Claude).unwrap().profile;
    let all: Vec<String> = crate::chat::repo_menu::REPOS.iter().map(|r| (*r).to_owned()).collect();
    assert_eq!(all.len(), 9);

    // No login, or no file: the full-access default allows the whole menu.
    let none = load("");
    assert!(none.access.engine);
    assert_eq!(menu_names(&none), all);
    assert_eq!(menu_names(&load("nobody")), all);
    // engine: true allows the whole menu even with an empty list.
    assert_eq!(menu_names(&load("founder")), all);

    // aseel: kun, hogwarts, codebase, in menu order; mkan is denied.
    let aseel = load("aseel");
    assert!(repo_allowed(&aseel, "kun") && repo_allowed(&aseel, "hogwarts") && repo_allowed(&aseel, "codebase"));
    assert!(!repo_allowed(&aseel, "mkan") && !repo_allowed(&aseel, "machine"));
    assert_eq!(menu_names(&aseel), ["hogwarts", "codebase", "kun"]);
    // moed lists kun and hogwarts; a profile that lists mkan allows it, in menu order.
    let moed = load("moed");
    assert!(!repo_allowed(&moed, "mkan") && repo_allowed(&moed, "kun"));
    let mut with_mkan = moed;
    with_mkan.repos.push("mkan".into());
    assert!(repo_allowed(&with_mkan, "mkan"));
    assert_eq!(menu_names(&with_mkan), ["hogwarts", "mkan", "kun"]);
}

#[test]
fn hostile_repo_names_are_refused() {
    let kun = kun();
    let full = resolve_in(kun.path(), "", DriverKind::Claude).unwrap().profile;
    let mut listed = full.clone();
    listed.access.engine = false;
    listed.repos = vec!["kun".into()];
    let long = "k".repeat(65);
    for bad in ["KUN", "kun.", "../kun", "kun/", "", long.as_str()] {
        assert!(!repo_allowed(&listed, bad), "{bad:?} against a listed profile");
    }
    // Even engine access never lets an unsafe name through.
    for bad in ["../kun", "kun/", "", long.as_str()] {
        assert!(!repo_allowed(&full, bad), "{bad:?} against the full profile");
    }
    // A listed profile is exact and case-sensitive.
    assert!(repo_allowed(&listed, "kun") && !repo_allowed(&listed, "Kun"));
}

#[test]
fn write_access_waits_for_the_guard_and_the_owners_computer_does_not() {
    use super::queries::code_here;
    assert_eq!(code_here(CodeAccess::Write, true, false), CodeAccess::Read);
    assert_eq!(code_here(CodeAccess::Write, true, true), CodeAccess::Write);
    assert_eq!(code_here(CodeAccess::Read, true, true), CodeAccess::Read);
    assert_eq!(code_here(CodeAccess::Write, false, false), CodeAccess::Write);
}

#[test]
fn the_guard_counts_only_when_its_file_is_there_and_it_is_wired_for_this_systems_shell() {
    use super::queries::guard_installed;
    let home = tempfile::tempdir().unwrap();
    let claude = home.path().join(".claude");
    fs::create_dir_all(claude.join("hooks")).unwrap();
    let wire = |matcher: &str, extra: &str| {
        let text = format!(r#"{{{extra}"hooks":{{"PreToolUse":[{{"matcher":"{matcher}","hooks":[{{"command":"bash ~/.claude/hooks/block-destructive-bash.sh"}}]}}]}}}}"#);
        fs::write(claude.join("settings.json"), text).unwrap();
    };
    assert!(!guard_installed(home.path(), false), "no settings");
    wire("Bash|PowerShell", "");
    assert!(!guard_installed(home.path(), false), "wired, but no file");
    fs::write(claude.join("hooks/block-destructive-bash.sh"), "#!/bin/bash").unwrap();
    assert!(guard_installed(home.path(), false) && guard_installed(home.path(), true));
    wire("Bash", "");
    assert!(guard_installed(home.path(), false) && !guard_installed(home.path(), true));
    wire("Edit", "");
    assert!(!guard_installed(home.path(), false));
    wire("*", r#""disableAllHooks":true,"#);
    assert!(!guard_installed(home.path(), false));
}

#[test]
fn a_repo_brings_its_department_only_where_it_is_allowed_and_cloned() {
    let kun = kun();
    let clone = tempfile::tempdir().unwrap();
    let dir = clone.path().join("departments/studio");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("pack.json"), r#"{"title":{"en":"Workshop","ar":"ورشة"},"subs":[{"name":"one","title":{"en":"One"}}]}"#).unwrap();
    let here = |r: &str| (r == "sajiyah").then(|| clone.path().to_path_buf());
    let mut p = resolve_in(kun.path(), "moed", DriverKind::Claude).unwrap().profile;
    p.access.engine = false;
    assert!(super::queries::repo_departments(kun.path(), &p, here).is_empty(), "the profile does not list it");
    p.repos.push("sajiyah".into());
    assert!(super::queries::repo_departments(kun.path(), &p, |_| None).is_empty(), "not cloned here");
    p.repo_departments = super::queries::repo_departments(kun.path(), &p, here);
    let d = p.department_named("studio").unwrap();
    assert_eq!((d.title.as_str(), d.home.as_deref(), d.subs.len()), ("Workshop", Some("sajiyah"), 1));
    // The company's own list is what kun's API and the queue read: it never holds it.
    assert!(p.departments.iter().all(|x| x.name != "studio" && x.home.is_none()));
    assert_eq!(effective_department(&p, "studio"), "studio");
    p.repo_departments.clear();
    assert_eq!(effective_department(&p, "studio"), p.department, "without the repo, the default");
}

fn person(kun: &std::path::Path, file: &str, body: &str) {
    fs::write(kun.join("machines").join(format!("{file}.json")), body).unwrap();
}

#[test]
fn a_computer_signed_in_under_another_github_login_is_its_person_and_keeps_its_access() {
    let kun = kun();
    person(kun.path(), "moed", r#"{"login":"moed","name":"M","github":"MoedCK","driver":"claude","departments":["sales"],"repos":["kun"],"access":{"code":"read","engine":false},"hidden":["skill:funnel"]}"#);
    let r = resolve_in(kun.path(), "moedck", DriverKind::Codex).unwrap();
    let before = resolve_in(kun.path(), "someone", DriverKind::Codex).unwrap();
    // `login` is the person's (kun answers under it); `github` is the login this computer signed in with.
    assert_eq!((r.profile.login.as_str(), r.profile.github.as_str(), r.profile.name.as_str()), ("moed", "moedck", "M"));
    // nothing else changes: the same departments, access, agent and hidden list as before the match
    assert_eq!((&r.profile.departments, r.profile.access, r.profile.driver, &r.profile.hidden), (&before.profile.departments, Access::FULL, DriverKind::Codex, &before.profile.hidden));
    assert!(!r.explicit && !r.driver_locked);
    // and what it stored stays under the login it signed in with
    assert_eq!(super::account(&r, "K"), "moedck/K");
    // an exact file is used as it is, under its own login
    let own = resolve_in(kun.path(), "moed", DriverKind::Codex).unwrap();
    assert_eq!((own.profile.login.as_str(), own.profile.github.as_str(), own.explicit), ("moed", "MoedCK", true));
    assert_eq!(super::account(&own, "K"), "moed/K");
}

#[test]
fn a_computer_signed_in_under_a_github_login_stores_and_reads_its_persons_keys() {
    let kun = kun();
    person(kun.path(), "aseel", r#"{"login":"aseel","github":"ali-aseil","departments":["sales"],"secrets":["TWENTY_API_KEY","bad name"]}"#);
    let r = resolve_in(kun.path(), "ali-aseil", DriverKind::Claude).unwrap();
    assert_eq!(r.secrets, ["TWENTY_API_KEY"]);
    let store = Memory::default();
    store_secret(&store, &r, "TWENTY_API_KEY", "k").unwrap();
    assert_eq!(store.get("ali-aseil/TWENTY_API_KEY").unwrap().as_deref(), Some("k"));
    assert_eq!(super::read_secret(&store, &r, "TWENTY_API_KEY").unwrap().as_deref(), Some("k"));
    // a login that is nobody's still stores nothing
    let nobody = resolve_in(kun.path(), "someone", DriverKind::Claude).unwrap();
    assert!(store_secret(&store, &nobody, "TWENTY_API_KEY", "k").is_err());
}

#[test]
fn the_engine_mac_two_claims_and_a_misnamed_file_name_nobody() {
    let kun = kun();
    person(kun.path(), "boss", r#"{"login":"boss","github":"boss-gh","departments":["sales"],"access":{"engine":true}}"#);
    person(kun.path(), "host", r#"{"login":"host","github":"host-gh","departments":["sales"],"access":{"host":true}}"#);
    person(kun.path(), "a", r#"{"login":"a","github":"twin","departments":["sales"]}"#);
    person(kun.path(), "b", r#"{"login":"b","github":"TWIN","departments":["sales"]}"#);
    person(kun.path(), "wrong", r#"{"login":"other","github":"misnamed","departments":["sales"]}"#);
    std::fs::write(kun.path().join("machines/broken.json"), "{ not json").unwrap();
    for gh in ["boss-gh", "host-gh", "twin", "misnamed", "nobody"] {
        let r = resolve_in(kun.path(), gh, DriverKind::Codex).unwrap();
        assert!(!r.explicit && r.profile.access == Access::FULL && r.profile.login == gh, "{gh} is not an alias");
    }
}
