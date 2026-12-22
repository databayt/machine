use std::{
    cell::RefCell,
    path::{Path, PathBuf},
    time::Duration,
};

use super::{runner::*, runner_cli};
use crate::repos::CodeState;

/// Answers yes until `no` names the question; notes what was asked.
#[derive(Default)]
struct Fake {
    no: &'static str,
    asked: RefCell<Vec<&'static str>>,
}

impl Fake {
    fn ask(&self, what: &'static str) -> bool {
        self.asked.borrow_mut().push(what);
        self.no != what
    }
}

impl Computer for Fake {
    fn windows(&self) -> bool {
        self.ask("windows")
    }
    fn switched_on(&self) -> bool {
        self.ask("on")
    }
    fn runner_login(&self) -> Option<String> {
        self.ask("right").then(|| "ali".to_owned())
    }
    fn checkout(&self) -> Option<PathBuf> {
        self.ask("checkout").then(|| PathBuf::from("/h"))
    }
    fn has_modules(&self, _: &Path) -> bool {
        self.ask("modules")
    }
    fn node(&self) -> Option<PathBuf> {
        self.ask("node").then(|| PathBuf::from("/n"))
    }
    fn token(&self) -> Option<String> {
        self.ask("token").then(|| "tok-secret".to_owned())
    }
    fn crm_key(&self) -> Option<String> {
        self.ask("crm").then(|| "crm-secret".to_owned())
    }
    fn mail_password(&self) -> Option<String> {
        self.ask("mail").then(|| "mail-secret".to_owned())
    }
}

const ORDER: [(&str, Hold); 9] = [
    ("windows", Hold::NotWindows),
    ("on", Hold::SwitchedOff),
    ("right", Hold::NoRight),
    ("checkout", Hold::NoCheckout),
    ("modules", Hold::NoModules),
    ("node", Hold::NoNode),
    ("token", Hold::NoToken),
    ("crm", Hold::NoCrmKey),
    ("mail", Hold::NoMailbox),
];

#[test]
fn each_gate_holds_with_its_own_reason_and_nothing_after_it_is_asked() {
    for (i, (no, why)) in ORDER.into_iter().enumerate() {
        let c = Fake { no, ..Fake::default() };
        assert_eq!(gates(&c, false).err(), Some(why), "{no}");
        assert_eq!(c.asked.borrow().len(), i + 1, "{no}: no secret is read for a computer already held");
    }
    assert!(gates(&Fake::default(), false).is_ok());
}

#[test]
fn a_dry_run_skips_only_the_system_and_the_switch() {
    for no in ["windows", "on"] {
        assert!(gates(&Fake { no, ..Fake::default() }, true).is_ok(), "{no}");
    }
    assert_eq!(gates(&Fake { no: "right", ..Fake::default() }, true).err(), Some(Hold::NoRight));
}

#[test]
fn the_code_must_be_clean_and_equal_and_a_fast_forward_waits_half_an_hour() {
    let state = |dirty, differs, behind| CodeState { dirty, differs, behind };
    assert_eq!(judge(None), Err(Hold::CodeUnknown));
    assert_eq!(judge(Some(state(true, true, true))), Err(Hold::CodeChanged));
    assert_eq!(judge(Some(state(false, true, false))), Err(Hold::CodeDiffers));
    assert_eq!(judge(Some(state(false, false, true))), Ok(()), "behind elsewhere in the repo does not hold");
    assert!(may_fast_forward(state(false, false, true), None));
    assert!(!may_fast_forward(state(false, true, true), Some(Duration::from_mins(29))));
    assert!(may_fast_forward(state(false, true, true), Some(FF_EVERY)));
    assert!(!may_fast_forward(state(false, false, false), None));
}

