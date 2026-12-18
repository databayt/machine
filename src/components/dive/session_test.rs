use std::sync::{Arc, Mutex};

use tokio::sync::mpsc::UnboundedSender;

use super::{Phase, Question, Session, Update};
use crate::{
    computer::TestDesk,
    dive::{
        brain::{Answer, Brain},
        line::{Line, Spot},
    },
};

type Hook = Box<dyn Fn(usize) + Send + Sync>;

/// A planner that says one prepared text a turn, in small pieces, and remembers what it was told.
#[derive(Default)]
struct Script {
    turns: Vec<Result<&'static str, &'static str>>,
    asked: Arc<Mutex<Vec<Question>>>,
    before: Option<Hook>,
    /// Never ends its turns.
    hangs: bool,
}

impl Script {
    fn of(turns: &[&'static str]) -> Self {
        Self { turns: turns.iter().map(|t| Ok(*t)).collect(), ..Self::default() }
    }
}

impl Brain for Script {
    fn ask(&mut self, q: Question, out: UnboundedSender<String>) -> Answer<'_> {
        let n = self.asked.lock().unwrap().len();
        self.asked.lock().unwrap().push(q);
        if let Some(f) = &self.before {
            f(n);
        }
        let turn = self.turns.get(n).copied().unwrap_or(Ok("done \"out of script\""));
        let hangs = self.hangs;
        Box::pin(async move {
            let (text, end) = match turn {
                Ok(t) => (t, Ok(())),
                Err(t) => (t, Err("the line went dead".to_owned())),
            };
            for c in text.chars().collect::<Vec<_>>().chunks(3) {
                let _ = out.send(c.iter().collect());
                tokio::task::yield_now().await;
            }
            if hangs {
                std::future::pending::<()>().await;
            }
            end
        })
    }
}

async fn run(desk: &TestDesk, script: &mut Script) -> (Update, Vec<Update>) {
    let seen = Mutex::new(Vec::new());
    let emit = |u: Update| seen.lock().unwrap().push(u);
    let end = Session::new(&desk.hands, &emit, "open TextEdit and type hello").run(script).await;
    (end, seen.into_inner().unwrap())
}

#[tokio::test]
async fn open_an_app_and_type_into_it() {
    let desk = TestDesk::new(false);
    let mut s = Script::of(&["open \"TextEdit\"", "type #1 \"hello\"\n", "done \"Typed hello.\""]);
    let asked = Arc::clone(&s.asked);
    let (end, seen) = run(&desk, &mut s).await;
    assert_eq!(end, Update { phase: Phase::Done, text: "Typed hello.".into() });
    assert_eq!(desk.acted(), ["open_app com.apple.TextEdit", "app_type 11 Element(1) hello"]);
    let asked = asked.lock().unwrap();
    assert!(asked[0].text.starts_with("Task: open TextEdit and type hello") && !asked[1].text.contains("Task:"));
    assert!(asked[1].text.contains("#1 TextArea \"Body\"") && asked[1].picture.is_none(), "{}", asked[1].text);
    assert!(asked[2].text.contains("type #1 (5 letters): done"));
    assert!(!seen.iter().any(|u| u.text.contains("hello")), "what is typed stays out of what is shown: {seen:?}");
}

#[tokio::test]
async fn what_was_written_after_an_app_opened_does_not_run() {
    let desk = TestDesk::new(true);
    let (end, _) = run(&desk, &mut Script::of(&["open \"TextEdit\"\ntype \"into the wrong place\"\ndone", "done"])).await;
    assert_eq!(end.phase, Phase::Done);
    assert_eq!(desk.acted(), ["open_app com.apple.TextEdit"]);
}

