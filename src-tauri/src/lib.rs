mod cleaner;
mod error;
mod models;
mod monitor;
mod processes;
mod report;
mod settings;
mod startup;
mod state;
mod storage;
mod system_info;
mod tools;
mod util;
mod windows_api;

use crate::error::AppError;
use crate::models::*;
use crate::state::AppState;
use rusqlite::Connection;
use std::sync::atomic::Ordering;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, State, WindowEvent};
use tracing_subscriber::EnvFilter;

#[tauri::command]
async fn get_snapshot(state: State<'_, AppState>) -> Result<Snapshot, AppError> {
    let guard = state
        .monitor
        .read()
        .map_err(|_| AppError::internal("Не вдалося прочитати знімок системи"))?;
    Ok(guard.snapshot.clone())
}

#[tauri::command]
async fn get_history(state: State<'_, AppState>) -> Result<Vec<HistoryPoint>, AppError> {
    let guard = state
        .monitor
        .read()
        .map_err(|_| AppError::internal("Не вдалося прочитати історію моніторингу"))?;
    Ok(guard.history.iter().cloned().collect())
}

#[tauri::command]
async fn get_processes(state: State<'_, AppState>) -> Result<Vec<ProcessInfo>, AppError> {
    let process_sys = state.process_sys.clone();
    tokio::task::spawn_blocking(move || processes::get_processes(&process_sys))
        .await
        .map_err(|err| AppError::internal(format!("Помилка отримання процесів: {err}")))?
}

#[tauri::command]
async fn terminate_process(
    state: State<'_, AppState>,
    pid: u32,
    force: bool,
) -> Result<(), AppError> {
    let process_sys = state.process_sys.clone();
    tokio::task::spawn_blocking(move || processes::terminate_process(&process_sys, pid, force))
        .await
        .map_err(|err| AppError::internal(format!("Помилка завершення процесу: {err}")))?
}

#[tauri::command]
async fn get_startup_entries(state: State<'_, AppState>) -> Result<Vec<StartupEntry>, AppError> {
    let db = state.db.clone();
    tokio::task::spawn_blocking(move || {
        let conn = db
            .lock()
            .map_err(|_| AppError::internal("Не вдалося отримати доступ до бази даних"))?;
        startup::get_startup_entries(&conn)
    })
    .await
    .map_err(|err| AppError::internal(format!("Помилка читання автозапуску: {err}")))?
}

#[tauri::command]
async fn set_startup_enabled(
    state: State<'_, AppState>,
    id: String,
    enabled: bool,
) -> Result<Vec<StartupEntry>, AppError> {
    let db = state.db.clone();
    tokio::task::spawn_blocking(move || {
        let conn = db
            .lock()
            .map_err(|_| AppError::internal("Не вдалося отримати доступ до бази даних"))?;
        startup::set_startup_enabled(&conn, &id, enabled)
    })
    .await
    .map_err(|err| AppError::internal(format!("Помилка зміни автозапуску: {err}")))?
}

#[tauri::command]
async fn get_disks() -> Result<Vec<DiskStats>, AppError> {
    tokio::task::spawn_blocking(storage::disks_snapshot)
        .await
        .map_err(|err| AppError::internal(format!("Помилка читання дисків: {err}")))
}

#[tauri::command]
async fn scan_large_files(
    app: AppHandle,
    state: State<'_, AppState>,
    root: String,
    min_size_mb: u64,
    limit: usize,
) -> Result<ScanResult, AppError> {
    storage::scan_large_files(app, state, root, min_size_mb, limit).await
}

#[tauri::command]
async fn cancel_large_file_scan(state: State<'_, AppState>) -> Result<bool, AppError> {
    Ok(storage::cancel_large_file_scan(state.inner()))
}

#[tauri::command]
async fn reveal_in_explorer(path: String) -> Result<(), AppError> {
    tokio::task::spawn_blocking(move || storage::reveal_in_explorer(&path))
        .await
        .map_err(|err| AppError::internal(format!("Помилка відкриття Провідника: {err}")))?
}

#[tauri::command]
async fn scan_cleaner() -> Result<CleanerScan, AppError> {
    tokio::task::spawn_blocking(cleaner::scan_cleaner)
        .await
        .map_err(|err| AppError::internal(format!("Помилка сканування очищення: {err}")))
}

