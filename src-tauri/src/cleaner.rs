use crate::error::AppError;
use crate::models::{CategoryCleanResult, CleanResult, CleanerCategory, CleanerScan};
use crate::util::now_ms;
use crate::windows_api;
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};
use walkdir::{DirEntry, WalkDir};

const DAY: Duration = Duration::from_secs(24 * 60 * 60);
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum FileFilter {
    All,
    ThumbCache,
}

#[derive(Debug, Clone)]
enum CategoryKind {
    Directory { path: PathBuf, filter: FileFilter },
    RecycleBin,
}

#[derive(Debug, Clone)]
struct CategoryDef {
    id: &'static str,
    label: &'static str,
    description: &'static str,
    requires_admin: bool,
    note: Option<&'static str>,
    kind: CategoryKind,
}

fn category_defs() -> Vec<CategoryDef> {
    let mut defs = Vec::new();

    defs.push(CategoryDef {
        id: "user_temp",
        label: "Тимчасові файли користувача",
        description: "Вміст %TEMP%, старший за 24 години",
        requires_admin: false,
        note: None,
        kind: CategoryKind::Directory {
            path: std::env::temp_dir(),
            filter: FileFilter::All,
        },
    });

    if let Some(root) = std::env::var_os("SystemRoot") {
        defs.push(CategoryDef {
            id: "windows_temp",
            label: "Тимчасові файли Windows",
            description: "Вміст C:\\Windows\\Temp, старший за 24 години",
            requires_admin: false,
            note: Some("Частина файлів може бути недоступною без прав адміністратора"),
            kind: CategoryKind::Directory {
                path: PathBuf::from(root).join("Temp"),
                filter: FileFilter::All,
            },
        });
    }

    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        let local = PathBuf::from(local);
        defs.push(CategoryDef {
            id: "crash_dumps",
            label: "Звіти про збої",
            description: "Дамп-файли аварійних завершень у %LOCALAPPDATA%\\CrashDumps",
            requires_admin: false,
            note: None,
            kind: CategoryKind::Directory {
                path: local.join("CrashDumps"),
                filter: FileFilter::All,
            },
        });
        defs.push(CategoryDef {
            id: "thumb_cache",
            label: "Кеш мініатюр",
            description: "Файли thumbcache_*.db у профілі користувача",
            requires_admin: false,
            note: Some("Кеш мініатюр відновиться автоматично"),
            kind: CategoryKind::Directory {
                path: local.join("Microsoft").join("Windows").join("Explorer"),
                filter: FileFilter::ThumbCache,
            },
        });
    }

    defs.push(CategoryDef {
        id: "recycle_bin",
        label: "Кошик",
        description: "Файли, переміщені в кошик Windows",
        requires_admin: false,
        note: Some("Очищення кошика незворотне"),
        kind: CategoryKind::RecycleBin,
    });

    defs
}

pub fn is_old_enough(modified: SystemTime, now: SystemTime) -> bool {
    now.duration_since(modified)
        .map(|age| age >= DAY)
        .unwrap_or(false)
}

pub fn is_thumb_cache_file(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.starts_with("thumbcache_") && lower.ends_with(".db")
}

fn matches_filter(name: &str, filter: FileFilter) -> bool {
    match filter {
        FileFilter::All => true,
        FileFilter::ThumbCache => is_thumb_cache_file(name),
    }
}

fn is_reparse_point(entry: &DirEntry) -> bool {
    entry
        .path()
        .symlink_metadata()
        .map(|metadata| metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0)
        .unwrap_or(false)
}

fn walk_directory(
    path: &Path,
    filter: FileFilter,
) -> impl Iterator<Item = Result<DirEntry, walkdir::Error>> {
    let max_depth = match filter {
        FileFilter::All => usize::MAX,
        FileFilter::ThumbCache => 1,
    };
    WalkDir::new(path)
        .follow_links(false)
        .max_depth(max_depth)
        .into_iter()
        .filter_entry(|entry| {
            if entry.depth() == 0 {
                return true;
            }
            if entry.file_type().is_symlink() || is_reparse_point(entry) {
                return false;
            }
            true
        })
}

fn scan_directory(path: &Path, filter: FileFilter) -> (u64, u64, bool) {
    if !path.is_dir() {
        return (0, 0, false);
    }
    let now = SystemTime::now();
    let mut files = 0u64;
    let mut bytes = 0u64;
    for entry in walk_directory(path, filter).flatten() {
        if !entry.file_type().is_file() {
            continue;
        }
        if !matches_filter(&entry.file_name().to_string_lossy(), filter) {
            continue;
        }
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        let Ok(modified) = metadata.modified() else {
            continue;
        };
        if is_old_enough(modified, now) {
            files += 1;
            bytes = bytes.saturating_add(metadata.len());
        }
    }
    (files, bytes, true)
}

