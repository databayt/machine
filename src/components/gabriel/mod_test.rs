use super::*;
use std::{fs, future::Future, path::Path};

use serde_json::Value;

use super::{
    parse::{Parsed, parse_opened, parse_preview, parse_status},
    plans::{load_plan, new_id, save_plan},
    run::{dry_plan, explain, names_agent},
    validation::{clean_ask, plan_args, status_args, valid_parent, valid_plan_id, valid_repo},
};
use crate::settings::FrontMode;

const DRY_OK: &str = r#"{"ok":true,"dry":true,"ask":"add a flow","repo":"kun","steps":[{"n":1,"title":"one","acceptance":"it works","dept":"tech","sub":null,"formula":null,"lane":"build","repo":"kun","deps":[],"needsOwner":null},{"n":2,"title":"two","acceptance":"ok","dept":"tech","sub":"web","formula":"f","lane":"build","repo":"kun","deps":[1],"needsOwner":"abdout"}],"order":[0,1],"raw":[{"title":"one","extra":{"any":1}},{"title":"two"}]}"#;
const INVALID: &str = r#"{"ok":false,"errors":["step 1: no title"]}"#;
const OPEN_OK: &str = r#"{"ok":true,"dry":false,"ask":"add a flow","repo":"kun","parent":"kun#12","url":"https://github.com/databayt/kun/issues/12","steps":[{"n":1,"ref":"kun#13","needsOwner":null},{"n":2,"ref":"kun#14","needsOwner":"abdout"}]}"#;
const STATUS_OK: &str = r#"{"ok":true,"parent":"kun#9","closed":1,"total":2,"parentClosed":false,"children":[{"ref":"kun#1","title":"one","state":"closed","dept":"tech","sub":null,"lane":"build","blockedBy":[]},{"ref":"kun#2","title":"two","state":"blocked","dept":"tech","sub":"web","lane":"build","blockedBy":["kun#1"]}]}"#;

#[test]
fn parses_a_dry_run() {
    let p = parse_preview(DRY_OK).unwrap();
    assert_eq!(p.preview.ask, "add a flow");
    assert_eq!(p.preview.repo.as_deref(), Some("kun"));
    assert_eq!(p.preview.steps.len(), 2);
    assert_eq!(p.preview.steps[1].deps, [1]);
    assert_eq!(p.preview.steps[1].sub.as_deref(), Some("web"));
    assert_eq!(p.preview.steps[1].needs_owner.as_deref(), Some("abdout"));
    assert_eq!(p.preview.order, [0, 1]);
    assert_eq!(p.preview.errors, Vec::<String>::new());
    // The raw steps are kept exactly, whatever they hold.
    assert_eq!(p.raw.unwrap()[0]["extra"]["any"], 1);
}

#[test]
fn a_dry_run_after_noise_still_parses() {
    let noisy = format!("planning…\n{{\"progress\":1}} not json\n\n{DRY_OK}\n\n");
    assert_eq!(parse_preview(&noisy).unwrap().preview.steps.len(), 2);
}