#[test]
fn secrets_are_in_the_environment_only_and_are_cut_from_output() {
    let ready = gates(&Fake::default(), false).ok().unwrap();
    let env = child_env(&ready.login, &ready.secrets);
    let get = |k: &str| env.iter().find(|(n, _)| *n == k).map(|(_, v)| v.as_str());
    assert_eq!((get("KUN_MACHINE_TOKEN"), get("TWENTY_API_KEY"), get("SALES_SMTP_PASSWORD")), (Some("tok-secret"), Some("crm-secret"), Some("mail-secret")));
    assert_eq!((get("SALES_SHARED"), get("FUNNEL_TRANSPORT"), get("KUN_LOGIN")), (Some("1"), Some("smtp"), Some("ali")));
    assert_eq!(get("TWENTY_API_URL"), Some("https://crm-api.databayt.org"));
    for dry in [true, false] {
        assert!(args(dry).iter().all(|a| !a.contains("secret")));
    }
    assert_eq!((args(false)[1], args(true)[1]), ("--tick", "--dry"));
    assert_eq!(redact("a tok-secret b crm-secret mail-secret", &ready.secrets), "a *** b *** ***");
}

#[test]
fn the_last_run_and_the_switch_are_kept_apart() {
    let dir = tempfile::tempdir().unwrap();
    let d = dir.path().join("machine");
    assert_eq!(load(&d), LastRun::default());
    assert!(!switched_on(&d), "off until the person says otherwise");
    set_switch(&d, false).unwrap();
    assert!(!switched_on(&d), "switching off what was never on is no error");
    set_switch(&d, true).unwrap();
    let run = LastRun { started_at: Some(1), ended_at: Some(2), exit: Some(0), timed_out: false, held: None };
    save(&d, &run);
    assert_eq!(load(&d), run);
    assert!(switched_on(&d), "keeping a run does not switch it off");
    set_switch(&d, true).unwrap();
    set_switch(&d, false).unwrap();
    assert!(!switched_on(&d));
    std::fs::write(d.join("sales-runner.json"), "{broken").unwrap();
    assert_eq!(load(&d), LastRun::default());
}

#[test]
fn a_mistyped_flag_never_becomes_a_real_run() {
    let v = |a: &[&str]| a.iter().map(|s| (*s).to_owned()).collect::<Vec<_>>();
    assert_eq!(runner_cli::parse(&[]), Some(false));
    assert_eq!(runner_cli::parse(&v(&["--dry"])), Some(true));
    for bad in [v(&["--dyr"]), v(&["--dry", "--tick"]), v(&["dry"])] {
        assert_eq!(runner_cli::parse(&bad), None, "{bad:?}");
    }
    assert_eq!(runner_cli::main(&v(&["--reports-tick"])), None);
}

#[cfg(unix)]
mod child {
    use std::time::Duration;

    use tokio::process::Command;

    use super::super::runner_run::run_child;

    fn sh(script: &str) -> Command {
        let mut c = Command::new("/bin/sh");
        c.args(["-c", script]);
        c
    }

    #[tokio::test]
    async fn a_run_reports_its_exit_and_gives_output_only_when_asked() {
        let kept = run_child(sh("echo hello; exit 3"), Duration::from_secs(20), true).await.unwrap();
        assert_eq!((kept.exit, kept.timed_out, kept.output.trim()), (Some(3), false, "hello"));
        let dropped = run_child(sh("echo hello"), Duration::from_secs(20), false).await.unwrap();
        assert_eq!((dropped.exit, dropped.output.as_str()), (Some(0), ""));
    }

    #[tokio::test]
    async fn past_the_limit_the_child_and_its_children_are_killed() {
        let dir = tempfile::tempdir().unwrap();
        let mark = dir.path().join("grandchild-lived");
        let script = format!("(sleep 2; touch '{}') & wait", mark.display());
        let ended = run_child(sh(&script), Duration::from_millis(300), true).await.unwrap();
        assert_eq!((ended.exit, ended.timed_out), (None, true));
        tokio::time::sleep(Duration::from_millis(2500)).await;
        assert!(!mark.exists(), "the grandchild was killed too");
    }
}
