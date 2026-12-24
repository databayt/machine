//! A whole pack of pictures (`media-run.mjs`), for a feature of the app and never for an agent: several pictures from one
//! prompt file, with files attached. It holds the same single picture slot as `bus_image`, so the seats draw one at a time.

use std::{path::Path, time::Duration};

use tokio::process::Command;

use super::{
    bus_picture::run_script,
    bus_registry::{Bus, Slot},
    config::IMAGE_SEATS,
};
use crate::driver;

/// Ten pictures at a person's pace take about fifteen minutes.
const PACK_LIMIT: Duration = Duration::from_hours(1);

/// Why the pack is not finished, from the runner's JSON lines: the seat's own words when it was refused, else the last
/// failure. `None` when every line is good.
#[must_use]
pub fn pack_error(stdout: &str) -> Option<String> {
    let rows: Vec<serde_json::Value> = stdout.lines().filter_map(|l| serde_json::from_str(l.trim()).ok()).collect();
    let said = |r: &serde_json::Value, key: &str| r[key].as_str().filter(|s| !s.trim().is_empty()).map(str::to_owned);
    let seat = rows.iter().rev().find_map(|r| match r["status"].as_str() {
        Some("limited") => Some(match (said(r, "error"), said(r, "resetsAt")) {
            // A closed account is not a limit that ends.
            (Some(e), _) if e.contains("has restricted") => e,
            (_, Some(at)) => format!("limit: {at}"),
            _ => "limit:".to_owned(),
        }),
        _ if r["error"] == "needs login" => Some("login:".to_owned()),
        _ => None,
    });
    seat.or_else(|| {
        let last = rows.last().filter(|r| r["status"] == "finished");
        let left = last.is_none_or(|r| r["gaveUp"].as_u64().unwrap_or(0) + r["remaining"].as_u64().unwrap_or(0) > 0);
        left.then(|| rows.iter().rev().find_map(|r| said(r, "error")).unwrap_or_else(|| "the pictures were not finished".to_owned()))
    })
}

impl Bus {
    /// Draws the pictures of `dir/pack.json` that are not there yet, one pass, with `seats` in their order. It stops with
    /// this future.
    ///
    /// # Errors
    /// Why some are missing: `limit: …`, `login:`, a busy slot, or the runner's own words. What was drawn stays.
    pub async fn draw_pack(&self, dir: &Path, seats: &[String]) -> Result<(), String> {
        if !cfg!(target_os = "macos") {
            return Err("mac-only".to_owned());
        }
        if seats.is_empty() || !seats.iter().all(|s| IMAGE_SEATS.contains(&s.as_str())) {
            return Err("no such picture seat".to_owned());
        }
        let _slot = self.take(Slot::Image)?;
        let dirs = driver::search_dirs();
        let kun = crate::pack::kun_dir().map_err(|e| e.to_string())?;
        let script = kun.join("scripts").join("media-run.mjs");
        let node = driver::find_node(&dirs).filter(|_| script.is_file()).ok_or("pictures are not set up on this computer (node or kun's picture runner is missing)")?;
        let mut cmd = crate::quiet::hidden(Command::new(node));
        cmd.arg(&script).arg(dir).args(["--once", "--seats", &seats.join(",")]).current_dir(&kun).env("PATH", driver::run_path(&dirs));
        for key in driver::own_session_markers() {
            cmd.env_remove(key);
        }
        let out = run_script(cmd, "", PACK_LIMIT).await?;
        let error = pack_error(&out.stdout);
        if let [seat] = seats {
            crate::chat::ready::note_image(seat, error.as_deref());
        }
        error.map_or(Ok(()), Err)
    }
}

#[cfg(test)]
mod tests {
    use super::pack_error;

    #[test]
    fn the_seats_own_words_come_before_the_runners() {
        let done = r#"{"id":"01","status":"ok","seat":"chatgpt"}
{"status":"finished","done":1,"total":1,"gaveUp":0,"remaining":0}"#;
        assert_eq!(pack_error(done), None);
        let limited = r#"{"id":"02","status":"limited","error":"You hit the limit","resetsAt":"2026-12-24T09:00:00Z"}
{"status":"finished","gaveUp":0,"remaining":3}"#;
        assert_eq!(pack_error(limited).as_deref(), Some("limit: 2026-12-24T09:00:00Z"));
        let closed = r#"{"status":"limited","error":"Google has restricted Gemini on this account","resetsAt":"2026-12-24T09:00:00Z"}"#;
        assert!(pack_error(closed).is_some_and(|e| e.contains("has restricted")));
        assert_eq!(pack_error(r#"{"status":"failed","error":"needs login"}"#).as_deref(), Some("login:"));
        let gave = r#"{"id":"03","status":"gave-up","error":"no image came back"}
{"status":"finished","gaveUp":1,"remaining":0}"#;
        assert_eq!(pack_error(gave).as_deref(), Some("no image came back"));
        // A runner that died says nothing at all, and that is not a finished pack.
        assert!(pack_error("").is_some());
    }
}
