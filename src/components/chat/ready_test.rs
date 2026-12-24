use std::fs;

#[cfg(unix)]
use std::{
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

use crate::driver::{self, DriverKind, Event, Unavailable};

use super::check::{apply_signin_in, hermes_provider, parse_claude, parse_codex, parse_hermes, parse_opencode};
#[cfg(unix)]
use super::check::{check_due, probe};
use super::clock::parse_until;
use super::rows::{add_runner_limits, blocked_in, blocked_target_in, image_rows_in, rows_in};
use super::store::{agent_target, read_in, set_in};
use super::types::{Ready, Reason, State};
use super::watch::{Watch, classify_text};
use crate::driver::stderr_error;

fn dir() -> tempfile::TempDir {
    tempfile::tempdir().unwrap()
}

const NOW: u64 = 1_800_000_000;

fn row<'a>(rows: &'a [Ready], target: &str) -> &'a Ready {
    rows.iter().find(|r| r.target == target).unwrap()
}

// ----------------------------------------------------------------------------- the file

#[test]
fn an_iso_time_is_read_with_its_zone() {
    assert_eq!(parse_until("1970-01-02T00:00:00Z"), Some(86_400));
    assert_eq!(parse_until("2026-12-08T21:00:00+03:00"), parse_until("2026-12-08T18:00:00Z"));
    assert_eq!(parse_until("2026-12-08T18:00:00.250Z"), parse_until("2026-12-08T18:00:00Z"));
    assert_eq!(parse_until("2026-12-08T10:00:00-08:00"), parse_until("2026-12-08T18:00:00Z"));
    assert_eq!(parse_until("2000-03-01T00:00:00Z"), Some(951_868_800));
    for bad in ["", "9pm (Asia/Riyadh)", "2026-13-08T18:00:00Z", "2026-12-08", "tomorrow"] {
        assert_eq!(parse_until(bad), None, "{bad}");
    }
}

#[test]
fn states_are_stored_by_target_and_only_a_change_writes() {
    let d = dir();
    assert!(set_in(d.path(), "agent:codex", State::Login, None, NOW));
    assert!(!set_in(d.path(), "agent:codex", State::Login, None, NOW + 5), "the same state is not a change");
    assert!(set_in(d.path(), "agent:codex", State::Ready, None, NOW + 10));
    assert!(set_in(d.path(), "seat:chatgpt", State::Limit, Some("9pm"), NOW));
    let all = read_in(d.path());
    assert_eq!(all["agent:codex"].state, State::Ready);
    assert_eq!(all["seat:chatgpt"].until.as_deref(), Some("9pm"));
    // Targets that are not an agent or a seat are ignored.
    for bad in ["agent:grok", "web:chatgpt", "chatgpt", "seat:Bad Id", "agent:", ""] {
        assert!(!set_in(d.path(), bad, State::Login, None, NOW), "{bad}");
    }
    assert_eq!(read_in(d.path()).len(), 2);
    // A damaged file reads as empty and is replaced by the next write.
    fs::write(d.path().join("ready.json"), "{ nope").unwrap();
    assert!(read_in(d.path()).is_empty());
    assert!(set_in(d.path(), "agent:claude", State::Login, None, NOW));
    assert_eq!(read_in(d.path()).len(), 1);
}

#[test]
fn the_file_holds_target_state_and_time_only_and_is_owner_only() {
    let d = dir();
    assert!(set_in(d.path(), "agent:claude", State::Limit, Some("2026-12-08T21:00:00Z"), NOW));
    let text = fs::read_to_string(d.path().join("ready.json")).unwrap();
    let v: serde_json::Value = serde_json::from_str(&text).unwrap();
    let entry = v["agent:claude"].as_object().unwrap();
    let mut keys: Vec<_> = entry.keys().map(String::as_str).collect();
    keys.sort_unstable();
    assert_eq!(keys, ["at", "state", "until", "until_at"]);
    assert_eq!(v.as_object().unwrap().len(), 1);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt as _;
        assert_eq!(fs::metadata(d.path().join("ready.json")).unwrap().permissions().mode() & 0o777, 0o600);
    }
}