#[test]
fn an_invalid_plan_is_a_preview_with_errors_not_an_error() {
    let p = parse_preview(INVALID).unwrap();
    assert_eq!(p.preview.errors, ["step 1: no title"]);
    assert!(p.preview.id.is_empty() && p.preview.steps.is_empty() && p.raw.is_none());
    let p = parse_preview(r#"{"ok":false}"#).unwrap();
    assert_eq!(p.preview.errors.len(), 1);
}

#[test]
fn unreadable_output_is_a_parse_error() {
    assert!(matches!(parse_preview(""), Err(GabrielError::Parse(_))));
    assert!(matches!(parse_preview("Error: boom\n"), Err(GabrielError::Parse(_))));
    assert!(matches!(parse_opened("{"), Err(GabrielError::Parse(_))));
    assert!(matches!(parse_status("nope"), Err(GabrielError::Parse(_))));
}

#[test]
fn explain_names_what_a_failed_run_printed() {
    let r: Result<PlanPreview, _> = explain(Err(GabrielError::Parse("x".into())), "", "gh: not logged in\n", false);
    assert!(matches!(r, Err(GabrielError::Failed(m)) if m == "gh: not logged in"));
    let r: Result<PlanPreview, _> = explain(Err(GabrielError::Parse("x".into())), "garbage", "", true);
    assert!(matches!(r, Err(GabrielError::Parse(_))));
}

#[test]
fn parses_an_open() {
    let o = parse_opened(OPEN_OK).unwrap();
    assert_eq!(o.parent, "kun#12");
    assert_eq!(o.url, "https://github.com/databayt/kun/issues/12");
    assert_eq!(o.steps[0].reference, "kun#13");
    assert_eq!(o.steps[1].needs_owner.as_deref(), Some("abdout"));
    let json = serde_json::to_string(&o).unwrap();
    assert!(json.contains(r#""ref":"kun#13""#) && json.contains("needsOwner"), "{json}");
    assert!(matches!(parse_opened(INVALID), Err(GabrielError::Failed(m)) if m == "step 1: no title"));
}

#[test]
fn parses_a_status() {
    let s = parse_status(STATUS_OK).unwrap();
    assert_eq!((s.parent.as_str(), s.closed, s.total, s.parent_closed), ("kun#9", 1, 2, false));
    assert_eq!(s.children[0].state, "closed");
    assert_eq!(s.children[1].blocked_by, ["kun#1"]);
    assert_eq!(s.children[1].sub.as_deref(), Some("web"));
    let json = serde_json::to_string(&s).unwrap();
    assert!(json.contains("parentClosed") && json.contains("blockedBy"), "{json}");
}

#[test]
fn builds_the_arguments() {
    assert_eq!(plan_args("do it", Some("kun"), true, None), ["plan", "--repo", "kun", "--dry", "--json", "--", "do it"]);
    assert_eq!(plan_args("--dry", None, false, Some(Path::new("/t/s.json"))), ["plan", "--steps-file", "/t/s.json", "--json", "--", "--dry"]);
    assert_eq!(status_args("kun#9"), ["plan", "status", "--json", "--", "kun#9"]);
}

#[test]
fn validates_the_asks_repos_and_parents() {
    assert_eq!(clean_ask("  hi  ").unwrap(), "hi");
    assert!(clean_ask("   ").is_err() && clean_ask("").is_err());
    assert!(clean_ask("status").is_err() && clean_ask("next").is_err());
    assert!(clean_ask("status page for hogwarts").is_ok());
    assert!(clean_ask(&"ا".repeat(4000)).is_ok());
    assert!(clean_ask(&"ا".repeat(4001)).is_err());

    assert!(valid_repo("kun") && valid_repo("a_b.c-d") && valid_repo(&"a".repeat(64)));
    assert!(!valid_repo("") && !valid_repo("a b") && !valid_repo("a/b") && !valid_repo("a;b") && !valid_repo(&"a".repeat(65)));

    assert!(valid_parent("kun#9") && valid_parent("my-repo.x_y#123"));
    for bad in ["", "kun", "kun#", "#9", "kun#9a", "kun #9", "kun#9\n", "a/b#1", "kun#-1", "ku n#1"] {
        assert!(!valid_parent(bad), "{bad:?}");
    }

    assert!(valid_plan_id("0123456789abcdef"));
    for bad in ["", "abc", "0123456789ABCDEF", "../../etc/passwd", "0123456789abcdeg", "0123456789abcdef0"] {
        assert!(!valid_plan_id(bad), "{bad:?}");
    }
}

#[test]
fn ids_are_sixteen_hex_and_distinct() {
    let (a, b) = (new_id(), new_id());
    assert!(valid_plan_id(&a) && valid_plan_id(&b));
    assert_ne!(a, b);
}

#[test]
fn a_plan_is_saved_exactly_and_found_again() {
    let d = tempfile::tempdir().unwrap();
    let raw = serde_json::json!([{"title":"one","extra":[1,2]}]);
    let id = save_plan(d.path(), "ask", Some("kun"), raw.clone()).unwrap();
    let back = load_plan(d.path(), &id).unwrap();
    assert_eq!((back.ask.as_str(), back.repo.as_deref(), back.raw), ("ask", Some("kun"), raw));
    assert!(matches!(load_plan(d.path(), "0000000000000000"), Err(GabrielError::NoPlan)));
    assert!(matches!(load_plan(d.path(), "../x"), Err(GabrielError::BadId)));
}

// ── the front layer's split goes through the same dry run ──────────────────

mod front_split {
    use std::sync::Mutex;

    use super::*;
    use crate::network::api::{Api, ApiError};

    struct Front {
        posts: Mutex<usize>,
        answer: Result<String, fn() -> ApiError>,
    }
    impl Front {
        fn steps() -> Self {
            let body = serde_json::json!({"ok": true, "op": "split", "ms": 5, "steps": [
                {"title": "one", "dept": "tech", "lane": "build", "depends_on": [], "acceptance": "it works", "repo": "kun"},
                {"title": "two", "dept": "marketing", "lane": "build", "depends_on": [1], "acceptance": "ok", "repo": "kun"}]});
            Self { posts: Mutex::new(0), answer: Ok(body.to_string()) }
        }
        fn down() -> Self {
            Self { posts: Mutex::new(0), answer: Err(|| ApiError::Transport("offline".into())) }
        }
        fn calls(&self) -> usize {
            *self.posts.lock().unwrap()
        }
    }
    impl Api for Front {
        fn get(&self, _: &str) -> impl Future<Output = Result<String, ApiError>> + Send {
            std::future::ready(Err(ApiError::Transport("no get".into())))
        }
        fn post(&self, _: &str, _: String) -> impl Future<Output = Result<String, ApiError>> + Send {
            *self.posts.lock().unwrap() += 1;
            std::future::ready(match &self.answer {
                Ok(s) => Ok(s.clone()),
                Err(e) => Err(e()),
            })
        }
    }

    /// Runs `dry_plan` with a scripted planner: `steps_answer` is what the script prints when it is given a steps file,
    /// `plain_answer` when it is not. Returns the preview, every argv the script saw and what the steps file held.
    async fn run(front: &Front, mode: FrontMode, repo: Option<&str>, steps_answer: &str, plain_answer: &str) -> (Result<Parsed, GabrielError>, Vec<Vec<String>>, Vec<Value>) {
        let dir = tempfile::tempdir().unwrap();
        let seen: Mutex<Vec<Vec<String>>> = Mutex::default();
        let held: Mutex<Vec<Value>> = Mutex::default();
        let out = dry_plan(Some((front, mode)), "split this", repo, dir.path(), |args: Vec<String>| {
            let steps_file = args.iter().position(|a| a == "--steps-file").map(|i| args[i + 1].clone());
            if let Some(f) = &steps_file {
                held.lock().unwrap().push(serde_json::from_str(&fs::read_to_string(f).unwrap()).unwrap());
            }
            seen.lock().unwrap().push(args);
            let text = if steps_file.is_some() { steps_answer } else { plain_answer }.to_owned();
            async move { Ok((text, String::new(), true)) }
        })
        .await;
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0, "the temporary steps file is removed");
        (out, seen.into_inner().unwrap(), held.into_inner().unwrap())
    }

    #[tokio::test]
    async fn the_front_layers_steps_go_through_the_dry_run_and_no_planner_runs() {
        let front = Front::steps();
        let (out, seen, held) = run(&front, FrontMode::Haiku, Some("kun"), DRY_OK, INVALID).await;
        assert_eq!(out.unwrap().preview.steps.len(), 2);
        assert_eq!(seen.len(), 1, "one script run: the validating dry run, which calls no model");
        assert!(seen[0].contains(&"--dry".to_owned()) && seen[0].contains(&"--steps-file".to_owned()), "{seen:?}");
        assert_eq!(held[0].as_array().unwrap().len(), 2);
        assert_eq!(held[0][1]["depends_on"], serde_json::json!([1]));
        assert_eq!(front.calls(), 1);
    }

    #[tokio::test]
    async fn steps_the_planner_refuses_fall_back_to_the_planner() {
        let front = Front::steps();
        let (out, seen, _) = run(&front, FrontMode::Haiku, Some("kun"), INVALID, DRY_OK).await;
        assert_eq!(out.unwrap().preview.steps.len(), 2);
        assert_eq!(seen.len(), 2);
        assert!(seen[0].contains(&"--steps-file".to_owned()) && !seen[1].contains(&"--steps-file".to_owned()), "{seen:?}");
        // An unreadable answer to the steps file falls back the same way.
        let (out, seen, _) = run(&front, FrontMode::Haiku, Some("kun"), "not json at all", DRY_OK).await;
        assert!(out.is_ok() && seen.len() == 2);
    }

    #[tokio::test]
    async fn a_failed_or_switched_off_front_layer_runs_the_planner_as_before() {
        let down = Front::down();
        let (out, seen, held) = run(&down, FrontMode::Haiku, Some("kun"), INVALID, DRY_OK).await;
        assert!(out.is_ok());
        assert_eq!((seen.len(), held.len()), (1, 0));
        assert!(!seen[0].contains(&"--steps-file".to_owned()));

        let off = Front::steps();
        let (_, seen, _) = run(&off, FrontMode::Off, Some("kun"), DRY_OK, DRY_OK).await;
        assert_eq!((off.calls(), seen.len()), (0, 1), "off makes no call");

        let local = Front::steps();
        let (_, seen, _) = run(&local, FrontMode::Local, Some("kun"), DRY_OK, DRY_OK).await;
        assert_eq!((local.calls(), seen.len()), (0, 1), "this computer never sends the split to Haiku: the planner runs as it did");
    }

    #[tokio::test]
    async fn without_a_repo_only_the_planner_can_choose_one() {
        let front = Front::steps();
        let (out, seen, _) = run(&front, FrontMode::Haiku, None, DRY_OK, DRY_OK).await;
        assert!(out.is_ok());
        assert_eq!((front.calls(), seen.len()), (0, 1));
    }
}

#[test]
fn a_change_is_read_with_its_reason_and_its_words_are_never_a_flag() {
    let said = super::parse::parse_change(r#"{"ok":false,"ref":"kun#3","reason":"running"}"#).unwrap();
    assert_eq!((said.ok, said.reason.as_deref()), (false, Some("running")));
    assert!(super::parse::parse_change(r#"{"ok":true,"ref":"kun#2","reason":null}"#).unwrap().ok);
    assert_eq!(super::validation::change_args("kun#9", 3, "--dry"), ["plan", "change", "--json", "--", "kun#9", "3", "--dry"]);
}

#[test]
fn an_ask_that_names_an_agent_is_the_planners() {
    assert!(names_agent("have Codex check it, then fix it") && names_agent("اطلب من opencode مراجعته"));
    assert!(!names_agent("fix the codexes page") && !names_agent("add a flow"));
}
