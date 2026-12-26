use crate::error::AppError;
use crate::models::{DiskStats, LargeFile, ScanProgress, ScanResult};
use crate::state::AppState;
use crate::util::{now_ms, system_time_ms, usage_percent};
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use sysinfo::Disks;
use tauri::{AppHandle, Emitter, State};
use walkdir::{DirEntry, WalkDir};

const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
const SKIPPED_DIRS: [&str; 8] = [
    "$recycle.bin",
    "system volume information",
    "winsxs",
    "recovery",
    "$windows.~bt",
    "$windows.~ws",
    "windowsapps",
    "config.msi",
];

pub fn disks_snapshot() -> Vec<DiskStats> {
    let system_drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".to_string());
    let Ok(disks) = Disks::new_with_refreshed_list() else {
        return Vec::new();
    };
    let mut result: Vec<DiskStats> = disks
        .iter()
        .map(|disk| {
            let total = disk.total_space();
            let available = disk.available_space();
            let used = total.saturating_sub(available);
            let mount_point = disk.mount_point().to_string_lossy().to_string();
            let name = disk.name().to_string_lossy().trim().to_string();
            DiskStats {
                name: if name.is_empty() {
                    mount_point.clone()
                } else {
                    name
                },
                mount_point: mount_point.clone(),
                file_system: disk.file_system().to_string_lossy().to_string(),
                total_bytes: total,
                available_bytes: available,
                used_bytes: used,
                usage_percent: usage_percent(used, total),
                is_removable: disk.is_removable(),
                is_system: mount_point
                    .to_ascii_uppercase()
                    .starts_with(&system_drive.to_ascii_uppercase()),
                kind: format!("{:?}", disk.kind()),
            }
        })
        .collect();
    result.sort_by(|a, b| a.mount_point.cmp(&b.mount_point));
    result
}

pub fn should_skip_dir_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    SKIPPED_DIRS.contains(&lower.as_str())
}

fn should_descend(entry: &DirEntry) -> bool {
    if entry.depth() == 0 {
        return true;
    }
    if entry.file_type().is_symlink() {
        return false;
    }
    if entry.file_type().is_dir() {
        if should_skip_dir_name(&entry.file_name().to_string_lossy()) {
            return false;
        }
        if let Ok(metadata) = entry.path().symlink_metadata() {
            if metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
                return false;
            }
        }
    }
    true
}

fn sort_and_limit(files: &mut Vec<LargeFile>, limit: usize) {
    files.sort_by(|a, b| {
        b.size_bytes
            .cmp(&a.size_bytes)
            .then_with(|| a.path.cmp(&b.path))
    });
    files.truncate(limit);
}

struct RunningGuard(Arc<AtomicBool>);

impl Drop for RunningGuard {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

pub async fn scan_large_files(
    app: AppHandle,
    state: State<'_, AppState>,
    root: String,
    min_size_mb: u64,
    limit: usize,
) -> Result<ScanResult, AppError> {
    let root_path = PathBuf::from(&root);
    if !root_path.is_dir() {
        return Err(AppError::new(
            "INVALID_ROOT",
            "Обраний шлях не є доступною папкою або диском.",
        ));
    }
    let min_size_mb = min_size_mb.clamp(1, 102_400);
    let limit = limit.clamp(1, 500);
    let min_size_bytes = min_size_mb.saturating_mul(1024 * 1024);

    if state
        .scan_running
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err(AppError::new(
            "SCAN_IN_PROGRESS",
            "Сканування вже виконується. Дочекайтеся завершення або скасуйте його.",
        ));
    }
    state.scan_cancel.store(false, Ordering::SeqCst);
    let cancel = state.scan_cancel.clone();
    let running = state.scan_running.clone();