#[test]
fn a_limit_ends_at_its_time_or_after_an_hour() {
    let d = dir();
    assert!(set_in(d.path(), "seat:gemini", State::Limit, Some("later today"), NOW));
    let rows = |at| rows_in(d.path(), d.path(), &[], &["gemini".to_owned()], at);
    assert_eq!(row(&rows(NOW + 3599), "seat:gemini").reason, Some(Reason::Limit));
    assert_eq!(row(&rows(NOW + 3599), "seat:gemini").until.as_deref(), Some("later today"));
    assert!(row(&rows(NOW + 3600), "seat:gemini").ready, "an hour with no end named");
    // A named end wins over the hour.
    let until = "2026-12-08T21:00:00Z";
    let end = parse_until(until).unwrap();
    assert!(set_in(d.path(), "seat:gemini", State::Limit, Some(until), end - 10_000));
    assert!(!row(&rows(end - 1), "seat:gemini").ready);
    assert!(row(&rows(end), "seat:gemini").ready);
    // The same limit hit again after it ended is a new one.
    assert!(set_in(d.path(), "seat:gemini", State::Limit, Some(until), end + 1));
    assert_eq!(read_in(d.path())["seat:gemini"].at, end + 1);
}

// ----------------------------------------------------------------------------- the rows

#[test]
fn every_agent_has_a_row_and_an_agent_that_is_not_installed_is_missing() {
    let d = dir();
    let rows = rows_in(d.path(), d.path(), &[DriverKind::Claude, DriverKind::Codex], &[], NOW);
    let names: Vec<_> = rows.iter().map(|r| r.target.as_str()).collect();
    assert_eq!(names, ["agent:claude", "agent:codex", "agent:opencode", "agent:agy", "agent:hermes", "agent:free"]);
    assert!(row(&rows, "agent:claude").ready && row(&rows, "agent:claude").reason.is_none(), "installed, nothing known: ready");
    let hermes = row(&rows, "agent:hermes");
    assert_eq!((hermes.ready, hermes.reason), (false, Some(Reason::Missing)));
    assert_eq!(agent_target(DriverKind::Free), "agent:free");
}

#[test]
fn stored_states_show_as_their_reason_and_a_missing_agent_stays_missing() {
    let d = dir();
    set_in(d.path(), "agent:codex", State::Login, None, NOW);
    set_in(d.path(), "agent:claude", State::Limit, Some("9pm (Asia/Riyadh)"), NOW);
    set_in(d.path(), "agent:agy", State::Restricted, None, NOW);
    set_in(d.path(), "agent:hermes", State::Login, None, NOW);
    let installed = [DriverKind::Claude, DriverKind::Codex, DriverKind::Agy];
    let rows = rows_in(d.path(), d.path(), &installed, &[], NOW + 60);
    assert_eq!(row(&rows, "agent:codex").reason, Some(Reason::Login));
    let claude = row(&rows, "agent:claude");
    assert_eq!((claude.ready, claude.reason, claude.until.as_deref()), (false, Some(Reason::Limit), Some("9pm (Asia/Riyadh)")));
    assert_eq!(row(&rows, "agent:agy").reason, Some(Reason::Restricted));
    assert_eq!(row(&rows, "agent:hermes").reason, Some(Reason::Missing));
}

