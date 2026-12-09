//! network — what this machine can lend: CPU, memory, GPU, disk, Google Drive, internet, power and
//! idle time, sent with every heartbeat so the Machines page and the pool know who can do what.
//!
//! Every reading goes through [`Probe`], so the parsers are tested on captured command output and
//! nothing here needs a real Mac or PC. Each command has a timeout; a failed read is `None` and the
//! field is simply left out (kun treats unknown as unknown, never as zero).

pub use super::resource_types::{Cpu, Drive, Gpu, Internet, Os, Power, Resources};
pub use super::probe::{Probe, RealProbe};
pub use super::parse_mac::{
    drive_account, parse_du_kb, parse_hid_idle, parse_mac_gpu, parse_mac_sysctl, parse_pmset,
    parse_vm_stat,
};
pub use super::parse_win::{
    parse_nvidia_smi, parse_win_cpu, parse_win_drive, parse_win_gpu, parse_win_idle, parse_win_mem,
    parse_win_power,
};
pub use super::gather::{DriveCache, drive, drive_cached, gather, idle_secs, power, ram_free, real};
pub use super::speed::{
    NET, NetState, SPEED_EVERY_SECS, SPEED_URL, internet_now, mbps, measure_mbps, note_heartbeat,
    refresh_speed,
};



#[cfg(test)]
#[path = "resources_test.rs"]
mod tests;
