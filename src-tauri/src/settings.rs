use crate::error::AppError;
use crate::models::Settings;
use rusqlite::{params, Connection, OptionalExtension};
use std::path::Path;
use winreg::enums::*;
use winreg::RegKey;

pub const AUTOSTART_VALUE_NAME: &str = "PCCommandCenter";
const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";

pub fn init_db(conn: &Connection) -> Result<(), AppError> {
    conn.execute_batch(
        r#"
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS disabled_startup (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            command TEXT NOT NULL,
            location TEXT NOT NULL,
            scope TEXT NOT NULL,
            source TEXT NOT NULL,
            original_path TEXT,
            disabled_at INTEGER NOT NULL
        );
        "#,
    )?;
    Ok(())
}

pub fn validate_settings(mut settings: Settings) -> Settings {
    if !matches!(
        settings.theme.as_str(),
        "midnight" | "violet" | "emerald" | "daylight"
    ) {
        settings.theme = "midnight".to_string();
    }
    if !matches!(settings.language.as_str(), "uk" | "en") {
        settings.language = "uk".to_string();
    }
    settings.refresh_ms = settings.refresh_ms.clamp(250, 10_000);
    if !settings.tray_enabled {
        settings.minimize_to_tray = false;
    }
    settings
}

pub fn load_settings(conn: &Connection) -> Result<Settings, AppError> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = 'app'",
            [],
            |row| row.get(0),
        )
        .optional()?;
    match raw {
        Some(json) => {
            let settings: Settings = serde_json::from_str(&json).unwrap_or_default();
            Ok(validate_settings(settings))
        }
        None => Ok(Settings::default()),
    }
}

pub fn save_settings(conn: &Connection, settings: &Settings) -> Result<(), AppError> {
    let json = serde_json::to_string(settings)?;
    conn.execute(
        "INSERT INTO settings (key, value) VALUES ('app', ?1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![json],
    )?;
    Ok(())
}

pub fn autostart_command() -> Result<String, AppError> {
    let exe = std::env::current_exe()
        .map_err(|err| AppError::new("AUTOSTART_FAILED", err.to_string()))?;
    Ok(format!("\"{}\" --minimized", exe.display()))
}

pub fn apply_autostart(enabled: bool) -> Result<(), AppError> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let key = hkcu
        .open_subkey_with_flags(RUN_KEY, KEY_SET_VALUE | KEY_QUERY_VALUE)
        .map_err(|err| {
            AppError::new(
                "AUTOSTART_FAILED",
                format!("Не вдалося відкрити ключ автозапуску: {err}"),
            )
        })?;
    if enabled {
        let command = autostart_command()?;
        key.set_value(AUTOSTART_VALUE_NAME, &command).map_err(|err| {
            AppError::new(
                "AUTOSTART_FAILED",
                format!("Не вдалося увімкнути автозапуск: {err}"),
            )
        })?;
    } else {
        match key.delete_value(AUTOSTART_VALUE_NAME) {
            Ok(()) => {}
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => {}
            Err(err) => {
                return Err(AppError::new(
                    "AUTOSTART_FAILED",
                    format!("Не вдалося вимкнути автозапуск: {err}"),
                ))
            }
        }
    }
    Ok(())
}

pub fn autostart_enabled() -> bool {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    hkcu.open_subkey(RUN_KEY)
        .ok()
        .and_then(|key| key.get_value::<String, _>(AUTOSTART_VALUE_NAME).ok())
        .is_some()
}

pub fn ensure_data_dir(path: &Path) -> Result<(), AppError> {
    std::fs::create_dir_all(path).map_err(|err| {
        AppError::new(
            "DATA_DIR_FAILED",
            format!("Не вдалося створити теку даних {}: {err}", path.display()),
        )
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn invalid_theme_and_language_fall_back() {
        let settings = Settings {
            theme: "neon".into(),
            language: "de".into(),
            refresh_ms: 10,
            start_with_windows: false,
            minimize_to_tray: true,
            tray_enabled: true,
        };
        let validated = validate_settings(settings);
        assert_eq!(validated.theme, "midnight");
        assert_eq!(validated.language, "uk");
        assert_eq!(validated.refresh_ms, 250);
    }

    #[test]
    fn disabling_tray_disables_minimize_to_tray() {
        let settings = Settings {
            tray_enabled: false,
            minimize_to_tray: true,
            ..Settings::default()
        };
        assert!(!validate_settings(settings).minimize_to_tray);
    }

    #[test]
    fn refresh_interval_is_clamped() {
        let settings = Settings {
            refresh_ms: 99_999,
            ..Settings::default()
        };
        assert_eq!(validate_settings(settings).refresh_ms, 10_000);
    }

    #[test]
    fn settings_round_trip_through_sqlite() {
        let conn = Connection::open_in_memory().unwrap();
        init_db(&conn).unwrap();
        let mut settings = Settings::default();
        settings.theme = "violet".into();
        settings.refresh_ms = 2000;
        save_settings(&conn, &settings).unwrap();
        let loaded = load_settings(&conn).unwrap();
        assert_eq!(loaded.theme, "violet");
        assert_eq!(loaded.refresh_ms, 2000);
    }
}
