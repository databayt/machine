//! Parsing the OS readings and deciding what counts as trouble. Pure: the commands live in `probe.rs`.
//!
//! Thresholds (all inclusive of "worse than"):
//! - disk: under 10 GB free on the home volume (builds, model downloads and agent caches stall below it);
//! - memory: macOS pressure level 2 (warning) or 4 (critical), or 8 GB or more of swap in use. The
//!   pressure level is the kernel's own judgement; swap is the fallback for machines that sit just under it;
//! - battery: on battery power and under 30 %.

// The OS readers are macOS-only (probe.rs); elsewhere only the tests call them.
#![cfg_attr(not(target_os = "macos"), allow(dead_code))]

use super::types::{Heaviest, HostNotice, HostReading};

pub(super) const LOW_DISK_GB: f64 = 10.0;
pub(super) const HIGH_SWAP_GB: f64 = 8.0;
pub(super) const LOW_BATTERY_PCT: u8 = 30;

/// Process names that count as an agent.
const AGENTS: [&str; 3] = ["claude", "agy", "opencode"];

/// `sysctl -n vm.swapusage`: `total = 2048.00M  used = 1500.50M  free = 547.50M  (encrypted)` -> used, in GB.
pub(super) fn parse_swap_used_gb(text: &str) -> Option<f64> {
    let rest = text.split("used =").nth(1)?.split_whitespace().next()?;
    let (num, unit) = rest.split_at(rest.len().checked_sub(1)?);
    let n: f64 = num.parse().ok()?;
    match unit {
        "K" => Some(n / 1024.0 / 1024.0),
        "M" => Some(n / 1024.0),
        "G" => Some(n),
        _ => None,
    }
}

/// `pmset -g batt`: the percentage, only while discharging (on battery power).
pub(super) fn parse_battery_pct(text: &str) -> Option<u8> {
    if !text.contains("Battery Power") && !text.contains("discharging") {
        return None;
    }
    let before = text.split('%').next()?;
    let digits: String = before
        .chars()
        .rev()
        .take_while(char::is_ascii_digit)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();
    digits.parse::<u8>().ok().filter(|p| *p <= 100)
}

/// One `ps -axo pid=,ppid=,rss=,command=` table -> the heaviest agent below `root` (its descendants).
pub(super) fn heaviest_agent(table: &str, root: u32) -> Option<Heaviest> {
    let rows: Vec<(u32, u32, u32, &str)> = table
        .lines()
        .filter_map(|l| {
            let mut it = l.split_whitespace();
            let id = it.next()?.parse().ok()?;
            let parent = it.next()?.parse().ok()?;
            let rss_kb = it.next()?.parse().ok()?;
            Some((id, parent, rss_kb, l.split_whitespace().nth(3)?))
        })
        .collect();
    let mut family = vec![root];
    loop {
        let before = family.len();
        for (pid, ppid, ..) in &rows {
            if family.contains(ppid) && !family.contains(pid) {
                family.push(*pid);
            }
        }
        if family.len() == before {
            break;
        }
    }
    rows.iter()
        .filter(|(pid, ..)| *pid != root && family.contains(pid))
        .filter_map(|(_, _, rss_kb, cmd)| {
            let name = cmd.rsplit(['/', '\\']).next()?;
            AGENTS.contains(&name).then(|| (name.to_owned(), *rss_kb))
        })
        .max_by_key(|(_, rss)| *rss)
        .map(|(name, rss_kb)| Heaviest { name, rss_mb: rss_kb / 1024 })
}

/// Everything that is wrong in one reading. The heaviest agent is named only for a memory problem.
pub(super) fn assess(r: &HostReading) -> HostNotice {
    let mut problems = Vec::new();
    if r.free_disk_gb.is_some_and(|g| g < LOW_DISK_GB) {
        problems.push("disk".to_owned());
    }
    if r.memory_pressure.is_some_and(|p| p >= 2) || r.swap_used_gb.is_some_and(|g| g >= HIGH_SWAP_GB) {
        problems.push("memory".to_owned());
    }
    if r.battery_pct.is_some_and(|p| p < LOW_BATTERY_PCT) {
        problems.push("battery".to_owned());
    }
    let memory = problems.iter().any(|p| p == "memory");
    HostNotice {
        free_disk_gb: r.free_disk_gb,
        battery_pct: r.battery_pct,
        heaviest: if memory { r.heaviest.clone() } else { None },
        problems,
    }
}
