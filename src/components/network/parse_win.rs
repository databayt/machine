use serde_json::Value;

use super::resource_types::{Cpu, Drive, Gpu, Power};

// ---- parsers: Windows ----------------------------------------------------------------------------

/// `PowerShell`'s `ConvertTo-Json` gives an object for one item and an array for several.
fn rows(json: &str) -> Vec<Value> {
    match serde_json::from_str::<Value>(json) {
        Ok(Value::Array(a)) => a,
        Ok(v @ Value::Object(_)) => vec![v],
        _ => Vec::new(),
    }
}

fn num(v: &Value, key: &str) -> Option<f64> {
    match v.get(key)? {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => s.trim().parse().ok(),
        _ => None,
    }
}

/// `Win32_Processor | Select Name,NumberOfLogicalProcessors` → the CPU.
#[must_use]
pub fn parse_win_cpu(json: &str) -> Option<Cpu> {
    let r = rows(json).into_iter().next()?;
    let model = r.get("Name")?.as_str()?.trim().to_owned();
    let cores = num(&r, "NumberOfLogicalProcessors")?;
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)] // a core count
    Some(Cpu { model, cores: cores as u32 })
}

/// `Win32_OperatingSystem | Select TotalVisibleMemorySize,FreePhysicalMemory` (KB) → (total, free) bytes.
#[must_use]
pub fn parse_win_mem(json: &str) -> (Option<u64>, Option<u64>) {
    let Some(r) = rows(json).into_iter().next() else {
        return (None, None);
    };
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)] // KB counts
    let kb = |k: &str| num(&r, k).map(|n| n as u64 * 1024);
    (kb("TotalVisibleMemorySize"), kb("FreePhysicalMemory"))
}

/// `nvidia-smi --query-gpu=name,memory.total --format=csv,noheader,nounits` (MiB) → the GPUs.
#[must_use]
pub fn parse_nvidia_smi(out: &str) -> Vec<Gpu> {
    out.lines()
        .filter_map(|l| {
            let (name, mem) = l.rsplit_once(',')?;
            let mib: f64 = mem.trim().parse().ok()?;
            Some(Gpu { name: name.trim().chars().take(120).collect(), cores: None, vram_bytes: Some(mib * 1_048_576.0) })
        })
        .collect()
}

/// `Win32_VideoController | Select Name,AdapterRAM` → the GPUs (the fallback without nvidia-smi).
#[must_use]
pub fn parse_win_gpu(json: &str) -> Vec<Gpu> {
    rows(json)
        .iter()
        .filter_map(|r| {
            let name = r.get("Name")?.as_str()?.trim();
            (!name.is_empty()).then(|| Gpu { name: name.chars().take(120).collect(), cores: None, vram_bytes: num(r, "AdapterRAM").filter(|n| *n > 0.0) })
        })
        .collect()
}

/// `PowerStatus | Select PowerLineStatus,BatteryLifePercent` → power. A machine with no battery reads
/// `PowerLineStatus` 1 (Online) or 255 (Unknown, a desktop): both count as mains.
#[must_use]
pub fn parse_win_power(json: &str) -> Option<Power> {
    let r = rows(json).into_iter().next()?;
    let on_ac = match r.get("PowerLineStatus")? {
        Value::Number(n) => n.as_u64().is_some_and(|n| n != 0),
        Value::String(s) => !s.eq_ignore_ascii_case("offline"),
        _ => return None,
    };
    let battery_percent = num(&r, "BatteryLifePercent").filter(|p| (0.0..=1.0).contains(p)).map(|p| (p * 100.0).round());
    Some(Power { on_ac, battery_percent })
}

/// The one-line answer of the `GetLastInputInfo` script: milliseconds since the last input.
#[must_use]
pub fn parse_win_idle(out: &str) -> Option<f64> {
    out.trim().parse::<f64>().ok().filter(|ms| *ms >= 0.0).map(|ms| ms / 1000.0)
}

/// `Get-Volume … | Select Size,SizeRemaining` for the volume labelled "Google Drive" → used bytes.
#[must_use]
pub fn parse_win_drive(json: &str) -> Option<Drive> {
    let r = rows(json).into_iter().next()?;
    let used = match (num(&r, "Size"), num(&r, "SizeRemaining")) {
        (Some(size), Some(free)) if size >= free => Some(size - free),
        _ => None,
    };
    Some(Drive { installed: true, account: None, used_bytes: used })
}

pub(super) const WIN_IDLE_SCRIPT: &str = "Add-Type 'using System;using System.Runtime.InteropServices;public class KunIdle{[StructLayout(LayoutKind.Sequential)]struct L{public uint s;public uint t;}[DllImport(\"user32.dll\")]static extern bool GetLastInputInfo(ref L p);public static uint Ms(){L l=new L();l.s=(uint)Marshal.SizeOf(l);GetLastInputInfo(ref l);return (uint)Environment.TickCount-l.t;}}'; [KunIdle]::Ms()";
