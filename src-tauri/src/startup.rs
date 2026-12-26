use crate::error::AppError;
use crate::models::StartupEntry;
use crate::settings::AUTOSTART_VALUE_NAME;
use crate::util::{expand_env_vars, extract_executable, now_ms};
use crate::windows_api;
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::hash_map::DefaultHasher;
use std::collections::HashSet;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use winreg::enums::*;
use winreg::RegKey;

const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_KEY_WOW: &str = r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Hive {
    CurrentUser,
    LocalMachine,
}

#[derive(Debug, Clone, Copy)]
struct RegistryLocation {
    key: &'static str,
    hive: Hive,
    scope: &'static str,
    label: &'static str,
}

const REGISTRY_LOCATIONS: [RegistryLocation; 3] = [
    RegistryLocation {
        key: RUN_KEY,
        hive: Hive::CurrentUser,
        scope: "user",
        label: r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
    },
    RegistryLocation {
        key: RUN_KEY,
        hive: Hive::LocalMachine,
        scope: "system",
        label: r"HKLM\Software\Microsoft\Windows\CurrentVersion\Run",
    },
    RegistryLocation {
        key: RUN_KEY_WOW,
        hive: Hive::LocalMachine,
        scope: "system",
        label: r"HKLM\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run",
    },
];

#[derive(Debug, Clone)]
struct DisabledRow {
    id: String,
    name: String,
    command: String,
    location: String,
    scope: String,
    source: String,
    original_path: Option<String>,
}

fn make_id(source: &str, scope: &str, location: &str, name: &str) -> String {
    let mut hasher = DefaultHasher::new();
    source.hash(&mut hasher);
    scope.hash(&mut hasher);
    location.hash(&mut hasher);
    name.hash(&mut hasher);
    let prefix = if source == "registry" { "reg" } else { "folder" };
    format!("{prefix}-{:016x}", hasher.finish())
}

fn hive_key(hive: Hive) -> RegKey {
    match hive {
        Hive::CurrentUser => RegKey::predef(HKEY_CURRENT_USER),
        Hive::LocalMachine => RegKey::predef(HKEY_LOCAL_MACHINE),
    }
}

fn startup_folders() -> Vec<(PathBuf, &'static str, &'static str)> {
    let mut folders = Vec::new();
    if let Some(appdata) = std::env::var_os("APPDATA") {
        folders.push((
            PathBuf::from(appdata)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs")
                .join("Startup"),
            "user",
            "Startup folder (user)",
        ));
    }
    if let Some(program_data) = std::env::var_os("PROGRAMDATA") {
        folders.push((
            PathBuf::from(program_data)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs")
                .join("Startup"),
            "system",
            "Startup folder (all users)",
        ));
    }
    folders
}

fn disabled_dir(scope: &str) -> Result<PathBuf, AppError> {
    let base = if scope == "system" {
        std::env::var_os("PROGRAMDATA")
            .map(PathBuf::from)
            .ok_or_else(|| AppError::new("STARTUP_FAILED", "Змінна PROGRAMDATA недоступна"))?
    } else {
        std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .ok_or_else(|| AppError::new("STARTUP_FAILED", "Змінна APPDATA недоступна"))?
    };
    Ok(base
        .join("PC Command Center")
        .join("disabled_startup")
        .join(scope))
}

fn disabled_file_path(row: &DisabledRow) -> Result<PathBuf, AppError> {
    let file_name = row
        .original_path
        .as_deref()
        .and_then(|path| Path::new(path).file_name())
        .map(|name| name.to_os_string())
        .unwrap_or_else(|| std::ffi::OsString::from(&row.name));
    Ok(disabled_dir(&row.scope)?.join(file_name))
}

fn command_file_exists(command: &str) -> Option<bool> {
    let executable = extract_executable(command)?;
    let expanded = expand_env_vars(&executable);
    Some(Path::new(&expanded).is_file())
}

