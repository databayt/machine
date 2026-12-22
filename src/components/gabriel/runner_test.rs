use super::*;

#[test]
fn a_plan_nobody_ran_has_no_state() {
    assert_eq!(state_of("kun#404"), None);
}

#[cfg(unix)]
mod process {
    use super::*;

    fn sh(script: &str) -> Command {
        let mut cmd = Command::new("sh");
        cmd.args(["-c", script]);
        cmd
    }

    fn alive(pid: &str) -> bool {
        std::process::Command::new("kill").args(["-0", pid]).stderr(Stdio::null()).status().unwrap().success()
    }

    /// Asks until it holds, for ten seconds at most.
    async fn until(what: &str, mut holds: impl FnMut() -> bool) {
        for _ in 0..200 {
            if holds() {
                return;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        panic!("never: {what}");
    }

    #[tokio::test]
    async fn stop_ends_the_script_and_what_it_started_and_a_late_word_changes_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let pids = dir.path().join("pids");
        let script = format!(
            r#"echo '{{"event":"step","step":{{"ref":"kun#1","title":"one","n":1,"lane":"build"}}}}'; sleep 60 & echo "$$ $!" > '{}'; wait"#,
            pids.display()
        );
        let parent = "kun#90001";
        // The step is claimed: the pick beside it finds nothing.
        let first = std::sync::atomic::AtomicBool::new(true);
        let command = move || Ok(sh(if first.swap(false, std::sync::atomic::Ordering::Relaxed) { &script } else { r#"echo '{"result":"busy"}'"# }));
        assert_eq!(start_with(parent, false, command, |_| {}).state, RunState::Running);
        until("the step is told while it runs", || state_of(parent).unwrap().step.is_some()).await;
        until("the pids are written", || std::fs::read_to_string(&pids).is_ok_and(|t| t.ends_with('\n'))).await;
        let text = std::fs::read_to_string(&pids).unwrap();
        assert!(text.split_whitespace().all(alive));
        let (run, freed) = end(parent).unwrap();
        assert_eq!((run.state, freed), (RunState::Stopped, vec!["kun#1".to_owned()]));
        until("both processes are gone", || !text.split_whitespace().any(alive)).await;
        assert_eq!(tell(PlanRun::of(parent, RunState::Done)), None);
        assert_eq!(state_of(parent).unwrap().state, RunState::Stopped);
    }

    #[tokio::test]
    async fn a_step_that_talks_a_lot_on_stderr_still_ends_well() {
        let script = r#"head -c 300000 /dev/zero | tr '\0' 'x' >&2 && echo '{"result":"done"}'"#;
        let mut started = None;
        assert_eq!(run_step(sh(script), &mut started, |_| {}).await.unwrap().result.as_deref(), Some("done"));
    }

    #[tokio::test]
    async fn a_script_with_no_last_word_fails_with_what_it_said_and_names_its_step() {
        let script = r#"echo '{"event":"step","step":{"ref":"kun#1","title":"one","n":1,"lane":"build"}}'; echo 'gh is not signed in' >&2; exit 1"#;
        let mut started = None;
        let said = run_step(sh(script), &mut started, |_| {}).await.unwrap_err().to_string();
        assert!(said.contains("gh is not signed in"), "{said}");
        assert_eq!(started.unwrap().reference, "kun#1");
    }

    #[tokio::test]
    async fn a_busy_plan_can_be_freed() {
        let parent = "kun#90004";
        start_with(parent, false, || Ok(sh(r#"echo '{"result":"busy","refs":["kun#7"]}'"#)), |_| {});
        until("it is busy", || state_of(parent).unwrap().state == RunState::Busy).await;
        let (run, freed) = end(parent).unwrap();
        assert_eq!((run.state, freed), (RunState::Stopped, vec!["kun#7".to_owned()]));
    }
}
