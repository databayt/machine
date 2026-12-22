//! `Kun --sales-run [--dry]`: one run of the school outreach now, with no window and the app's own gates and environment.
//! `--dry` sends nothing and may run on any OS; without it only Windows runs. Exit: the clock's code, 2 when held back,
//! 64 on an argument it does not know (a mistyped `--dry` must never send).

use std::path::Path;

use super::runner_run::{once, state_dir};

const OUTPUT_FILE: &str = "sales-run.log";

/// `Some(dry)` for the two forms this entry takes, `None` for anything else after the flag.
pub(super) fn parse(rest: &[String]) -> Option<bool> {
    match rest {
        [] => Some(false),
        [a] if a == "--dry" => Some(true),
        _ => None,
    }
}

/// Runs the headless entry when `args` (without the program name) asks for it. `Some(code)` is the exit code.
#[must_use]
pub fn main(args: &[String]) -> Option<i32> {
    let (first, rest) = args.split_first()?;
    if first != "--sales-run" {
        return None;
    }
    let Some(dry) = parse(rest) else {
        eprintln!("usage: Kun --sales-run [--dry]");
        return Some(64);
    };
    Some(run(dry))
}

fn run(dry: bool) -> i32 {
    let (Some(dir), Ok(rt)) = (state_dir(), tokio::runtime::Builder::new_multi_thread().enable_all().build()) else {
        eprintln!("sales-run: could not start");
        return 1;
    };
    let (text, code) = match rt.block_on(once(&dir, dry, true)) {
        Ok(ended) => {
            let end = if ended.timed_out { "killed at the time limit".to_owned() } else { format!("exit {}", ended.exit.map_or_else(|| "unknown".to_owned(), |c| c.to_string())) };
            (format!("{}\nsales-run: {end}\n", ended.output.trim_end()), ended.exit.unwrap_or(1))
        }
        Err(why) => (format!("sales-run: held back: {}\n", why.english()), 2),
    };
    print!("{text}");
    keep(&dir, &text);
    code
}

/// A Windows release build has no console, so the output is also a file.
fn keep(dir: &Path, text: &str) {
    if !cfg!(windows) {
        return;
    }
    let file = dir.join(OUTPUT_FILE);
    match std::fs::create_dir_all(dir).and_then(|()| std::fs::write(&file, text)) {
        Ok(()) => println!("output: {}", file.display()),
        Err(e) => eprintln!("sales-run: could not write the output file: {e}"),
    }
}