fn load_disabled_rows(conn: &Connection) -> Result<Vec<DisabledRow>, AppError> {
    let mut statement = conn.prepare(
        "SELECT id, name, command, location, scope, source, original_path
         FROM disabled_startup ORDER BY name COLLATE NOCASE",
    )?;
    let rows = statement
        .query_map([], |row| {
            Ok(DisabledRow {
                id: row.get(0)?,
                name: row.get(1)?,
                command: row.get(2)?,
                location: row.get(3)?,
                scope: row.get(4)?,
                source: row.get(5)?,
                original_path: row.get(6)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

fn load_disabled_row(conn: &Connection, id: &str) -> Result<Option<DisabledRow>, AppError> {
    let row = conn
        .query_row(
            "SELECT id, name, command, location, scope, source, original_path
             FROM disabled_startup WHERE id = ?1",
            params![id],
            |row| {
                Ok(DisabledRow {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    command: row.get(2)?,
                    location: row.get(3)?,
                    scope: row.get(4)?,
                    source: row.get(5)?,
                    original_path: row.get(6)?,
                })
            },
        )
        .optional()?;
    Ok(row)
}

fn collect_enabled_entries(elevated: bool) -> Vec<StartupEntry> {
    let mut entries = Vec::new();

    for location in REGISTRY_LOCATIONS {
        let root = hive_key(location.hive);
        let Ok(key) = root.open_subkey_with_flags(location.key, KEY_READ) else {
            continue;
        };
        let can_toggle = location.scope == "user" || elevated;
        for value in key.enum_values().flatten() {
            let name = value.0;
            if name.is_empty() || name == AUTOSTART_VALUE_NAME {
                continue;
            }
            let Ok(command) = key.get_value::<String, _>(&name) else {
                continue;
            };
            let id = make_id("registry", location.scope, location.label, &name);
            entries.push(StartupEntry {
                id,
                name,
                command: command.clone(),
                location: location.label.to_string(),
                scope: location.scope.to_string(),
                source: "registry".to_string(),
                enabled: true,
                can_toggle,
                locked_reason: (!can_toggle)
                    .then(|| "Потрібні права адміністратора".to_string()),
                file_exists: command_file_exists(&command),
            });
        }
    }

    for (folder, scope, label) in startup_folders() {
        let can_toggle = scope == "user" || elevated;
        let Ok(read_dir) = std::fs::read_dir(&folder) else {
            continue;
        };
        for entry in read_dir.flatten() {
            let path = entry.path();
            let Ok(metadata) = entry.metadata() else {
                continue;
            };
            if !metadata.is_file() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if name.eq_ignore_ascii_case("desktop.ini") {
                continue;
            }
            let command = path.to_string_lossy().to_string();
            let location = folder.to_string_lossy().to_string();
            let id = make_id("folder", scope, &location, &name);
            entries.push(StartupEntry {
                id,
                name,
                command,
                location: label.to_string(),
                scope: scope.to_string(),
                source: "folder".to_string(),
                enabled: true,
                can_toggle,
                locked_reason: (!can_toggle)
                    .then(|| "Потрібні права адміністратора".to_string()),
                file_exists: Some(true),
            });
        }
    }

    entries
}

pub fn get_startup_entries(conn: &Connection) -> Result<Vec<StartupEntry>, AppError> {
    let elevated = windows_api::is_elevated();
    let mut entries = collect_enabled_entries(elevated);
    let enabled_ids: HashSet<String> = entries.iter().map(|entry| entry.id.clone()).collect();
    let disabled_rows = load_disabled_rows(conn)?;

    for row in disabled_rows {
        // If the user re-enabled the entry outside the app, drop the stale backup row.
        if enabled_ids.contains(&row.id) {
            conn.execute("DELETE FROM disabled_startup WHERE id = ?1", params![row.id])?;
            continue;
        }
        let can_toggle = row.scope == "user" || elevated;
        let file_exists = if row.source == "folder" {
            disabled_file_path(&row).ok().map(|path| path.is_file())
        } else {
            command_file_exists(&row.command)
        };
        entries.push(StartupEntry {
            id: row.id,
            name: row.name,
            command: row.command,
            location: row.location,
            scope: row.scope,
            source: row.source,
            enabled: false,
            can_toggle,
            locked_reason: (!can_toggle).then(|| "Потрібні права адміністратора".to_string()),
            file_exists,
        });
    }

    entries.sort_by(|a, b| {
        b.enabled
            .cmp(&a.enabled)
            .then_with(|| a.scope.cmp(&b.scope))
            .then_with(|| a.location.cmp(&b.location))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(entries)
}

fn disable_registry(location: &str, name: &str, command: &str) -> Result<(), AppError> {
    let Some(location_def) = REGISTRY_LOCATIONS
        .iter()
        .find(|candidate| candidate.label == location)
    else {
        return Err(AppError::new(
            "STARTUP_FAILED",
            "Невідоме розташування запису автозапуску.",
        ));
    };
    let root = hive_key(location_def.hive);
    let key = root
        .open_subkey_with_flags(location_def.key, KEY_READ | KEY_SET_VALUE)
        .map_err(|err| {
            AppError::new(
                "ADMIN_REQUIRED",
                format!("Не вдалося відкрити ключ реєстру для зміни: {err}"),
            )
        })?;
    let current: String = key.get_value(name).map_err(|err| {
        AppError::new(
            "STARTUP_FAILED",
            format!("Запис автозапуску не знайдено: {err}"),
        )
    })?;
    if current != command {
        return Err(AppError::new(
            "STARTUP_CHANGED",
            "Запис автозапуску змінився зовні. Оновіть список і спробуйте ще раз.",
        ));
    }
    key.delete_value(name).map_err(|err| {
        AppError::new(
            "STARTUP_FAILED",
            format!("Не вдалося вимкнути запис автозапуску: {err}"),
        )
    })?;
    Ok(())
}

fn enable_registry(location: &str, name: &str, command: &str) -> Result<(), AppError> {
    let Some(location_def) = REGISTRY_LOCATIONS
        .iter()
        .find(|candidate| candidate.label == location)
    else {
        return Err(AppError::new(
            "STARTUP_FAILED",
            "Невідоме розташування запису автозапуску.",
        ));
    };
    let root = hive_key(location_def.hive);
    let key = root
        .open_subkey_with_flags(location_def.key, KEY_SET_VALUE)
        .map_err(|err| {
            AppError::new(
                "ADMIN_REQUIRED",
                format!("Не вдалося відкрити ключ реєстру для зміни: {err}"),
            )
        })?;
    key.set_value(name, &command).map_err(|err| {
        AppError::new(
            "STARTUP_FAILED",
            format!("Не вдалося відновити запис автозапуску: {err}"),
        )
    })?;
    Ok(())
}

fn move_file(source: &Path, destination: &Path) -> Result<(), AppError> {
    if let Some(parent) = destination.parent() {
        std::fs::create_dir_all(parent)?;
    }
    match std::fs::rename(source, destination) {
        Ok(()) => Ok(()),
        Err(_) => {
            std::fs::copy(source, destination)?;
            std::fs::remove_file(source)?;
            Ok(())
        }
    }
}

pub fn set_startup_enabled(
    conn: &Connection,
    id: &str,
    enabled: bool,
) -> Result<Vec<StartupEntry>, AppError> {
    let entries = get_startup_entries(conn)?;
    let Some(entry) = entries.iter().find(|entry| entry.id == id) else {
        return Err(AppError::new(
            "STARTUP_NOT_FOUND",
            "Запис автозапуску не знайдено. Оновіть список.",
        ));
    };
    if entry.enabled == enabled {
        return Ok(entries);
    }
    if !entry.can_toggle {
        return Err(AppError::new(
            "ADMIN_REQUIRED",
            "Для зміни системного запису автозапуску потрібні права адміністратора.",
        ));
    }

    if enabled {
        let row = load_disabled_row(conn, id)?.ok_or_else(|| {
            AppError::new(
                "STARTUP_NOT_FOUND",
                "Резервну копію запису автозапуску не знайдено.",
            )
        })?;
        if row.source == "registry" {
            enable_registry(&row.location, &row.name, &row.command)?;
        } else {
            let original = row.original_path.as_deref().ok_or_else(|| {
                AppError::new("STARTUP_FAILED", "Невідомий оригінальний шлях файлу.")
            })?;
            let disabled = disabled_file_path(&row)?;
            if !disabled.is_file() {
                return Err(AppError::new(
                    "STARTUP_FAILED",
                    "Резервну копію файлу автозапуску не знайдено.",
                ));
            }
            let original_path = PathBuf::from(original);
            if original_path.exists() {
                return Err(AppError::new(
                    "STARTUP_FAILED",
                    "Файл уже існує на оригінальному місці. Видаліть дублікат і спробуйте ще раз.",
                ));
            }
            move_file(&disabled, &original_path)?;
        }
        conn.execute("DELETE FROM disabled_startup WHERE id = ?1", params![id])?;
    } else {
        if entry.source == "registry" {
            disable_registry(&entry.location, &entry.name, &entry.command)?;
            conn.execute(
                "INSERT OR REPLACE INTO disabled_startup
                 (id, name, command, location, scope, source, original_path, disabled_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, ?7)",
                params![
                    entry.id,
                    entry.name,
                    entry.command,
                    entry.location,
                    entry.scope,
                    entry.source,
                    now_ms() as i64
                ],
            )?;
        } else {
            let original = PathBuf::from(&entry.command);
            let disabled = disabled_dir(&entry.scope)?.join(
                original
                    .file_name()
                    .ok_or_else(|| AppError::new("STARTUP_FAILED", "Некоректний шлях файлу."))?,
            );
            if disabled.exists() {
                return Err(AppError::new(
                    "STARTUP_FAILED",
                    "Резервна копія з такою назвою вже існує. Відновіть або видаліть її вручну.",
                ));
            }
            move_file(&original, &disabled)?;
            conn.execute(
                "INSERT OR REPLACE INTO disabled_startup
                 (id, name, command, location, scope, source, original_path, disabled_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    entry.id,
                    entry.name,
                    entry.command,
                    entry.location,
                    entry.scope,
                    entry.source,
                    entry.command,
                    now_ms() as i64
                ],
            )?;
        }
    }

    get_startup_entries(conn)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_are_stable_and_scoped() {
        let a = make_id("registry", "user", "HKCU\\Run", "Steam");
        let b = make_id("registry", "user", "HKCU\\Run", "Steam");
        let c = make_id("registry", "system", "HKCU\\Run", "Steam");
        assert_eq!(a, b);
        assert_ne!(a, c);
        assert!(a.starts_with("reg-"));
    }

    #[test]
    fn folder_ids_use_folder_prefix() {
        let id = make_id("folder", "user", "C:\\Startup", "app.lnk");
        assert!(id.starts_with("folder-"));
    }

    #[test]
    fn disabled_file_path_uses_original_file_name() {
        let row = DisabledRow {
            id: "folder-1".into(),
            name: "app.lnk".into(),
            command: "C:\\Users\\Test\\Startup\\app.lnk".into(),
            location: "Startup folder (user)".into(),
            scope: "user".into(),
            source: "folder".into(),
            original_path: Some("C:\\Users\\Test\\Startup\\app.lnk".into()),
        };
        let path = disabled_file_path(&row).unwrap();
        assert_eq!(path.file_name().unwrap(), "app.lnk");
        assert!(path.to_string_lossy().contains("disabled_startup"));
    }

    #[test]
    fn command_file_exists_handles_missing_paths() {
        assert_eq!(command_file_exists("C:\\definitely\\missing\\app.exe --flag"), Some(false));
        assert_eq!(command_file_exists(""), None);
    }
}