#[tauri::command]
async fn clean_items(categories: Vec<String>) -> Result<CleanResult, AppError> {
    tokio::task::spawn_blocking(move || cleaner::clean_items(&categories))
        .await
        .map_err(|err| AppError::internal(format!("Помилка очищення: {err}")))?
}

#[tauri::command]
async fn get_tools() -> Result<Vec<ToolInfo>, AppError> {
    tokio::task::spawn_blocking(tools::get_tools)
        .await
        .map_err(|err| AppError::internal(format!("Помилка читання інструментів: {err}")))
}

#[tauri::command]
async fn launch_tool(id: String) -> Result<(), AppError> {
    tokio::task::spawn_blocking(move || tools::launch_tool(&id))
        .await
        .map_err(|err| AppError::internal(format!("Помилка запуску інструмента: {err}")))?
}

#[tauri::command]
async fn get_settings(state: State<'_, AppState>) -> Result<Settings, AppError> {
    let guard = state
        .settings
        .read()
        .map_err(|_| AppError::internal("Не вдалося прочитати налаштування"))?;
    Ok(guard.clone())
}

#[tauri::command]
async fn update_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    settings: Settings,
) -> Result<Settings, AppError> {
    let validated = settings::validate_settings(settings);
    let previous = state
        .settings
        .read()
        .map_err(|_| AppError::internal("Не вдалося прочитати налаштування"))?
        .clone();

    if previous.start_with_windows != validated.start_with_windows {
        settings::apply_autostart(validated.start_with_windows)?;
    }

    {
        let conn = state
            .db
            .lock()
            .map_err(|_| AppError::internal("Не вдалося отримати доступ до бази даних"))?;
        settings::save_settings(&conn, &validated)?;
    }

    {
        let mut guard = state
            .settings
            .write()
            .map_err(|_| AppError::internal("Не вдалося оновити налаштування"))?;
        *guard = validated.clone();
    }

    if let Some(tray) = app.tray_by_id("main") {
        tray.set_visible(validated.tray_enabled)?;
    }

    Ok(validated)
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Show PC Command Center", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &quit])?;

    let mut builder = TrayIconBuilder::with_id("main")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("PC Command Center")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main_window(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| match event {
            TrayIconEvent::DoubleClick { .. } => show_main_window(tray.app_handle()),
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } => show_main_window(tray.app_handle()),
            _ => {}
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

pub fn run() {
    let _ = tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")))
        .with_target(false)
        .try_init();

    tauri::Builder::default()
        // Launching the app again (taskbar, shortcut, autostart) focuses the
        // existing window instead of starting a duplicate instance/tray icon.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            settings::ensure_data_dir(&data_dir)?;
            let db_path = data_dir.join("data.db");
            let conn = Connection::open(&db_path)?;
            settings::init_db(&conn)?;
            let state = AppState::new(
                conn,
                db_path,
                data_dir,
                app.package_info().version.to_string(),
            )?;

            let monitor = state.monitor.clone();
            let settings_arc = state.settings.clone();
            app.manage(state);
            monitor::spawn_sampler(monitor);
            setup_tray(app)?;

            if let Some(window) = app.get_webview_window("main") {
                if let Ok(hwnd) = window.hwnd() {
                    windows_api::apply_window_chrome(hwnd.0 as isize);
                }

                let settings_for_close = settings_arc.clone();
                let window_for_close = window.clone();
                window.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        let should_hide = settings_for_close
                            .read()
                            .map(|settings| settings.minimize_to_tray && settings.tray_enabled)
                            .unwrap_or(false);
                        if should_hide {
                            api.prevent_close();
                            let _ = window_for_close.hide();
                        }
                    }
                });

                if std::env::args().any(|arg| arg == "--minimized") {
                    let tray_enabled = settings_arc
                        .read()
                        .map(|settings| settings.tray_enabled)
                        .unwrap_or(true);
                    if tray_enabled {
                        let _ = window.hide();
                    }
                }
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_snapshot,
            get_history,
            get_processes,
            terminate_process,
            get_startup_entries,
            set_startup_enabled,
            get_disks,
            scan_large_files,
            cancel_large_file_scan,
            reveal_in_explorer,
            scan_cleaner,
            clean_items,
            get_tools,
            launch_tool,
            get_settings,
            update_settings,
            system_info::get_system_info,
            report::export_report_pdf,
        ])
        .run(tauri::generate_context!())
        .expect("error while running PC Command Center");
}

#[allow(dead_code)]
fn _keep_imports_used() {
    let _ = Ordering::SeqCst;
}