    let result = tokio::task::spawn_blocking(move || {
        let _guard = RunningGuard(running);
        let started = Instant::now();
        let mut scanned = 0u64;
        let mut matched = 0u64;
        let mut errors = 0u64;
        let mut cancelled = false;
        let mut files: Vec<LargeFile> = Vec::new();
        let mut last_emit = Instant::now();

        let walker = WalkDir::new(&root_path)
            .follow_links(false)
            .into_iter()
            .filter_entry(should_descend);

        for entry in walker {
            if cancel.load(Ordering::Relaxed) {
                cancelled = true;
                break;
            }
            let entry = match entry {
                Ok(entry) => entry,
                Err(_) => {
                    errors += 1;
                    continue;
                }
            };
            if !entry.file_type().is_file() {
                continue;
            }
            scanned += 1;
            let metadata = match entry.metadata() {
                Ok(metadata) => metadata,
                Err(_) => {
                    errors += 1;
                    continue;
                }
            };
            let size_bytes = metadata.len();
            if size_bytes >= min_size_bytes {
                matched += 1;
                let path = entry.path().to_string_lossy().to_string();
                let name = entry.file_name().to_string_lossy().to_string();
                files.push(LargeFile {
                    path,
                    name,
                    size_bytes,
                    modified_ms: metadata.modified().ok().and_then(system_time_ms),
                });
            }

            if last_emit.elapsed() >= Duration::from_millis(220) {
                let _ = app.emit(
                    "scan-progress",
                    ScanProgress {
                        scanned,
                        matched,
                        current_path: entry.path().to_string_lossy().to_string(),
                        done: false,
                        cancelled: false,
                    },
                );
                last_emit = Instant::now();
            }
        }

        sort_and_limit(&mut files, limit);
        let elapsed_ms = started.elapsed().as_millis() as u64;
        let _ = app.emit(
            "scan-progress",
            ScanProgress {
                scanned,
                matched,
                current_path: String::new(),
                done: true,
                cancelled,
            },
        );

        ScanResult {
            root: root_path.to_string_lossy().to_string(),
            min_size_bytes,
            files,
            scanned_files: scanned,
            matched_files: matched,
            elapsed_ms,
            cancelled,
            errors,
        }
    })
    .await
    .map_err(|err| AppError::internal(format!("Помилка сканування: {err}")))?;

    Ok(result)
}

pub fn cancel_large_file_scan(state: &AppState) -> bool {
    if state.scan_running.load(Ordering::SeqCst) {
        state.scan_cancel.store(true, Ordering::SeqCst);
        true
    } else {
        false
    }
}

pub fn reveal_in_explorer(path: &str) -> Result<(), AppError> {
    let target = Path::new(path);
    if !target.exists() {
        return Err(AppError::new(
            "NOT_FOUND",
            "Файл або папка більше не існує.",
        ));
    }
    let mut command = Command::new("explorer.exe");
    if target.is_file() {
        command.arg(format!("/select,{}", target.to_string_lossy()));
    } else {
        command.arg(target);
    }
    command
        .spawn()
        .map_err(|err| AppError::new("LAUNCH_FAILED", format!("Не вдалося відкрити Провідник: {err}")))?;
    Ok(())
}

#[allow(dead_code)]
pub fn now_ms_for_scan() -> u64 {
    now_ms()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn system_dirs_are_skipped_case_insensitively() {
        assert!(should_skip_dir_name("WinSxS"));
        assert!(should_skip_dir_name("$Recycle.Bin"));
        assert!(should_skip_dir_name("System Volume Information"));
        assert!(!should_skip_dir_name("Users"));
        assert!(!should_skip_dir_name("Program Files"));
    }

    #[test]
    fn large_files_are_sorted_and_limited() {
        let mut files = vec![
            LargeFile {
                path: "a".into(),
                name: "a".into(),
                size_bytes: 10,
                modified_ms: None,
            },
            LargeFile {
                path: "b".into(),
                name: "b".into(),
                size_bytes: 30,
                modified_ms: None,
            },
            LargeFile {
                path: "c".into(),
                name: "c".into(),
                size_bytes: 20,
                modified_ms: None,
            },
        ];
        sort_and_limit(&mut files, 2);
        assert_eq!(files.len(), 2);
        assert_eq!(files[0].size_bytes, 30);
        assert_eq!(files[1].size_bytes, 20);
    }
}
