use std::{sync::{LazyLock, Mutex, PoisonError}, time::Duration};

use super::{
    parse_mac::{
        drive_account, parse_du_kb, parse_hid_idle, parse_mac_gpu, parse_mac_sysctl, parse_pmset,
        parse_vm_stat,
    },
    parse_win::{
        WIN_IDLE_SCRIPT, parse_nvidia_smi, parse_win_cpu, parse_win_drive, parse_win_gpu,
        parse_win_idle, parse_win_mem, parse_win_power,
    },
    probe::{Probe, RealProbe, ps},
    resource_types::{Cpu, Drive, Gpu, Internet, Os, Power, Resources},
    speed::internet_now,
};

/// How long a Drive size is trusted before `du` runs again.
const DRIVE_TTL_SECS: u64 = 3600;

const QUICK: Duration = Duration::from_secs(3);

const SLOW: Duration = Duration::from_secs(8);

const DU_TIMEOUT: Duration = Duration::from_secs(5);

#[allow(clippy::cast_precision_loss)] // sizes far below 2^53
pub(super) fn f(n: u64) -> f64 {
    n as f64
}

// ---- readings ------------------------------------------------------------------------------------

/// Free memory a job could use right now.
pub fn ram_free(p: &impl Probe) -> Option<u64> {
    match p.os() {
        Os::Mac => parse_vm_stat(&p.run("vm_stat", &[], QUICK)?),
        Os::Windows => parse_win_mem(&ps(p, "Get-CimInstance Win32_OperatingSystem | Select-Object TotalVisibleMemorySize,FreePhysicalMemory | ConvertTo-Json -Compress", SLOW)?).1,
        Os::Other => None,
    }
}

/// On mains or battery, and the charge.
pub fn power(p: &impl Probe) -> Option<Power> {
    match p.os() {
        Os::Mac => parse_pmset(&p.run("pmset", &["-g", "batt"], QUICK)?),
        Os::Windows => parse_win_power(&ps(p, "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SystemInformation]::PowerStatus | Select-Object PowerLineStatus,BatteryLifePercent | ConvertTo-Json -Compress", SLOW)?),
        Os::Other => None,
    }
}

/// Seconds since the person last touched the keyboard or mouse.
pub fn idle_secs(p: &impl Probe) -> Option<f64> {
    match p.os() {
        Os::Mac => parse_hid_idle(&p.run("ioreg", &["-c", "IOHIDSystem"], QUICK)?),
        Os::Windows => parse_win_idle(&ps(p, WIN_IDLE_SCRIPT, SLOW)?),
        Os::Other => None,
    }
}

fn hardware(p: &impl Probe) -> (Option<Cpu>, Option<u64>, Option<Vec<Gpu>>) {
    match p.os() {
        Os::Mac => {
            let (model, cores, mem) = p
                .run("sysctl", &["-n", "machdep.cpu.brand_string", "hw.ncpu", "hw.memsize"], QUICK)
                .map(|o| parse_mac_sysctl(&o))
                .unwrap_or_default();
            let cpu = model.zip(cores).map(|(model, cores)| Cpu { model, cores });
            let gpu = p.run("system_profiler", &["SPDisplaysDataType", "-json"], SLOW).and_then(|o| parse_mac_gpu(&o));
            (cpu, mem, gpu)
        }
        Os::Windows => {
            let cpu = ps(p, "Get-CimInstance Win32_Processor | Select-Object -First 1 Name,NumberOfLogicalProcessors | ConvertTo-Json -Compress", SLOW).and_then(|o| parse_win_cpu(&o));
            let mem = ps(p, "Get-CimInstance Win32_OperatingSystem | Select-Object TotalVisibleMemorySize,FreePhysicalMemory | ConvertTo-Json -Compress", SLOW).and_then(|o| parse_win_mem(&o).0);
            let nvidia = p
                .run("nvidia-smi", &["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"], SLOW)
                .map(|o| parse_nvidia_smi(&o))
                .filter(|g| !g.is_empty());
            let gpu = nvidia.or_else(|| ps(p, "Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM | ConvertTo-Json -Compress", SLOW).map(|o| parse_win_gpu(&o)));
            (cpu, mem, gpu)
        }
        Os::Other => (None, None, None),
    }
}

/// Google Drive: installed, the account (macOS: from the folder name) and the space it uses.
pub fn drive(p: &impl Probe) -> Option<Drive> {
    match p.os() {
        Os::Mac => {
            let dirs = p.drive_dirs();
            let Some(first) = dirs.first() else {
                return p.drive_app().then_some(Drive { installed: true, account: None, used_bytes: None });
            };
            let account = first.file_name().and_then(|n| drive_account(&n.to_string_lossy()));
            let used_bytes = p.run("du", &["-sk", &first.to_string_lossy()], DU_TIMEOUT).and_then(|o| parse_du_kb(&o)).map(f);
            Some(Drive { installed: true, account, used_bytes })
        }
        Os::Windows => {
            let script = "Get-Volume | Where-Object { $_.FileSystemLabel -eq 'Google Drive' } | Select-Object -First 1 Size,SizeRemaining | ConvertTo-Json -Compress";
            ps(p, script, SLOW)
                .and_then(|o| parse_win_drive(&o))
                .or_else(|| p.drive_app().then_some(Drive { installed: true, account: None, used_bytes: None }))
        }
        Os::Other => None,
    }
}

/// [`drive`], remembered for an hour in `cache` (`du` on a big Drive is slow).
pub fn drive_cached(p: &impl Probe, cache: &DriveCache, now: u64) -> Option<Drive> {
    {
        let held = cache.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some((_, d)) = held.as_ref().filter(|(at, _)| now.saturating_sub(*at) < DRIVE_TTL_SECS) {
            return d.clone();
        }
    }
    let fresh = drive(p);
    *cache.lock().unwrap_or_else(PoisonError::into_inner) = Some((now, fresh.clone()));
    fresh
}

/// Everything the heartbeat reports. `disk_free` comes from the health facts; `internet` from the
/// heartbeat round trip and the hourly speed reading.
pub fn gather(p: &impl Probe, disk_free: Option<u64>, internet: Option<Internet>, drive: Option<Drive>) -> Resources {
    let (cpu, ram_total, gpu) = hardware(p);
    Resources {
        cpu,
        ram_total: ram_total.map(f),
        ram_free: ram_free(p).map(f),
        gpu,
        disk_free: disk_free.map(f),
        drive,
        internet,
        power: power(p),
        idle_secs: idle_secs(p),
    }
}

// ---- internet ------------------------------------------------------------------------------------

/// The Drive reading and when it was taken.
pub type DriveCache = Mutex<Option<(u64, Option<Drive>)>>;

static DRIVE: LazyLock<DriveCache> = LazyLock::new(|| Mutex::new(None));

/// The real machine, now.
#[must_use]
pub fn real(disk_free: Option<u64>, now_unix: u64) -> Resources {
    gather(&RealProbe, disk_free, Some(internet_now()), drive_cached(&RealProbe, &DRIVE, now_unix))
}