#[test]
fn a_seat_is_ready_by_its_account_file_or_its_last_run_and_unknown_before() {
    let d = dir();
    let seats = d.path().join("seats");
    let ids = ["chatgpt", "gemini", "glm", "kimi"].map(str::to_owned).to_vec();
    // signedIn true / false in the app's own account files.
    crate::brainstorm::seats::update(&seats, "chatgpt", |_| crate::brainstorm::seats::SeatCache { signed_in: true, ..Default::default() }).unwrap();
    crate::brainstorm::seats::update(&seats, "gemini", |_| crate::brainstorm::seats::SeatCache { signed_in: false, ..Default::default() }).unwrap();
    // glm answered in the app; kimi was never checked.
    set_in(d.path(), "seat:glm", State::Ready, None, NOW);
    let rows = rows_in(d.path(), &seats, &[], &ids, NOW);
    assert!(row(&rows, "seat:chatgpt").ready);
    assert_eq!(row(&rows, "seat:gemini").reason, Some(Reason::Login));
    assert!(row(&rows, "seat:glm").ready);
    let kimi = row(&rows, "seat:kimi");
    assert_eq!((kimi.ready, kimi.reason, kimi.until.clone()), (false, Some(Reason::Unknown), None));
    // A run that hit the limit wins over a signed-in file; a login wall wins too.
    set_in(d.path(), "seat:chatgpt", State::Limit, Some("tomorrow"), NOW);
    set_in(d.path(), "seat:glm", State::Login, None, NOW + 1);
    let rows = rows_in(d.path(), &seats, &[], &ids, NOW + 2);
    assert_eq!(row(&rows, "seat:chatgpt").reason, Some(Reason::Limit));
    assert_eq!(row(&rows, "seat:glm").reason, Some(Reason::Login));
    // Signing in (the page reports it, or the account file does) makes it appear at once.
    assert!(apply_signin_in(d.path(), "seat:glm", Some(true), NOW + 3));
    assert!(row(&rows_in(d.path(), &seats, &[], &ids, NOW + 4), "seat:glm").ready);
}

#[test]
fn a_sign_in_answer_clears_a_login_but_never_a_limit() {
    let d = dir();
    let t = "agent:codex";
    assert!(apply_signin_in(d.path(), t, Some(false), NOW));
    assert_eq!(read_in(d.path())[t].state, State::Login);
    assert!(apply_signin_in(d.path(), t, Some(true), NOW + 1));
    assert_eq!(read_in(d.path())[t].state, State::Ready);
    set_in(d.path(), t, State::Limit, Some("9pm"), NOW + 2);
    assert!(!apply_signin_in(d.path(), t, Some(true), NOW + 3), "signed in says nothing about the limit");
    assert_eq!(read_in(d.path())[t].state, State::Limit);
    assert!(apply_signin_in(d.path(), t, Some(false), NOW + 4), "signed out does");
    set_in(d.path(), "agent:agy", State::Restricted, None, NOW);
    assert!(!apply_signin_in(d.path(), "agent:agy", Some(true), NOW + 1));
    // No answer keeps the last state; with none, nothing is written.
    assert!(!apply_signin_in(d.path(), "agent:opencode", None, NOW));
    assert!(!read_in(d.path()).contains_key("agent:opencode"));
}

#[test]
fn the_bus_refuses_an_agent_that_is_signed_out_or_at_its_limit() {
    let d = dir();
    assert_eq!(blocked_in(d.path(), DriverKind::Codex, "Codex", NOW), None);
    set_in(d.path(), "agent:codex", State::Login, None, NOW);
    assert_eq!(blocked_in(d.path(), DriverKind::Codex, "Codex", NOW).as_deref(), Some("login: Codex needs a sign-in"));
    set_in(d.path(), "agent:codex", State::Limit, Some("9pm"), NOW);
    let why = blocked_in(d.path(), DriverKind::Codex, "Codex", NOW + 10).unwrap();
    assert!(why.starts_with("limit: Codex") && why.contains("9pm"), "{why}");
    assert_eq!(blocked_in(d.path(), DriverKind::Codex, "Codex", NOW + 4000), None, "the limit ended");
    set_in(d.path(), "agent:agy", State::Restricted, None, NOW);
    assert!(blocked_in(d.path(), DriverKind::Agy, "Antigravity", NOW).unwrap().starts_with("login: "));
}

