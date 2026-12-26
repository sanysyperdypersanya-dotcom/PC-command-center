use crate::error::AppError;
use std::ffi::c_void;
use std::mem::size_of;
use std::sync::atomic::{AtomicUsize, Ordering};
use windows::core::{BOOL, PCWSTR};
use windows::Win32::Foundation::{CloseHandle, HANDLE, HWND, LPARAM, WPARAM};
use windows::Win32::Graphics::Dwm::{
    DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_WINDOW_CORNER_PREFERENCE,
    DWMWCP_ROUND,
};
use windows::Win32::Security::{
    GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
};
use windows::Win32::System::Threading::{
    GetCurrentProcess, OpenProcess, OpenProcessToken, TerminateProcess, PROCESS_TERMINATE,
};
use windows::Win32::UI::Shell::{
    SHQueryRecycleBinW, SHQUERYRBINFO, SHEmptyRecycleBinW, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI,
    SHERB_NOSOUND,
};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindowThreadProcessId, IsWindowVisible, PostMessageW, WM_CLOSE,
};

pub fn is_elevated() -> bool {
    unsafe {
        let mut token = HANDLE::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        let mut elevation = TOKEN_ELEVATION::default();
        let mut returned = 0u32;
        let result = GetTokenInformation(
            token,
            TokenElevation,
            Some(&mut elevation as *mut _ as *mut c_void),
            size_of::<TOKEN_ELEVATION>() as u32,
            &mut returned,
        );
        let _ = CloseHandle(token);
        result.is_ok() && elevation.TokenIsElevated != 0
    }
}

fn os_error_code(err: &windows::core::Error) -> i32 {
    err.code().0 & 0xFFFF
}

pub fn terminate_process_force(pid: u32) -> Result<(), AppError> {
    unsafe {
        let handle = OpenProcess(PROCESS_TERMINATE, false, pid).map_err(|err| {
            if os_error_code(&err) == 5 {
                AppError::new(
                    "ACCESS_DENIED",
                    "Доступ заборонено. Можливо, процес запущено від імені адміністратора.",
                )
            } else {
                AppError::new(
                    "TERMINATE_FAILED",
                    format!("Не вдалося відкрити процес: {err}"),
                )
            }
        })?;
        let result = TerminateProcess(handle, 1);
        let _ = CloseHandle(handle);
        result.map_err(|err| {
            AppError::new(
                "TERMINATE_FAILED",
                format!("Не вдалося завершити процес: {err}"),
            )
        })
    }
}

static CLOSED_WINDOWS: AtomicUsize = AtomicUsize::new(0);

unsafe extern "system" fn close_windows_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let target_pid = lparam.0 as u32;
    let mut window_pid = 0u32;
    GetWindowThreadProcessId(hwnd, Some(&mut window_pid));
    if window_pid == target_pid && IsWindowVisible(hwnd).as_bool() {
        if PostMessageW(Some(hwnd), WM_CLOSE, WPARAM(0), LPARAM(0)).is_ok() {
            CLOSED_WINDOWS.fetch_add(1, Ordering::SeqCst);
        }
    }
    BOOL(1)
}

/// Ask all visible top-level windows of a process to close gracefully.
/// Returns the number of windows that received WM_CLOSE.
pub fn close_process_windows(pid: u32) -> Result<usize, AppError> {
    CLOSED_WINDOWS.store(0, Ordering::SeqCst);
    unsafe {
        EnumWindows(Some(close_windows_proc), LPARAM(pid as isize)).map_err(|err| {
            AppError::new(
                "CLOSE_FAILED",
                format!("Не вдалося перелічити вікна процесу: {err}"),
            )
        })?;
    }
    Ok(CLOSED_WINDOWS.load(Ordering::SeqCst))
}

pub fn query_recycle_bin() -> (u64, u64) {
    unsafe {
        let mut info = SHQUERYRBINFO {
            cbSize: size_of::<SHQUERYRBINFO>() as u32,
            i64Size: 0,
            i64NumItems: 0,
        };
        if SHQueryRecycleBinW(PCWSTR::null(), &mut info).is_ok() {
            (
                info.i64Size.max(0) as u64,
                info.i64NumItems.max(0) as u64,
            )
        } else {
            (0, 0)
        }
    }
}

pub fn empty_recycle_bin() -> Result<(), AppError> {
    unsafe {
        SHEmptyRecycleBinW(
            None,
            PCWSTR::null(),
            SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND,
        )
        .map_err(|err| {
            AppError::new(
                "RECYCLE_BIN_FAILED",
                format!("Не вдалося очистити кошик: {err}"),
            )
        })
    }
}

/// Apply Windows 11 rounded corners and dark frame to a raw window handle.
pub fn apply_window_chrome(hwnd_raw: isize) {
    if hwnd_raw == 0 {
        return;
    }
    unsafe {
        let hwnd = HWND(hwnd_raw as *mut c_void);
        let corner = DWMWCP_ROUND;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &corner as *const _ as *const c_void,
            size_of::<i32>() as u32,
        );
        let dark: i32 = 1;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &dark as *const _ as *const c_void,
            size_of::<i32>() as u32,
        );
    }
}