#[tokio::test]
async fn a_done_beside_its_own_action_has_to_look_first() {
    let desk = TestDesk::new(true);
    let mut s = Script::of(&["open \"TextEdit\"", "type #1 \"a b\"\ndone \"all good\"", "done \"now it is\""]);
    let asked = Arc::clone(&s.asked);
    let (end, _) = run(&desk, &mut s).await;
    assert_eq!(end.text, "now it is");
    assert!(asked.lock().unwrap()[2].text.contains("Look at the state now"));
}

#[tokio::test]
async fn a_no_ends_the_request() {
    let desk = TestDesk::new(false);
    desk.button("Send");
    let (end, _) = run(&desk, &mut Script::of(&["open \"TextEdit\"", "click #2\npress cmd+a", "click #2"])).await;
    assert_eq!(end.phase, Phase::Declined);
    assert_eq!(desk.acted(), ["open_app com.apple.TextEdit"]);
}

#[tokio::test]
async fn a_bad_or_failed_line_ends_the_turn_and_the_planner_hears_why() {
    let desk = TestDesk::new(true);
    let mut s = Script::of(&["open \"TextEdit\"", "I will type now\ntype #1 \"x y\"", "click #99\ntype #1 \"x y\"", "done"]);
    let asked = Arc::clone(&s.asked);
    run(&desk, &mut s).await;
    assert_eq!(desk.acted(), ["open_app com.apple.TextEdit"]);
    let asked = asked.lock().unwrap();
    assert!(asked[2].text.contains("not a command: I will type now"));
    assert!(asked[3].text.contains("click #99: failed: element [99] is not in the latest list"), "{}", asked[3].text);
}

#[tokio::test]
async fn half_a_command_never_runs_when_the_planner_dies() {
    let desk = TestDesk::new(true);
    let mut s = Script::of(&["open \"TextEdit\""]);
    s.turns.push(Err("press cmd+a\ntype \"half"));
    let (end, _) = run(&desk, &mut s).await;
    assert_eq!(end, Update { phase: Phase::Failed, text: "the line went dead".into() });
    assert_eq!(desk.acted(), ["open_app com.apple.TextEdit", "app_key com.apple.TextEdit cmd+a"]);
}

#[tokio::test]
async fn at_most_six_commands_run_before_the_next_look() {
    let desk = TestDesk::new(true);
    let (_, _) = run(&desk, &mut Script::of(&["open \"TextEdit\"", "press a\npress b\npress c\npress d\npress e\npress f\npress g\npress h", "done"])).await;
    assert_eq!(desk.acted().len(), 1 + 6);
}

#[tokio::test]
async fn stop_ends_it_while_the_planner_is_still_thinking() {
    let desk = TestDesk::new(true);
    let hands = Arc::clone(&desk.hands);
    let mut s = Script { hangs: true, before: Some(Box::new(move |_| hands.stop())), ..Script::of(&["press cmd+a\n"]) };
    let end = tokio::time::timeout(std::time::Duration::from_secs(5), run(&desk, &mut s)).await.expect("it ends by itself").0;
    assert_eq!(end.phase, Phase::Stopped);
    assert_eq!(desk.acted(), Vec::<String>::new());
}

#[tokio::test]
async fn look_sends_a_picture_and_a_planner_that_never_acts_is_given_up() {
    let desk = TestDesk::new(true);
    let mut s = Script::of(&["open \"TextEdit\"", "look", "hm", "hm", "hm", "hm", "hm"]);
    let asked = Arc::clone(&s.asked);
    let (end, _) = run(&desk, &mut s).await;
    assert_eq!(end.phase, Phase::Failed);
    let asked = asked.lock().unwrap();
    assert!(asked[2].picture.as_ref().is_some_and(|(_, mime)| mime == "image/png") && asked[3].picture.is_none());
    assert_eq!(asked.len(), 6);
}

async fn instant(desk: &TestDesk, line: Line) -> Option<Phase> {
    Session::new(&desk.hands, &|_| (), "x").instant(&line).await.map(|u| u.phase)
}

