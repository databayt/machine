use super::*;
use DriverKind::{Agy, Claude, Codex, Free, Hermes, Opencode};

fn inputs(pick: Option<DriverKind>, installed: &[DriverKind], signed: &[DriverKind]) -> BrainInputs {
    BrainInputs { pick, installed: installed.to_vec(), signed_in: signed.to_vec(), ..BrainInputs::default() }
}

fn agents(rungs: &[Rung]) -> Vec<DriverKind> {
    rungs.iter().filter_map(|r| if let Rung::Agent(k) = r { Some(*k) } else { None }).collect()
}

#[test]
fn the_native_agent_is_never_a_rung() {
    assert!(!AGENT_ORDER.contains(&DriverKind::Native));
    let all = [Claude, Codex, Agy, Hermes, Opencode, Free, DriverKind::Native];
    for pick in [None, Some(DriverKind::Native), Some(Claude)] {
        let i = inputs(pick, &all, &all);
        assert!(!agents(&pick_brain(&i)).contains(&DriverKind::Native), "{pick:?}");
        assert!(!agents(&agent_rungs(&all, Claude)).contains(&DriverKind::Native));
    }
}

#[test]
fn the_pick_goes_first_when_installed_and_signed_in() {
    let i = inputs(Some(Codex), &[Claude, Codex, Agy], &[Claude, Codex]);
    assert_eq!(pick_brain(&i), vec![Rung::Agent(Codex), Rung::Agent(Claude)]);
}

#[test]
fn a_signed_out_pick_is_skipped_for_the_signed_in_drivers_in_order() {
    let i = inputs(Some(Codex), &[Claude, Codex, Agy, Hermes], &[Claude, Hermes]);
    assert_eq!(pick_brain(&i), vec![Rung::Agent(Claude), Rung::Agent(Hermes)]);
    // A driver that is signed in but not installed (a stale probe) is never listed.
    let stale = inputs(None, &[Codex], &[Claude, Codex]);
    assert_eq!(pick_brain(&stale), vec![Rung::Agent(Codex)]);
}

#[test]
fn opencode_free_follows_the_signed_in_agents_and_needs_no_sign_in() {
    let mut i = inputs(None, &[Opencode], &[]);
    assert_eq!(pick_brain(&i), vec![Rung::OpencodeFree(OPENCODE_FREE_MODEL.into())]);
    i.opencode_free = Some("opencode/other-free".into());
    i.signed_in = vec![Claude];
    i.installed = vec![Claude, Opencode];
    assert_eq!(pick_brain(&i), vec![Rung::Agent(Claude), Rung::OpencodeFree("opencode/other-free".into())]);
}

#[test]
fn an_opencode_pick_runs_on_its_own_config_before_its_free_model() {
    let i = inputs(Some(Opencode), &[Claude, Opencode], &[Claude]);
    assert_eq!(
        pick_brain(&i),
        vec![Rung::Agent(Opencode), Rung::Agent(Claude), Rung::OpencodeFree(OPENCODE_FREE_MODEL.into())]
    );
}

#[test]
fn free_routes_come_last_and_first_for_a_free_pick() {
    let mut i = inputs(Some(Claude), &[Claude], &[Claude]);
    i.routes = vec![Brain::OmniRoute, Brain::Claude, Brain::Nvidia];
    assert_eq!(pick_brain(&i), vec![Rung::Agent(Claude), Rung::Route(Brain::OmniRoute), Rung::Route(Brain::Nvidia)]);
    i.pick = Some(Free);
    assert_eq!(pick_brain(&i), vec![Rung::Route(Brain::OmniRoute), Rung::Route(Brain::Nvidia), Rung::Agent(Claude)]);
}

#[test]
fn nothing_installed_or_signed_in_is_scripts_only() {
    assert_eq!(pick_brain(&inputs(Some(Claude), &[], &[])), Vec::<Rung>::new());
    assert_eq!(pick_brain(&inputs(None, &[Claude, Codex], &[])), Vec::<Rung>::new());
    assert_eq!(pick_brain(&inputs(Some(Free), &[Free], &[])), Vec::<Rung>::new());
}

#[test]
fn private_work_never_leaves_the_ladder_empty_handed_of_nothing_else() {
    let mut i = inputs(Some(Claude), &[Claude, Codex, Opencode], &[Claude, Codex]);
    i.routes = vec![Brain::OmniRoute];
    i.private = true;
    assert_eq!(pick_brain(&i), Vec::<Rung>::new());
}

#[test]
fn no_rung_is_listed_twice_and_web_is_never_an_agent() {
    let mut i = inputs(Some(Codex), &[Claude, Codex, Opencode, DriverKind::Web], &[Claude, Codex, DriverKind::Web]);
    i.routes = vec![Brain::Nvidia, Brain::Nvidia];
    let rungs = pick_brain(&i);
    assert_eq!(agents(&rungs), vec![Codex, Claude]);
    assert_eq!(rungs.iter().filter(|r| matches!(r, Rung::Route(_))).count(), 1);
}

#[test]
fn agent_rungs_leave_out_the_driver_that_failed() {
    assert_eq!(agents(&agent_rungs(&[Hermes, Claude, Codex, Free], Claude)), vec![Codex, Hermes]);
    assert_eq!(agents(&agent_rungs(&[Claude, Codex], Codex)), vec![Claude]);
}

#[test]
fn logged_in_is_read_from_claude_auth_status() {
    assert!(parse_logged_in(r#"{"loggedIn":true,"authMethod":"oauth"}"#));
    assert!(!parse_logged_in(r#"{"loggedIn":false}"#));
    assert!(!parse_logged_in("not json"));
}

#[test]
fn the_free_model_is_the_default_when_listed_else_the_first_free_one() {
    let listed = "opencode/big-pickle\nopencode/other-free\nopencode/deepseek-v4.1-flash-free\nanthropic/claude\n";
    assert_eq!(free_model_from(listed), OPENCODE_FREE_MODEL);
    assert_eq!(free_model_from("openai/x\nopencode/other-free\nopencode/paid\n"), "opencode/other-free");
    assert_eq!(free_model_from(""), OPENCODE_FREE_MODEL);
    // A line with shell characters is never a model.
    assert_eq!(free_model_from("opencode/x;rm -rf free\n"), OPENCODE_FREE_MODEL);
}

#[test]
fn rungs_have_names_and_views_and_a_seat_has_no_view() {
    assert_eq!(rung_name(&Rung::Agent(Codex)), "Codex");
    let v = rung_view(&Rung::OpencodeFree("opencode/m-free".into())).unwrap();
    assert_eq!((v.kind.as_str(), v.driver, v.model.as_deref()), ("opencode-free", Opencode, Some("opencode/m-free")));
    assert!(rung_view(&Rung::Seat("gemini".into())).is_none());
}
