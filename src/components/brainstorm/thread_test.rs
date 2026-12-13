use std::{
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use serde_json::{Value, json};

use super::{
    backend::Backend,
    config::{MIN_GAP, THREAD_GAP, gap_for},
    state::SeatGuard,
    thread::{append_in, is_fresh_in, list_in, load_in, valid_thread_id},
    thread_run::{Active, bind},
    thread_url::{Nav, conversation_url, nav_plan},
    types::{Rect, Seat, WebError},
};

const HOME: &str = "https://chatgpt.com/";

#[test]
fn a_thread_id_is_a_short_file_safe_word() {
    assert!(valid_thread_id("chat-1_A") && valid_thread_id(&"a".repeat(80)));
    for bad in ["", "a/b", "..", "a b", "é", &"a".repeat(81)] {
        assert!(!valid_thread_id(bad), "{bad}");
    }
}

#[test]
fn a_thread_round_trips_and_grows_by_atomic_appends() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().to_path_buf();
    assert!(is_fresh_in(&path, "t1") && load_in(&path, "t1").is_none());
    let first = append_in(&path, "t1", "chatgpt", Some("https://chatgpt.com/c/abc12345"), "  what   is\nRust? ", "A language.", 100).unwrap();
    assert_eq!(first.title, "what is Rust?");
    assert_eq!(first.turns.len(), 2);
    append_in(&path, "t1", "chatgpt", None, "and Tauri?", "A shell.", 200).unwrap();
    let t = load_in(&path, "t1").unwrap();
    assert_eq!((t.seat.as_str(), t.updated, t.turns.len()), ("chatgpt", 200, 4));
    assert_eq!(t.url.as_deref(), Some("https://chatgpt.com/c/abc12345"), "no new address keeps the old one");
    assert_eq!(t.title, "what is Rust?", "the title stays the first user turn");
    let roles: Vec<&str> = t.turns.iter().map(|x| x.role.as_str()).collect();
    assert_eq!(roles, ["user", "assistant", "user", "assistant"]);
    assert_eq!(t.turns[2].text, "and Tauri?");
    assert!(!is_fresh_in(&path, "t1"));
    let leftovers: Vec<_> = std::fs::read_dir(&path).unwrap().flatten().filter(|e| e.file_name().to_string_lossy().ends_with(".tmp")).collect();
    assert!(leftovers.is_empty(), "the temp file was renamed away");
}

#[test]
fn a_title_is_cut_to_eighty_characters_and_the_list_is_newest_first() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path();
    append_in(p, "old", "chatgpt", None, &"é".repeat(120), "a", 10).unwrap();
    append_in(p, "new", "gemini", None, "hi", "a", 20).unwrap();
    std::fs::write(p.join("junk.json"), "not json").unwrap();
    std::fs::write(p.join("notes.txt"), "x").unwrap();
    let rows = list_in(p);
    assert_eq!(rows.iter().map(|r| r.id.as_str()).collect::<Vec<_>>(), ["new", "old"]);
    assert_eq!(rows[1].title.chars().count(), 80);
    assert_eq!((rows[0].seat.as_str(), rows[0].turns), ("gemini", 2));
    assert_eq!(list_in(&p.join("missing")).len(), 0);
}

#[test]
fn a_conversation_address_is_https_on_the_seats_own_host_and_not_home() {
    let ok = |u: &str| conversation_url("chatgpt", u, HOME);
    assert_eq!(ok("https://chatgpt.com/c/68a1b2c3-d4e5?model=x#frag").as_deref(), Some("https://chatgpt.com/c/68a1b2c3-d4e5"));
    assert_eq!(ok("https://chatgpt.com/g/g-abc/c/68a1b2c3").as_deref(), Some("https://chatgpt.com/g/g-abc/c/68a1b2c3"));
    for bad in [
        "https://chatgpt.com/",
        "https://chatgpt.com",
        "https://chatgpt.com/?model=auto",
        "https://chatgpt.com/gpts",
        "https://chatgpt.com/c/",
        "https://evil.example/c/68a1b2c3",
        "https://chatgpt.com.evil.example/c/68a1b2c3",
        "http://chatgpt.com/c/68a1b2c3",
        "https://user:pw@chatgpt.com/c/68a1b2c3",
        "about:blank",
        "javascript:alert(1)",
        "not a url",
    ] {
        assert_eq!(ok(bad), None, "{bad}");
    }
    let deepseek = |u: &str| conversation_url("deepseek", u, "https://chat.deepseek.com/");
    assert_eq!(deepseek("https://chat.deepseek.com/a/chat/s/xyz").as_deref(), Some("https://chat.deepseek.com/a/chat/s/xyz"));
    assert_eq!(deepseek("https://chat.deepseek.com/"), None);
    assert_eq!(deepseek("https://other.deepseek.com/a/chat/s/xyz"), None);
}