#[tokio::test]
async fn an_instant_command_runs_in_the_app_in_front_and_follows_the_same_rules() {
    let desk = TestDesk::new(false);
    assert_eq!(instant(&desk, Line::Press("cmd+z".into())).await, Some(Phase::Done));
    let desk = TestDesk::new(false);
    assert_eq!(instant(&desk, Line::Press("cmd+w".into())).await, Some(Phase::Declined));
    assert_eq!(desk.acted(), Vec::<String>::new());
    let scroll = Line::Scroll { direction: "down", amount: 10, spot: Spot::Focus };
    assert_eq!(instant(&desk, scroll).await, Some(Phase::Done));
    assert_eq!(desk.acted(), ["app_scroll 11 Focused 0 10"]);
}

#[tokio::test]
async fn an_app_that_is_not_called_that_goes_to_the_planner() {
    let desk = TestDesk::new(true);
    assert_eq!(instant(&desk, Line::Open("تكست اديت".into())).await, None, "not a done that did nothing");
    assert_eq!(instant(&desk, Line::Open("TextEdit".into())).await, Some(Phase::Done));
}

#[tokio::test]
async fn find_shows_the_items_with_that_name() {
    let desk = TestDesk::new(true);
    let mut s = Script::of(&["open \"TextEdit\"", "find \"bod\"", "find \"nothing like it\"", "done"]);
    let asked = Arc::clone(&s.asked);
    run(&desk, &mut s).await;
    let asked = asked.lock().unwrap();
    assert!(asked[2].text.ends_with("#1 TextArea \"Body\"") && asked[2].picture.is_none(), "{}", asked[2].text);
    assert!(asked[3].text.contains("no item has"), "{}", asked[3].text);
}

#[tokio::test]
async fn the_person_goes_first_in_the_app_kun_works_in() {
    let desk = TestDesk::new(true);
    let start = std::time::Instant::now();
    // The person typed a moment before the second turn, in TextEdit, which is in front.
    let touched = move || Some(start.elapsed().saturating_sub(std::time::Duration::from_secs(1)));
    let mut s = Script::of(&["open \"TextEdit\"", "type #1 \"x y\"", "done"]);
    let asked = Arc::clone(&s.asked);
    let emit = |_: Update| ();
    Session::new(&desk.hands, &emit, "t").giving_way(&touched).run(&mut s).await;
    assert!(asked.lock().unwrap()[2].text.contains("the person was using this app"), "{}", asked.lock().unwrap()[2].text);
    assert!(start.elapsed() >= std::time::Duration::from_millis(1_400), "it waited for quiet");
    assert_eq!(desk.acted(), ["open_app com.apple.TextEdit"]);
}

#[tokio::test]
async fn an_unchanged_list_is_not_sent_again_and_a_task_that_cannot_be_done_is_not_done() {
    let desk = TestDesk::new(true);
    let mut s = Script::of(&["open \"TextEdit\"", "type #1 \"a\"", "find \"save\"", "wait 1", "fail \"there is no such menu\""]);
    let asked = Arc::clone(&s.asked);
    let (end, _) = run(&desk, &mut s).await;
    assert_eq!(end, Update { phase: Phase::Failed, text: "there is no such menu".into() });
    let asked = asked.lock().unwrap();
    assert!(asked[2].text.contains("the same as before") && !asked[2].text.contains("#1 TextArea"), "{}", asked[2].text);
    assert!(asked[4].text.contains("#1 TextArea"), "whole again after a find: {}", asked[4].text);
}

#[tokio::test]
async fn a_permission_only_the_person_can_give_ends_the_request_at_once() {
    let desk = TestDesk::new(true);
    desk.permissions_off();
    let mut s = Script::of(&["open \"TextEdit\"", "done \"opened\""]);
    let asked = Arc::clone(&s.asked);
    let (end, _) = run(&desk, &mut s).await;
    assert!(end.phase == Phase::Failed && end.text.contains("Accessibility"), "{end:?}");
    assert_eq!(asked.lock().unwrap().len(), 1);
}