pub fn scan_cleaner() -> CleanerScan {
    let mut categories = Vec::new();
    let mut total_bytes = 0u64;
    let mut total_files = 0u64;

    for def in category_defs() {
        let (file_count, bytes, available) = match &def.kind {
            CategoryKind::Directory { path, filter } => scan_directory(path, *filter),
            CategoryKind::RecycleBin => {
                let (bytes, items) = windows_api::query_recycle_bin();
                (items, bytes, true)
            }
        };
        total_bytes = total_bytes.saturating_add(bytes);
        total_files = total_files.saturating_add(file_count);
        categories.push(CleanerCategory {
            id: def.id.to_string(),
            label: def.label.to_string(),
            description: def.description.to_string(),
            file_count,
            total_bytes: bytes,
            requires_admin: def.requires_admin,
            available,
            note: def.note.map(|note| note.to_string()),
        });
    }

    CleanerScan {
        categories,
        total_bytes,
        total_files,
        scanned_at_ms: now_ms(),
    }
}

fn clean_directory(
    id: &str,
    path: &Path,
    filter: FileFilter,
    errors: &mut Vec<String>,
) -> CategoryCleanResult {
    let mut result = CategoryCleanResult {
        id: id.to_string(),
        ..CategoryCleanResult::default()
    };
    if !path.is_dir() {
        result.error = Some("Папка недоступна".to_string());
        return result;
    }

    let now = SystemTime::now();
    let mut directories: Vec<PathBuf> = Vec::new();
    for entry in walk_directory(path, filter).flatten() {
        if entry.file_type().is_dir() {
            if entry.depth() > 0 {
                directories.push(entry.path().to_path_buf());
            }
            continue;
        }
        if !entry.file_type().is_file() {
            continue;
        }
        if !matches_filter(&entry.file_name().to_string_lossy(), filter) {
            continue;
        }
        let Ok(metadata) = entry.metadata() else {
            result.skipped_files += 1;
            continue;
        };
        let Ok(modified) = metadata.modified() else {
            result.skipped_files += 1;
            continue;
        };
        if !is_old_enough(modified, now) {
            continue;
        }
        let size = metadata.len();
        match std::fs::remove_file(entry.path()) {
            Ok(()) => {
                result.deleted_files += 1;
                result.freed_bytes = result.freed_bytes.saturating_add(size);
            }
            Err(err) => {
                result.skipped_files += 1;
                if errors.len() < 8 {
                    errors.push(format!(
                        "{}: {err}",
                        entry.path().to_string_lossy()
                    ));
                }
            }
        }
    }

    // Remove empty subdirectories bottom-up; failures (non-empty, locked) are ignored.
    directories.sort_by_key(|dir| std::cmp::Reverse(dir.components().count()));
    for dir in directories {
        let _ = std::fs::remove_dir(dir);
    }

    result
}

fn clean_recycle_bin(errors: &mut Vec<String>) -> CategoryCleanResult {
    let (bytes, items) = windows_api::query_recycle_bin();
    let mut result = CategoryCleanResult {
        id: "recycle_bin".to_string(),
        ..CategoryCleanResult::default()
    };
    match windows_api::empty_recycle_bin() {
        Ok(()) => {
            result.freed_bytes = bytes;
            result.deleted_files = items;
        }
        Err(err) => {
            result.error = Some(err.message.clone());
            errors.push(err.message);
        }
    }
    result
}

pub fn clean_items(categories: &[String]) -> Result<CleanResult, AppError> {
    if categories.is_empty() {
        return Err(AppError::new(
            "NO_CATEGORIES",
            "Не вибрано жодної категорії для очищення.",
        ));
    }
    let defs = category_defs();
    let mut selected = Vec::new();
    for id in categories {
        let Some(def) = defs.iter().find(|def| def.id == id) else {
            return Err(AppError::new(
                "INVALID_CATEGORY",
                format!("Невідома категорія очищення: {id}"),
            ));
        };
        if !selected.iter().any(|existing: &CategoryDef| existing.id == def.id) {
            selected.push(def.clone());
        }
    }

    let mut result = CleanResult::default();
    for def in selected {
        let category_result = match &def.kind {
            CategoryKind::Directory { path, filter } => {
                clean_directory(def.id, path, *filter, &mut result.errors)
            }
            CategoryKind::RecycleBin => clean_recycle_bin(&mut result.errors),
        };
        result.freed_bytes = result.freed_bytes.saturating_add(category_result.freed_bytes);
        result.deleted_files += category_result.deleted_files;
        result.skipped_files += category_result.skipped_files;
        result.categories.push(category_result);
    }
    result.errors.truncate(10);
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_files_older_than_24_hours_are_eligible() {
        let now = SystemTime::now();
        assert!(is_old_enough(now - Duration::from_secs(25 * 3600), now));
        assert!(!is_old_enough(now - Duration::from_secs(23 * 3600), now));
        assert!(!is_old_enough(now + Duration::from_secs(60), now));
    }

    #[test]
    fn thumb_cache_filter_matches_only_thumbcache_db_files() {
        assert!(is_thumb_cache_file("thumbcache_256.db"));
        assert!(is_thumb_cache_file("THUMBCACHE_1024.DB"));
        assert!(!is_thumb_cache_file("iconcache_256.db"));
        assert!(!is_thumb_cache_file("thumbcache_256.db.tmp"));
    }

    #[test]
    fn unknown_category_is_rejected() {
        let err = clean_items(&["definitely_not_a_category".to_string()]).unwrap_err();
        assert_eq!(err.code, "INVALID_CATEGORY");
    }

    #[test]
    fn empty_selection_is_rejected() {
        let err = clean_items(&[]).unwrap_err();
        assert_eq!(err.code, "NO_CATEGORIES");
    }
}