// ----------------------------------------------------------------------------- what a run says

#[test]
fn run_errors_are_read_as_states() {
    use State::{Limit, Login, Restricted};
    let case = |text: &str| classify_text(text);
    assert_eq!(case("Not logged in · Please run /login"), Some((Login, None)));
    assert_eq!(case("Invalid API key · Please run /login"), Some((Login, None)));
    assert_eq!(case("Credit balance is too low"), Some((Login, None)));
    assert_eq!(case("You've hit your limit · resets 9pm (Asia/Riyadh)"), Some((Limit, Some("9pm (Asia/Riyadh)".to_owned()))));
    assert_eq!(case("usage limit reached"), Some((Limit, None)));
    // Antigravity.
    assert_eq!(case("Verify your account to continue using Antigravity"), Some((Restricted, None)));
    assert_eq!(case("This account is not eligible for the service"), Some((Restricted, None)));
    // Hermes (its stderr's last line).
    assert_eq!(case("No access token found for provider nous"), Some((Login, None)));
    // A seat's own words.
    assert_eq!(case("login: ChatGPT needs you to sign in: open Brainstorm"), Some((Login, None)));
    assert_eq!(case("limit: You've reached the free limit, try again at 9pm"), Some((Limit, Some("You've reached the free limit, try again at 9pm".to_owned()))));
    assert_eq!(case("limit:"), Some((Limit, None)));
    // Anything else is no news.
    for other in ["", "the build failed", "ChatGPT did not finish in 180 s", "Error: ECONNRESET"] {
        assert_eq!(case(other), None, "{other}");
    }
    assert_eq!(driver::classify_unavailable("Verify your account"), Some(Unavailable::Restricted));
}

fn done(ok: bool, result: Option<&str>) -> Event {
    Event::Done { session: None, ok, result: result.map(str::to_owned) }
}

#[test]
fn a_run_ends_in_the_state_its_last_event_names() {
    let verdict = |events: &[Event]| {
        let mut w = Watch::default();
        for e in events {
            w.see(e);
        }
        w.verdict()
    };
    assert_eq!(verdict(&[]), None);
    assert_eq!(verdict(&[Event::Text { text: "hi".into() }, done(true, Some("hi"))]), Some((State::Ready, None)));
    assert_eq!(verdict(&[done(false, Some("Session expired. Please run /login"))]), Some((State::Login, None)));
    assert_eq!(verdict(&[Event::Error { message: "You've hit your limit · resets 9pm".into() }]), Some((State::Limit, Some("9pm".into()))));
    assert_eq!(verdict(&[Event::Error { message: "No access token found".into() }, done(false, None)]), Some((State::Login, None)));
    assert_eq!(verdict(&[done(false, Some("the tests failed"))]), None, "an ordinary failure changes nothing");
    assert_eq!(verdict(&[done(false, None)]), None);
    assert_eq!(verdict(&[Event::Error { message: "Verify your account".into() }]), Some((State::Restricted, None)));
    // The seat's reply: an `error` event the seat run wrote.
    assert_eq!(verdict(&[Event::Error { message: "login: Kimi signed you out: open Brainstorm, Kimi, and sign in".into() }]), Some((State::Login, None)));
    // A later answer wins over an earlier error.
    assert_eq!(verdict(&[Event::Error { message: "Not logged in".into() }, done(true, Some("ok"))]), Some((State::Ready, None)));
}

#[test]
fn a_successful_answer_clears_a_limit_in_the_store() {
    let d = dir();
    set_in(d.path(), "agent:claude", State::Limit, Some("9pm"), NOW);
    let mut w = Watch::default();
    w.see(&done(true, Some("here")));
    let (state, until) = w.verdict().unwrap();
    assert!(set_in(d.path(), "agent:claude", state, until.as_deref(), NOW + 5));
    assert_eq!(read_in(d.path())["agent:claude"].state, State::Ready);
    assert!(rows_in(d.path(), d.path(), &[DriverKind::Claude], &[], NOW + 6)[0].ready);
}

