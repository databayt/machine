use serde_json::Value;

use super::{gather::f, resource_types::{Gpu, Power}};

// ---- parsers: macOS ------------------------------------------------------------------------------

/// `sysctl -n machdep.cpu.brand_string hw.ncpu hw.memsize` → (model, cores, bytes).
#[must_use]
pub fn parse_mac_sysctl(out: &str) -> (Option<String>, Option<u32>, Option<u64>) {
    let mut lines = out.lines().map(str::trim).filter(|l| !l.is_empty());
    let model = lines.next().map(str::to_owned);
    let cores = lines.next().and_then(|l| l.parse().ok());
    let mem = lines.next().and_then(|l| l.parse().ok());
    (model, cores, mem)
}

/// `vm_stat` → bytes a new job can use: free + inactive + speculative pages.
#[must_use]
pub fn parse_vm_stat(out: &str) -> Option<u64> {
    let first = out.lines().next()?;
    let page: u64 = first.split("page size of").nth(1)?.split_whitespace().next()?.parse().ok()?;
    let pages = |key: &str| -> u64 {
        out.lines()
            .find_map(|l| l.strip_prefix(key))
            .and_then(|r| r.trim().trim_end_matches('.').parse().ok())
            .unwrap_or(0)
    };
    let total = pages("Pages free:") + pages("Pages inactive:") + pages("Pages speculative:");
    (total > 0).then_some(total * page)
}

/// `system_profiler SPDisplaysDataType -json` → the GPUs (Apple Silicon reports `sppci_cores`).
#[must_use]
pub fn parse_mac_gpu(json: &str) -> Option<Vec<Gpu>> {
    let v: Value = serde_json::from_str(json).ok()?;
    let list = v.get("SPDisplaysDataType")?.as_array()?;
    Some(
        list.iter()
            .filter_map(|d| {
                let name = ["sppci_model", "_name"].iter().find_map(|k| d.get(*k)?.as_str())?;
                let cores = d.get("sppci_cores").and_then(|c| match c {
                    Value::String(s) => s.trim().parse().ok(),
                    Value::Number(n) => n.as_u64().and_then(|n| u32::try_from(n).ok()),
                    _ => None,
                });
                Some(Gpu { name: name.chars().take(120).collect(), cores, vram_bytes: None })
            })
            .collect(),
    )
}

/// `pmset -g batt` → on mains or battery, and the charge when there is a battery.
#[must_use]
pub fn parse_pmset(out: &str) -> Option<Power> {
    let first = out.lines().next()?;
    let on_ac = if first.contains("AC Power") {
        true
    } else if first.contains("Battery Power") {
        false
    } else {
        return None;
    };
    let battery_percent = out.lines().skip(1).find_map(|l| {
        let end = l.find('%')?;
        let digits: String = l[..end].chars().rev().take_while(char::is_ascii_digit).collect::<Vec<_>>().into_iter().rev().collect();
        digits.parse().ok()
    });
    Some(Power { on_ac, battery_percent })
}

/// `ioreg -c IOHIDSystem` → seconds since the last key or mouse (the smallest `HIDIdleTime`, in ns).
#[must_use]
pub fn parse_hid_idle(out: &str) -> Option<f64> {
    out.lines()
        .filter_map(|l| {
            let (_, rest) = l.split_once("\"HIDIdleTime\" =")?;
            rest.trim().parse::<u64>().ok()
        })
        .min()
        .map(|ns| f(ns) / 1e9)
}

/// `du -sk <dir>` → bytes.
#[must_use]
pub fn parse_du_kb(out: &str) -> Option<u64> {
    out.split_whitespace().next()?.parse::<u64>().ok()?.checked_mul(1024)
}

/// `GoogleDrive-name@example.com` → `name@example.com`.
#[must_use]
pub fn drive_account(folder: &str) -> Option<String> {
    folder.strip_prefix("GoogleDrive-").filter(|s| !s.is_empty()).map(str::to_owned)
}
