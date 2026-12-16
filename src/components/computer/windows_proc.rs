//! Windows: the small things every other file asks of Win32 — a window handle as a number, wide strings, the
//! executable behind a process, its display name, and whether the system will let us drive it (UIPI).
#![allow(unsafe_code, reason = "Win32 calls through the windows crate; every block is one call with valid arguments")]
#![allow(clippy::cast_possible_truncation, clippy::cast_sign_loss, clippy::cast_possible_wrap, reason = "window handles and pids are plain numbers the system hands out")]

use windows::{
    Win32::{
        Foundation::{CloseHandle, ERROR_ACCESS_DENIED, HANDLE, HWND, POINT},
        Security::{GetTokenInformation, TOKEN_ELEVATION, TOKEN_QUERY, TokenElevation},
        Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW},
        System::Threading::{GetCurrentProcess, OpenProcess, OpenProcessToken, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW},
        UI::WindowsAndMessaging::{GA_ROOT, GetAncestor, GetWindowThreadProcessId, WindowFromPoint},
    },
    core::{PCWSTR, PWSTR},
};

use super::{
    backend::{BResult, BackendError},
    windows_geom::{app_id, name_from_path},
};

/// A window handle as the number the trait calls a window id.
#[must_use]
pub(super) fn id_of(h: HWND) -> u64 {
    h.0 as usize as u64
}

/// The top-level window that shows at a point of the screen (0 when there is none).
#[must_use]
#[allow(clippy::cast_possible_truncation, reason = "screen coordinates are small")]
pub(super) fn root_at(p: super::scale::Pt) -> u64 {
    // SAFETY: two plain lookups; a point with no window gives a null handle, which both accept.
    id_of(unsafe { GetAncestor(WindowFromPoint(POINT { x: p.x.round() as i32, y: p.y.round() as i32 }), GA_ROOT) })
}

/// The handle behind a window id.
#[must_use]
pub(super) fn hwnd(id: u64) -> HWND {
    HWND(id as usize as *mut core::ffi::c_void)
}

/// A string as a NUL-ended UTF-16 buffer.
#[must_use]
pub(super) fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// UTF-16 up to the first NUL.
#[must_use]
pub(super) fn from_wide(buf: &[u16]) -> String {
    String::from_utf16_lossy(buf.split(|c| *c == 0).next().unwrap_or(&[]))
}

/// The process that owns a window, and its thread.
#[must_use]
pub(super) fn owner_of(h: HWND) -> (u32, u32) {
    let mut pid = 0_u32;
    // SAFETY: `pid` is a valid out pointer.
    let tid = unsafe { GetWindowThreadProcessId(h, Some(&raw mut pid)) };
    (pid, tid)
}

struct Owned(HANDLE);

impl Drop for Owned {
    fn drop(&mut self) {
        // SAFETY: a handle this file opened and closes once.
        let _ = unsafe { CloseHandle(self.0) };
    }
}

/// The full path of a process's executable.
#[must_use]
pub(super) fn exe_of(pid: u32) -> Option<String> {
    // SAFETY: plain queries; the buffer is 32k UTF-16 units, the longest path the system allows.
    unsafe {
        let p = Owned(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?);
        let mut buf = vec![0_u16; 32_768];
        let mut len = u32::try_from(buf.len()).unwrap_or(32_768);
        QueryFullProcessImageNameW(p.0, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &raw mut len).ok()?;
        Some(String::from_utf16_lossy(buf.get(..len as usize)?))
    }
}

/// The app id of a process: its executable path, lower-cased. `pid:N` when the path cannot be read.
#[must_use]
pub(super) fn id_of_pid(pid: u32) -> String {
    exe_of(pid).map_or_else(|| format!("pid:{pid}"), |p| app_id(&p))
}

/// A name a person knows: the executable's `FileDescription`, else its file name.
#[must_use]
pub(super) fn display_name(exe: &str) -> String {
    description(exe).filter(|d| !d.trim().is_empty()).unwrap_or_else(|| name_from_path(exe))
}