#[test]
fn the_last_stderr_line_is_the_error_and_credentials_are_taken_out() {
    assert_eq!(stderr_error(""), None);
    assert_eq!(stderr_error("\n  \n"), None);
    assert_eq!(stderr_error("warming up\nNo access token found for provider nous\n\n").as_deref(), Some("No access token found for provider nous"));
    let leaked = stderr_error("failed: api_key=sk-live-0123456789abcdef0123456789abcdef").unwrap();
    assert!(!leaked.contains("0123456789abcdef"), "{leaked}");
    assert!(stderr_error(&"x".repeat(2000)).unwrap().chars().count() <= 400);
}

// ----------------------------------------------------------------------------- the checks

#[test]
fn the_checks_read_what_each_cli_prints() {
    assert_eq!(parse_claude("{\n  \"loggedIn\": true,\n  \"authMethod\": \"claude.ai\"\n}\n"), Some(true));
    assert_eq!(parse_claude("{\"loggedIn\": false}"), Some(false));
    assert_eq!(parse_claude("warning: update available\n{\"loggedIn\": true}"), Some(true));
    assert_eq!(parse_claude("error: unknown command 'auth'"), None);
    assert_eq!(parse_claude("{\"other\": 1}"), None);
    assert_eq!(parse_codex("Logged in using ChatGPT\n"), Some(true));
    assert_eq!(parse_codex("Not logged in\n"), Some(false));
    assert_eq!(parse_codex("Error loading configuration"), None);
    assert_eq!(parse_hermes("nous: logged in\n"), Some(true));
    assert_eq!(parse_hermes("nosuchprovider: logged out\n"), Some(false));
    assert_eq!(parse_hermes("usage: hermes auth status"), None);
    assert_eq!(parse_opencode("cloudflare-workers-ai/@cf/google/gemma\nopenai/gpt-5\n", Some(0)), Some(true));
    assert_eq!(parse_opencode("", Some(0)), Some(false));
    assert_eq!(parse_opencode("boom", Some(1)), None);
}

#[test]
fn hermes_names_its_provider_under_model() {
    let config = "model:\n  default: meituan/longcat-2.5:free\n  provider: nous # the account\n  base_url: https://x\nagent:\n  provider: other\n";
    assert_eq!(hermes_provider(config).as_deref(), Some("nous"));
    assert_eq!(hermes_provider("model:\n  provider: \"open-router\"\n").as_deref(), Some("open-router"));
    assert_eq!(hermes_provider("agent:\n  provider: other\n"), None);
    assert_eq!(hermes_provider("model:\n  default: x\n"), None);
    assert_eq!(hermes_provider("model:\n  provider: a b;rm\n"), None, "only a plain word is passed on");
    assert_eq!(hermes_provider(""), None);
}

#[cfg(unix)]
mod fake {
    use std::os::unix::fs::PermissionsExt as _;

    use super::*;

    /// A script that stands for an agent's CLI: prints `out` on stdout, `err` on stderr, exits `code`, and logs its arguments.
    fn script(dir: &Path, name: &str, out: &str, err: &str, code: i32) -> PathBuf {
        let bin = dir.join(name);
        let body = format!("#!/bin/sh\necho \"$@\" >> \"$0.log\"\nprintf '%s' '{out}'\nprintf '%s' '{err}' >&2\nexit {code}\n");
        fs::write(&bin, body).unwrap();
        fs::set_permissions(&bin, fs::Permissions::from_mode(0o755)).unwrap();
        bin
    }

    fn args_of(bin: &Path) -> Vec<String> {
        fs::read_to_string(format!("{}.log", bin.display())).unwrap_or_default().lines().map(str::to_owned).collect()
    }

