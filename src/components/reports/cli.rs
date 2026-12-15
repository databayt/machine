//! `Kun --reports-tick`: one judge tick with no window and no app running, for a schedule to call every minute. It prints one line
//! of JSON (what the tick did) and exits 0, or 2 when the judge is not switched on on this computer.

use super::{config, tick::tick};

/// Runs the headless reports entry when `args` (without the program name) asks for it. `Some(code)` is the exit code.
#[must_use]
pub fn main(args: &[String]) -> Option<i32> {
    (args.first().map(String::as_str) == Some("--reports-tick")).then(tick_main)
}

fn tick_main() -> i32 {
    let Some((cfg, log)) = config::load() else {
        println!("{}", serde_json::json!({ "ok": false, "off": true }));
        return 2;
    };
    let rt = match tokio::runtime::Builder::new_multi_thread().enable_all().build() {
        Ok(rt) => rt,
        Err(e) => {
            eprintln!("reports-tick: {e}");
            return 1;
        }
    };
    let sum = rt.block_on(tick(&cfg, &log));
    // A 2B this run started goes with it; the process ends without running destructors.
    crate::ondevice::serve::supervisor().stop_all();
    println!("{}", serde_json::to_string(&sum).unwrap_or_else(|_| "{}".to_owned()));
    0
}