fn description(exe: &str) -> Option<String> {
    let path = wide(exe);
    // SAFETY: the buffers are sized by the calls that fill them; `VerQueryValueW` points inside `data`.
    unsafe {
        let size = GetFileVersionInfoSizeW(PCWSTR(path.as_ptr()), None);
        if size == 0 {
            return None;
        }
        let mut data = vec![0_u8; size as usize];
        GetFileVersionInfoW(PCWSTR(path.as_ptr()), None, size, data.as_mut_ptr().cast()).ok()?;
        let mut ptr: *mut core::ffi::c_void = std::ptr::null_mut();
        let mut len = 0_u32;
        let table = wide("\\VarFileInfo\\Translation");
        if !VerQueryValueW(data.as_ptr().cast(), PCWSTR(table.as_ptr()), &raw mut ptr, &raw mut len).as_bool() || len < 4 || ptr.is_null() {
            return None;
        }
        let pair = ptr.cast::<u16>();
        let (lang, page) = (*pair, *pair.add(1));
        let key = wide(&format!("\\StringFileInfo\\{lang:04x}{page:04x}\\FileDescription"));
        if !VerQueryValueW(data.as_ptr().cast(), PCWSTR(key.as_ptr()), &raw mut ptr, &raw mut len).as_bool() || len == 0 || ptr.is_null() {
            return None;
        }
        Some(from_wide(std::slice::from_raw_parts(ptr.cast::<u16>(), len as usize)))
    }
}

/// Whether a token is elevated (`None` when it cannot be asked).
fn token_elevated(process: HANDLE) -> Option<bool> {
    // SAFETY: `token` and `info` are valid out buffers of the sizes passed.
    unsafe {
        let mut token = HANDLE::default();
        OpenProcessToken(process, TOKEN_QUERY, &raw mut token).ok()?;
        let token = Owned(token);
        let mut info = TOKEN_ELEVATION::default();
        let mut got = 0_u32;
        GetTokenInformation(token.0, TokenElevation, Some((&raw mut info).cast()), u32::try_from(size_of::<TOKEN_ELEVATION>()).ok()?, &raw mut got).ok()?;
        Some(info.TokenIsElevated != 0)
    }
}

/// Whether Kun itself runs elevated.
#[must_use]
pub(super) fn self_elevated() -> bool {
    // SAFETY: the pseudo handle of this process needs no closing.
    token_elevated(unsafe { GetCurrentProcess() }).unwrap_or(false)
}

/// Whether an app at a higher privilege level than Kun owns this process: the system drops our input and
/// refuses our automation calls into it (UIPI), so it is said before anything is tried.
#[must_use]
pub(super) fn is_elevated_above_us(pid: u32) -> bool {
    if pid == std::process::id() || self_elevated() {
        return false;
    }
    // SAFETY: plain queries; an opened handle is closed by `Owned`.
    unsafe {
        match OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
            Ok(h) => {
                let h = Owned(h);
                match token_elevated(h.0) {
                    Some(e) => e,
                    // The token of a higher-integrity process is closed to us: that is the answer.
                    None => windows::core::Error::from_thread().code() == ERROR_ACCESS_DENIED.to_hresult(),
                }
            }
            Err(e) => e.code() == ERROR_ACCESS_DENIED.to_hresult(),
        }
    }
}

/// The refusal for an elevated target.
///
/// # Errors
/// `PermissionDenied` when the process is elevated above Kun.
pub(super) fn require_drivable(pid: u32) -> BResult<()> {
    if is_elevated_above_us(pid) {
        return Err(BackendError::PermissionDenied(format!(
            "{} runs as administrator and Kun does not: Windows will not let a normal app drive an elevated one (UIPI). Start Kun as administrator, or run the app normally",
            display_name(&exe_of(pid).unwrap_or_default())
        )));
    }
    Ok(())
}
