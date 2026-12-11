//! Reading the computer: statvfs for disk, `sysctl` for memory, `pmset` for the battery, `ps` for agents.
//! Each read is one cheap call; the UI asks once a minute.

use super::{assess::assess, types::{HostNotice, HostReading}};

#[cfg(target_os = "macos")]
fn run(program: &str, args: &[&str]) -> Option<String> {
    let out = std::process::Command::new(program).args(args).output().ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

#[allow(clippy::cast_precision_loss)]
fn free_disk_gb() -> Option<f64> {
    let home = dirs::home_dir()?;
    fs4::available_space(home).ok().map(|b| b as f64 / 1_073_741_824.0)
}

#[cfg(target_os = "macos")]
fn read_os(r: &mut HostReading) {
    use super::assess::{heaviest_agent, parse_battery_pct, parse_swap_used_gb};
    r.memory_pressure = run("/usr/sbin/sysctl", &["-n", "kern.memorystatus_vm_pressure_level"])
        .and_then(|s| s.trim().parse().ok());
    r.swap_used_gb = run("/usr/sbin/sysctl", &["-n", "vm.swapusage"]).and_then(|s| parse_swap_used_gb(&s));
    r.battery_pct = run("/usr/bin/pmset", &["-g", "batt"]).and_then(|s| parse_battery_pct(&s));
    r.heaviest = run("/bin/ps", &["-axo", "pid=,ppid=,rss=,command="])
        .and_then(|t| heaviest_agent(&t, std::process::id()));
}

#[cfg(not(target_os = "macos"))]
fn read_os(_: &mut HostReading) {}

/// One reading of this computer.
pub(super) fn read() -> HostReading {
    let mut r = HostReading { free_disk_gb: free_disk_gb(), ..HostReading::default() };
    read_os(&mut r);
    r
}

/// The notice for this computer right now.
pub(super) fn notice() -> HostNotice {
    assess(&read())
}
