use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn system_time_ms(time: SystemTime) -> Option<u64> {
    time.duration_since(UNIX_EPOCH).ok().map(|d| d.as_millis() as u64)
}

pub fn clamp_percent(value: f32) -> f32 {
    if value.is_finite() {
        value.clamp(0.0, 100.0)
    } else {
        0.0
    }
}

/// sysinfo reports per-process CPU relative to one logical core. Normalize it
/// to a 0..100 share of the whole machine, like Task Manager does.
pub fn normalize_process_cpu(raw_percent: f32, logical_cores: usize) -> f32 {
    if logical_cores == 0 {
        return 0.0;
    }
    clamp_percent(raw_percent / logical_cores as f32)
}

pub fn usage_percent(used: u64, total: u64) -> f32 {
    if total == 0 {
        0.0
    } else {
        clamp_percent((used as f64 / total as f64 * 100.0) as f32)
    }
}

/// Core Windows processes that must never be terminated from this app.
pub fn is_critical_process(pid: u32, name: &str) -> bool {
    if pid <= 4 {
        return true;
    }
    let lower = name.trim().to_ascii_lowercase();
    let lower = lower.strip_suffix(".exe").unwrap_or(&lower);
    matches!(
        lower,
        "system"
            | "system idle process"
            | "idle"
            | "registry"
            | "memory compression"
            | "secure system"
            | "smss"
            | "csrss"
            | "wininit"
            | "winlogon"
            | "services"
            | "lsass"
            | "lsaiso"
            | "fontdrvhost"
            | "dwm"
    )
}

/// Extract the executable part from a Run-key command line for display and
/// existence checks. Handles quoted paths and unquoted `.exe` paths.
pub fn extract_executable(command: &str) -> Option<String> {
    let trimmed = command.trim();
    if trimmed.is_empty() {
        return None;
    }
    if let Some(rest) = trimmed.strip_prefix('"') {
        return rest.find('"').map(|end| rest[..end].to_string());
    }
    let lower = trimmed.to_ascii_lowercase();
    if let Some(index) = lower.find(".exe") {
        return Some(trimmed[..index + 4].to_string());
    }
    trimmed.split_whitespace().next().map(|s| s.to_string())
}

/// Expand `%VAR%` placeholders used by many Run-key commands.
pub fn expand_env_vars(input: &str) -> String {
    let mut result = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(start) = rest.find('%') {
        result.push_str(&rest[..start]);
        let after = &rest[start + 1..];
        if let Some(end) = after.find('%') {
            let name = &after[..end];
            if !name.is_empty() {
                if let Ok(value) = std::env::var(name) {
                    result.push_str(&value);
                    rest = &after[end + 1..];
                    continue;
                }
            }
            result.push('%');
            rest = after;
        } else {
            result.push('%');
            rest = after;
        }
    }
    result.push_str(rest);
    result
}

/// Locate an executable on PATH plus the standard Windows directories.
pub fn find_executable(name: &str) -> Option<PathBuf> {
    let candidate = Path::new(name);
    if candidate.is_absolute() || name.contains('\\') || name.contains('/') {
        return candidate.is_file().then(|| candidate.to_path_buf());
    }

    let mut file_name = name.to_string();
    if !file_name.to_ascii_lowercase().ends_with(".exe") {
        file_name.push_str(".exe");
    }

    let mut dirs: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|p| std::env::split_paths(&p).collect())
        .unwrap_or_default();
    if let Ok(root) = std::env::var("SystemRoot") {
        dirs.push(PathBuf::from(&root).join("System32"));
        dirs.push(PathBuf::from(&root));
        dirs.push(PathBuf::from(&root).join("SysWOW64"));
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        dirs.push(PathBuf::from(local).join("Microsoft").join("WindowsApps"));
    }

    for dir in dirs {
        let path = dir.join(&file_name);
        if path.is_file() {
            return Some(path);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn critical_processes_are_protected() {
        assert!(is_critical_process(4, "System"));
        assert!(is_critical_process(600, "csrss.exe"));
        assert!(is_critical_process(700, "LSASS.EXE"));
        assert!(!is_critical_process(1234, "notepad.exe"));
        assert!(!is_critical_process(1234, "explorer.exe"));
    }

    #[test]
    fn process_cpu_is_normalized_by_logical_cores() {
        assert!((normalize_process_cpu(800.0, 16) - 50.0).abs() < 0.001);
        assert_eq!(normalize_process_cpu(50.0, 0), 0.0);
        assert_eq!(normalize_process_cpu(f32::NAN, 8), 0.0);
    }

    #[test]
    fn extracts_quoted_and_unquoted_executables() {
        assert_eq!(
            extract_executable("\"C:\\Program Files\\App\\app.exe\" --minimized"),
            Some("C:\\Program Files\\App\\app.exe".to_string())
        );
        assert_eq!(
            extract_executable("C:\\Tools\\sync.exe /background"),
            Some("C:\\Tools\\sync.exe".to_string())
        );
        assert_eq!(extract_executable("   "), None);
    }

    #[test]
    fn expands_environment_placeholders() {
        std::env::set_var("PCC_TEST_VAR", "C:\\Temp");
        assert_eq!(expand_env_vars("%PCC_TEST_VAR%\\file.txt"), "C:\\Temp\\file.txt");
        assert_eq!(expand_env_vars("100% done"), "100% done");
    }

    #[test]
    fn usage_percent_handles_zero_total() {
        assert_eq!(usage_percent(5, 0), 0.0);
        assert!((usage_percent(50, 200) - 25.0).abs() < 0.001);
    }
}
