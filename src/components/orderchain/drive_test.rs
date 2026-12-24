use std::{
    collections::VecDeque,
    fs,
    path::Path,
    sync::Mutex,
    time::Duration,
};

use serde_json::{Value, json};

use super::{
    drive::{Desk, Hands, drawn, go, now, work},
    runner::{QUICK, read, ready, run as call, root},
    types::LoopError,
};

/// A made-up clone: its answers in order, and what it was told.
#[derive(Default)]
struct Script {
    answers: Mutex<VecDeque<Result<Value, LoopError>>>,
    calls: Mutex<Vec<Vec<String>>>,
    model: Option<Result<String, String>>,
    pictures: Mutex<VecDeque<Result<(), String>>>,
}

impl Script {
    fn new(answers: Vec<Value>) -> Self {
        Self { answers: Mutex::new(answers.into_iter().map(Ok).collect()), ..Self::default() }
    }
    fn calls(&self) -> Vec<String> {
        self.calls.lock().unwrap().iter().map(|c| c.join(" ")).collect()
    }
}

impl Hands for Script {
    async fn call(&self, args: Vec<String>, _limit: Duration) -> Result<Value, LoopError> {
        self.calls.lock().unwrap().push(args);
        self.answers.lock().unwrap().pop_front().unwrap()
    }
    async fn model(&self, _ask: &Value) -> Result<String, String> {
        self.model.clone().unwrap()
    }
    async fn pictures(&self, _dir: &Path, _seats: &[String]) -> Result<(), String> {
        self.pictures.lock().unwrap().pop_front().unwrap()
    }
}

async fn run(s: &Script) -> (Result<(), LoopError>, usize) {
    let mut news = 0;
    let end = work(s, "1-a", |_: Box<dyn FnOnce(&mut Desk) + Send>| news += 1).await;
    (end, news)
}

fn open() -> Value {
    json!({ "state": "open", "tries": [{ "ok": true }] })
}
fn broken(why: &str) -> Value {
    json!({ "state": "open", "tries": [{ "ok": true }, { "ok": false, "broke": why }] })
}
fn pack(left: u32) -> Value {
    json!({ "do": "pictures", "token": "t", "dir": "/nowhere", "seats": ["chatgpt"], "left": left, "count": 3 })
}

#[tokio::test]
async fn it_does_each_step_and_stops_for_a_person() {
    let dir = tempfile::tempdir().unwrap();
    let reply = dir.path().join("reply.txt");
    let ask = json!({ "do": "model", "token": "t1", "reply": reply });
    let mut s = Script::new(vec![ask, open(), json!({ "do": "render", "token": "t2" }), open(), json!({ "do": "person", "token": "t3" })]);
    s.model = Some(Ok("a draft".to_owned()));
    assert_eq!(run(&s).await, (Ok(()), 2));
    assert_eq!(fs::read_to_string(reply).unwrap(), "a draft");
    // It never answers for the person: the last thing it says is `next`.
    assert_eq!(s.calls(), ["next 1-a", "give 1-a --token t1", "next 1-a", "give 1-a --token t2", "next 1-a"]);
}

#[tokio::test]
async fn a_limit_is_handed_back_as_a_try_that_did_not_count_and_ends_the_work() {
    let mut s = Script::new(vec![json!({ "do": "model", "token": "t", "reply": "/nowhere/x" }), broken("limit reached")]);
    s.model = Some(Err("limit reached".to_owned()));
    assert_eq!(run(&s).await.0, Err(LoopError::Said("limit reached".to_owned())));
    assert_eq!(s.calls()[1], "give 1-a --token t --error limit reached");
}