    const LIMIT: Duration = Duration::from_secs(5);

    #[test]
    fn each_agent_is_asked_its_own_cheap_question() {
        let t = dir();
        let home = fs::canonicalize(t.path()).unwrap();
        let claude = script(&home, "claude", "{\"loggedIn\": false}", "", 1);
        assert_eq!(probe(DriverKind::Claude, &claude, &home, LIMIT), Some(false));
        assert_eq!(args_of(&claude), ["auth status"]);

        let codex = script(&home, "codex", "Logged in using ChatGPT", "", 0);
        assert_eq!(probe(DriverKind::Codex, &codex, &home, LIMIT), Some(true));
        assert_eq!(args_of(&codex), ["login status"]);
        // Codex writes its status to stderr too.
        let codex2 = script(&home, "codex2", "", "Not logged in", 1);
        assert_eq!(probe(DriverKind::Codex, &codex2, &home, LIMIT), Some(false));

        let opencode = script(&home, "opencode", "openai/gpt-5\n", "", 0);
        assert_eq!(probe(DriverKind::Opencode, &opencode, &home, LIMIT), Some(true));
        assert_eq!(args_of(&opencode), ["models"]);

        // Hermes: asked about the provider config.yaml names; with no config there is nothing to ask.
        let hermes = script(&home, "hermes", "nous: logged out", "", 0);
        assert_eq!(probe(DriverKind::Hermes, &hermes, &home, LIMIT), None);
        fs::create_dir_all(home.join(".hermes")).unwrap();
        fs::write(home.join(".hermes/config.yaml"), "model:\n  provider: nous\n").unwrap();
        assert_eq!(probe(DriverKind::Hermes, &hermes, &home, LIMIT), Some(false));
        assert_eq!(args_of(&hermes), ["auth status nous"]);

        // No cheap check: Antigravity and the free lane are never run.
        let agy = script(&home, "agy", "x", "", 0);
        assert_eq!(probe(DriverKind::Agy, &agy, &home, LIMIT), None);
        assert_eq!(probe(DriverKind::Free, &agy, &home, LIMIT), None);
        assert_eq!(args_of(&agy), Vec::<String>::new());
    }

    #[test]
    fn a_check_that_times_out_or_cannot_be_understood_gives_no_answer() {
        let t = dir();
        let home = fs::canonicalize(t.path()).unwrap();
        let slow = home.join("claude");
        fs::write(&slow, "#!/bin/sh\nexec sleep 30\n").unwrap();
        fs::set_permissions(&slow, fs::Permissions::from_mode(0o755)).unwrap();
        let started = Instant::now();
        assert_eq!(probe(DriverKind::Claude, &slow, &home, Duration::from_millis(300)), None);
        assert!(started.elapsed() < Duration::from_secs(5));
        let odd = script(&home, "codex", "something else entirely", "", 3);
        assert_eq!(probe(DriverKind::Codex, &odd, &home, LIMIT), None);
        assert_eq!(probe(DriverKind::Codex, Path::new("/definitely/not/here"), &home, LIMIT), None);
        // With no answer the stored state stands, and with none stored the agent counts as ready.
        let d = dir();
        assert!(!apply_signin_in(d.path(), "agent:codex", None, NOW));
        assert!(rows_in(d.path(), d.path(), &[DriverKind::Codex], &[], NOW)[1].ready);
        set_in(d.path(), "agent:codex", State::Login, None, NOW);
        assert!(!apply_signin_in(d.path(), "agent:codex", None, NOW + 1));
        assert_eq!(rows_in(d.path(), d.path(), &[DriverKind::Codex], &[], NOW + 2)[1].reason, Some(Reason::Login));
    }

