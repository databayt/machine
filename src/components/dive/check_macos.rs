//! `Kun --dive-check`: the questions about this Mac that decide the design, answered on a signed build with a person at
//! the keyboard. Start it with `open -g -n -W -a Kun --args --dive-check`: from a terminal macOS would answer for the
//! terminal's permissions and not for Kun's, and without `-g` Kun itself would be in front. It shows one panel, asks for two key presses, moves nothing, types nothing
//! and reads no text from the screen. The result goes to `dive-check.txt` in Kun's folder.

use std::{
    fmt::Write as _,
    sync::mpsc::{Receiver, RecvTimeoutError},
    time::{Duration, Instant},
};

use objc2::MainThreadMarker;
use objc2_app_kit::{NSApplication, NSApplicationActivationPolicy};
use objc2_foundation::{NSDate, NSRunLoop};

use super::{
    pill_macos::{Fill, Pill},
    words::View,
    takeover::{Signal, Takeover},
    tap_macos::{self, Heard},
};
use crate::computer::desk;

/// How long the person has for each key.
const PATIENCE: Duration = Duration::from_secs(40);

#[derive(Default)]
struct Report {
    text: String,
    failed: usize,
}

impl Report {
    fn add(&mut self, name: &str, result: Result<String, String>) {
        let (mark, note) = match result {
            Ok(n) => ("PASS", n),
            Err(n) => {
                self.failed += 1;
                ("FAIL", n)
            }
        };
        let _ = writeln!(self.text, "{mark}  {name}{}{note}", if note.is_empty() { "" } else { ": " });
    }
}

fn yes(ok: bool, or: &str) -> Result<String, String> {
    if ok { Ok(String::new()) } else { Err(or.to_owned()) }
}

/// Lets the panel draw.
fn draw(time: Duration) {
    NSRunLoop::currentRunLoop().runUntilDate(&NSDate::dateWithTimeIntervalSinceNow(time.as_secs_f64()));
}

/// Waits for a signal, with the panel alive.
fn wait_for(want: &[Signal], heard: &Receiver<Heard>) -> Result<String, String> {
    let (start, mut takeover, mut want) = (Instant::now(), Takeover::default(), want.iter());
    let mut next = want.next();
    while let Some(now_wanted) = next {
        if start.elapsed() > PATIENCE {
            return Err(format!("nothing came in {} s", PATIENCE.as_secs()));
        }
        draw(Duration::from_millis(5));
        let signal = match heard.recv_timeout(Duration::from_millis(5)) {
            Ok((_, true)) => None,
            Ok((input, false)) => takeover.see(input, start.elapsed()),
            Err(RecvTimeoutError::Timeout) => takeover.tick(start.elapsed()),
            Err(RecvTimeoutError::Disconnected) => return Err("the listener ended".to_owned()),
        };
        if signal == Some(Signal::Lost) {
            return Err("macOS switched the listener off".to_owned());
        }
        if signal.as_ref() == Some(now_wanted) {
            next = want.next();
        }
    }
    Ok(String::new())
}

/// Kun's own event comes back with Kun's mark: a move of the pointer to where it is.
fn own_event(heard: &Receiver<Heard>) -> Result<String, String> {
    while heard.try_recv().is_ok() {}
    desk::nudge()?;
    let until = Instant::now() + Duration::from_secs(2);
    while Instant::now() < until {
        match heard.recv_timeout(Duration::from_millis(50)) {
            Ok((_, true)) => return Ok(String::new()),
            Ok(_) | Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
    Err("Kun's own event did not come back marked".to_owned())
}

fn checks(mtm: MainThreadMarker, r: &mut Report) {
    let p = desk::permissions();
    let listens = tap_macos::allowed();
    r.add("Accessibility", yes(p.accessibility, "off for Kun"));
    r.add("Screen Recording", yes(p.screen_recording, "off for Kun"));
    r.add("Input Monitoring", yes(listens, "off for Kun"));
    if !(p.accessibility && p.screen_recording && listens) {
        desk::ask_permissions();
        let _ = writeln!(r.text, "\nTurn Kun on for each FAIL in System Settings > Privacy & Security, then run this again. Nothing else was checked.");
        draw(Duration::from_secs(1));
        return;
    }
    let before = desk::front();
    let pill = Pill::new(mtm, Fill::Test, Box::new(|_| ()));
    let say = |text: &str| pill.draw(Some(&View { text: text.to_owned(), yes: None, no: None, rtl: false }));
    say("Kun is checking this Mac…");
    draw(Duration::from_millis(800));
    let after = desk::front();
    let focus = match &before {
        None | Some((_, true)) => Err("Kun was already in front, so this says nothing; start it with open -g".to_owned()),
        Some(_) => yes(before == after, "the app in front changed"),
    };
    r.add("the pill does not take the focus", focus);
    // Seen once when it is not left out: else a test that cannot see the panel at all would pass.
    let left_out = desk::shows_magenta(false).and_then(|seen| yes(seen, "the panel is not on the screen, so this says nothing")).and_then(|_| desk::shows_magenta(true)).and_then(|seen| yes(!seen, "it is in the picture"));
    r.add("Kun's own screenshots leave the pill out", left_out);
    let heard = match tap_macos::listen() {
        Ok(h) => h,
        Err(e) => return r.add("the listener starts", Err(e)),
    };
    r.add("the listener starts", Ok(String::new()));
    r.add("Kun knows its own events", own_event(&heard));
    say("Hold the fn key for a second, then let go.");
    r.add("fn is heard", wait_for(&[Signal::TalkStart, Signal::TalkEnd], &heard));
    say("Put another app in full screen. If you can still read this, hold fn for a second, then let go.");
    r.add("the pill is over a full screen, and fn is heard there", wait_for(&[Signal::TalkStart, Signal::TalkEnd], &heard));
    say("Now press Esc twice, quickly.");
    r.add("Esc twice is heard", wait_for(&[Signal::Stop], &heard));
    say("Done. Thank you.");
    draw(Duration::from_secs(1));
}

/// Runs the checks and returns the exit code: 0 when all passed.
#[must_use]
pub fn run() -> i32 {
    let Some(mtm) = MainThreadMarker::new() else { return 2 };
    let app = NSApplication::sharedApplication(mtm);
    // The same kind of app as Kun itself, so it is left out of screenshots the same way.
    app.setActivationPolicy(NSApplicationActivationPolicy::Regular);
    app.finishLaunching();
    let mut r = Report::default();
    checks(mtm, &mut r);
    let _ = writeln!(r.text, "\nNot checked here, for a second session: the microphone while Kun is hidden, Retina scale, typing into Chrome, a covered window, mixed screens.");
    print!("{}", r.text);
    match crate::pack::machine_dir().map(|d| d.join("dive-check.txt")) {
        Ok(path) => {
            if let Err(e) = std::fs::write(&path, &r.text) {
                eprintln!("could not write {}: {e}", path.display());
            }
        }
        Err(e) => eprintln!("no folder for the report: {e}"),
    }
    i32::from(r.failed > 0)
}