#[tokio::test]
async fn a_seat_that_stumbled_gets_one_more_pass_and_a_limit_none() {
    let person = json!({ "do": "person" });
    let s = Script::new(vec![pack(3), open(), person.clone()]);
    *s.pictures.lock().unwrap() = [Err("no image came back".to_owned()), Ok(())].into();
    assert_eq!(run(&s).await.0, Ok(()));

    // At a limit the pictures that were drawn are kept, and the seat's own words are what is shown.
    let s = Script::new(vec![pack(3), broken("1 of 3 pictures are drawn.")]);
    *s.pictures.lock().unwrap() = [Err("limit: 2026-12-24T09:00:00Z".to_owned())].into();
    assert_eq!(run(&s).await.0, Err(LoopError::Said("limit: 2026-12-24T09:00:00Z".to_owned())));

    // A busy slot was never tried: nothing is handed back, and the same step waits.
    let s = Script::new(vec![pack(3)]);
    *s.pictures.lock().unwrap() = [Err("busy: a picture is being made already".to_owned())].into();
    assert!(run(&s).await.0.is_err());
    assert_eq!(s.calls(), ["next 1-a"]);

    // Everything is there already: the seat is not asked.
    let s = Script::new(vec![pack(0), open(), person]);
    assert_eq!(run(&s).await.0, Ok(()));
}

#[test]
fn a_refusal_of_the_script_is_an_error_in_its_words() {
    assert_eq!(read("noise\n{\"do\":\"done\"}\n").unwrap()["do"], "done");
    assert_eq!(read("{\"error\":\"No such run\"}"), Err(LoopError::Said("No such run".to_owned())));
    assert!(read("").is_err() && read("[1]").is_err());
}

#[test]
fn a_clone_that_cannot_run_says_which_part_is_missing() {
    let dir = tempfile::tempdir().unwrap();
    assert_eq!(ready(dir.path()), Err(LoopError::OldClone));
    fs::create_dir_all(dir.path().join("scripts")).unwrap();
    fs::write(dir.path().join("scripts/loop.mjs"), "").unwrap();
    assert_eq!(ready(dir.path()), Err(LoopError::NotInstalled));
    fs::create_dir_all(dir.path().join("node_modules/vite")).unwrap();
    assert!(ready(dir.path()).is_ok());
}

#[test]
fn the_sheet_is_not_counted_as_a_drawn_page() {
    let dir = tempfile::tempdir().unwrap();
    for f in ["sheet.png", "a-01.png", "a-02.png", "pack.json"] {
        fs::write(dir.path().join(f), "").unwrap();
    }
    assert_eq!((drawn(dir.path()), drawn(&dir.path().join("none"))), (2, 0));
}

/// The app's own worker on the real clone, the person's own Claude plan and picture seat. It begins `LOOP_START`
/// (`copy night low hero ask`, `-` for none), or goes on with `LOOP_RUN`, and says what came of it. It needs a folder of its own
/// (`SAJIYAH_LOOP_DIR`), because it is a rehearsal and no person's work.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "asks real models; run by hand with SAJIYAH_LOOP_DIR and LOOP_START"]
async fn a_real_run() {
    assert!(std::env::var_os("SAJIYAH_LOOP_DIR").is_some() && root().is_some(), "give the rehearsal a folder of its own");
    let id = if let Ok(id) = std::env::var("LOOP_RUN") {
        id
    } else {
        let words = std::env::var("LOOP_START").unwrap();
        let mut args = vec!["start".to_owned()];
        for (flag, word) in ["--line", "--issue", "--band", "--hero", "--ask"].iter().zip(words.split(' ')).filter(|(_, w)| *w != "-") {
            args.extend([(*flag).to_owned(), word.to_owned()]);
        }
        let run = call(args, QUICK).await.unwrap();
        run["id"].as_str().unwrap_or_else(|| panic!("nothing began: {run}")).to_owned()
    };
    go(&id).unwrap();
    assert_eq!(go(&id), Err(LoopError::Busy), "one run at a time");
    let began = std::time::Instant::now();
    while now().doing.is_some() {
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
    let end = call(vec!["show".to_owned(), id.clone()], QUICK).await.unwrap();
    println!("{id} {} after {} s, error {:?}", end["state"], began.elapsed().as_secs(), now().error);
}