    #[test]
    fn a_check_is_made_once_in_ten_minutes_unless_fresh() {
        let t0 = Instant::now();
        assert!(check_due(DriverKind::Opencode, false, t0));
        assert!(!check_due(DriverKind::Opencode, false, t0 + Duration::from_secs(599)));
        assert!(check_due(DriverKind::Opencode, true, t0 + Duration::from_mins(10)), "fresh skips the cache");
        assert!(!check_due(DriverKind::Opencode, false, t0 + Duration::from_secs(700)));
        assert!(check_due(DriverKind::Opencode, false, t0 + Duration::from_secs(1300)));
    }
}

#[test]
fn a_picture_seat_has_its_own_state_and_comes_back_by_itself() {
    let d = tempfile::tempdir().unwrap();
    let ready = |id: &str, at: u64| image_rows_in(d.path(), at).into_iter().find(|r| r.target == format!("image:{id}")).unwrap();
    assert!(ready("chatgpt", NOW).ready && ready("gemini", NOW).ready);
    // The app's own seat being signed out says nothing about the Chrome that draws.
    assert!(set_in(d.path(), "seat:chatgpt", State::Login, None, NOW));
    assert!(ready("chatgpt", NOW).ready);
    let (state, _) = classify_text("login: chatgpt needs a sign-in in the vault Chrome").unwrap();
    assert!(set_in(d.path(), "image:chatgpt", state, None, NOW));
    assert_eq!(ready("chatgpt", NOW + 60).reason, Some(Reason::Login));
    assert!(blocked_target_in(d.path(), "image:chatgpt", "ChatGPT", NOW + 60).unwrap().starts_with("login: ChatGPT"));
    assert!(ready("chatgpt", NOW + 3600).ready);
    let (state, _) = classify_text("Google has restricted Gemini on this account (see myaccount.google.com)").unwrap();
    assert_eq!(state, State::Restricted);
    assert!(set_in(d.path(), "image:gemini", state, None, NOW));
    assert_eq!(ready("gemini", NOW + 6 * 86_400).reason, Some(Reason::Restricted));
    assert!(ready("gemini", NOW + 7 * 86_400).ready);
    assert!(!set_in(d.path(), "image:other", State::Login, None, NOW));
}

#[test]
fn an_agent_with_no_check_is_tried_again_after_its_wait_and_a_checked_one_is_not() {
    let d = tempfile::tempdir().unwrap();
    let agy = agent_target(DriverKind::Agy);
    for (state, days) in [(State::Restricted, 7), (State::Login, 1)] {
        set_in(d.path(), &agy, state, None, NOW);
        assert!(blocked_in(d.path(), DriverKind::Agy, "Antigravity", NOW + days * 86_400 - 1).is_some());
        assert!(blocked_in(d.path(), DriverKind::Agy, "Antigravity", NOW + days * 86_400).is_none());
    }
    set_in(d.path(), &agent_target(DriverKind::Codex), State::Login, None, NOW);
    assert!(blocked_in(d.path(), DriverKind::Codex, "Codex", NOW + 30 * 86_400).is_some());
}

#[test]
fn a_limit_the_picture_runner_met_shows_until_it_ends() {
    let d = tempfile::tempdir().unwrap();
    let text = r#"{"gemini": {"limitedUntil": null}, "chatgpt": {"limitedUntil": "2026-12-25T04:42:00.000Z"}}"#;
    let end = parse_until("2026-12-25T04:42:00.000Z").unwrap();
    let rows = |now: u64, text: &str| {
        let mut rows = image_rows_in(d.path(), now);
        add_runner_limits(&mut rows, text, now);
        rows.into_iter().map(|r| (r.target, r.reason)).collect::<Vec<_>>()
    };
    let limited = |now: u64, text: &str| rows(now, text).into_iter().filter(|(_, why)| why.is_some()).collect::<Vec<_>>();
    assert_eq!(limited(end - 60, text), [("image:chatgpt".to_owned(), Some(Reason::Limit))]);
    assert!(limited(end, text).is_empty(), "it comes back by itself");
    assert!(limited(end - 60, "").is_empty(), "no file, nothing known");
}