#[test]
fn a_new_thread_goes_home_and_a_continued_one_goes_to_its_conversation() {
    let conv = "https://chatgpt.com/c/68a1b2c3";
    assert_eq!(nav_plan(None, HOME, Some("https://chatgpt.com/")), Nav::Stay, "a new thread on a blank chat");
    assert_eq!(nav_plan(None, HOME, Some("https://chatgpt.com/?model=auto")), Nav::Stay);
    assert_eq!(nav_plan(None, HOME, Some(conv)), Nav::Go(HOME.into()), "another thread's conversation is on screen");
    assert_eq!(nav_plan(Some(conv), HOME, Some(conv)), Nav::Stay, "already there");
    assert_eq!(nav_plan(Some(conv), HOME, Some("https://chatgpt.com/c/68a1b2c3/?x=1#y")), Nav::Stay);
    assert_eq!(nav_plan(Some(conv), HOME, Some(HOME)), Nav::Go(conv.into()));
    assert_eq!(nav_plan(Some(conv), HOME, None), Nav::Go(conv.into()), "an unreadable page is sent there");
    assert_eq!(nav_plan(None, HOME, None), Nav::Go(HOME.into()));
}

#[test]
fn a_threaded_ask_waits_ten_seconds_and_any_other_forty_five() {
    assert_eq!((THREAD_GAP, MIN_GAP), (Duration::from_secs(10), Duration::from_secs(45)));
    assert_eq!((gap_for(true), gap_for(false)), (THREAD_GAP, MIN_GAP));
    let (id, now) = ("gatet", Instant::now());
    let first = SeatGuard::take_with(id, now, gap_for(true)).unwrap();
    super::state::state().seats.entry(id.to_owned()).or_default().last_start = Some(now);
    drop(first);
    let threaded = SeatGuard::take_with(id, now + Duration::from_secs(4), gap_for(true)).unwrap();
    assert_eq!(threaded.wait, Duration::from_secs(6));
    drop(threaded);
    let plain = SeatGuard::take_with(id, now + Duration::from_secs(4), gap_for(false)).unwrap();
    assert_eq!(plain.wait, Duration::from_secs(41));
}

/// A page that reports an address, and records where it was sent.
struct Page {
    url: Mutex<String>,
    went: Mutex<Vec<String>>,
}

impl Backend for Page {
    fn seat_exists(&self, _id: &str) -> bool {
        true
    }
    fn create_seat(&self, _s: &Seat, _i: &str, _r: Rect, _v: bool) -> Result<(), WebError> {
        Ok(())
    }
    fn place_seat_behind(&self, _id: &str, _rect: Rect) -> Result<(), WebError> {
        Ok(())
    }

    fn main_window(&self, _show: bool) -> (bool, bool) {
        (true, false)
    }

    fn place_seat(&self, _id: &str, _r: Rect, _f: bool) -> Result<(), WebError> {
        Ok(())
    }
    fn hide_seat(&self, _id: &str) -> Result<(), WebError> {
        Ok(())
    }
    fn hide_all_seats(&self) {}
    fn close_seat(&self, _id: &str) {}
    fn eval_seat(&self, _id: &str, _js: String, done: Box<dyn Fn(String) + Send>) -> Result<(), WebError> {
        let v: Value = json!({"adapter": true, "ready": true, "needsLogin": false, "busy": false, "url": *self.url.lock().unwrap(), "answer": "", "job": null});
        done(serde_json::to_string(&v.to_string()).unwrap());
        Ok(())
    }
    fn navigate_seat(&self, _id: &str, url: &str) -> Result<(), WebError> {
        self.went.lock().unwrap().push(url.to_owned());
        *self.url.lock().unwrap() = url.to_owned();
        Ok(())
    }
}

fn run_bind(at: &str, stored: Option<&str>) -> Vec<String> {
    let page = Arc::new(Page { url: Mutex::new(at.to_owned()), went: Mutex::new(Vec::new()) });
    let seat = Seat { id: "chatgpt".into(), name: "ChatGPT".into(), url: HOME.into() };
    let active = Active { id: "t".into(), said: "hi".into(), url: stored.map(str::to_owned) };
    let rt = tokio::runtime::Builder::new_current_thread().enable_time().build().unwrap();
    rt.block_on(bind(page.as_ref(), &seat, "", &active)).unwrap();
    let went = page.went.lock().unwrap();
    went.clone()
}

#[test]
fn binding_navigates_only_when_the_seat_is_elsewhere() {
    let conv = "https://chatgpt.com/c/68a1b2c3";
    assert!(run_bind(HOME, None).is_empty(), "a new thread on a blank chat stays");
    assert_eq!(run_bind(conv, None), [HOME], "a new thread leaves another conversation");
    assert_eq!(run_bind(conv, Some(conv)).len(), 0);
    assert_eq!(run_bind(HOME, Some(conv)), [conv]);
}
