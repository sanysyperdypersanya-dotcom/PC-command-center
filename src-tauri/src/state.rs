use crate::error::AppError;
use crate::models::{HistoryPoint, Settings, Snapshot};
use crate::settings;
use rusqlite::Connection;
use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex, RwLock};
use sysinfo::System;

pub struct MonitorState {
    pub snapshot: Snapshot,
    pub history: VecDeque<HistoryPoint>,
}

#[derive(Clone)]
pub struct AppState {
    pub monitor: Arc<RwLock<MonitorState>>,
    pub db: Arc<Mutex<Connection>>,
    pub settings: Arc<RwLock<Settings>>,
    pub process_sys: Arc<Mutex<System>>,
    pub scan_cancel: Arc<AtomicBool>,
    pub scan_running: Arc<AtomicBool>,
    pub db_path: PathBuf,
    pub data_dir: PathBuf,
    pub app_version: String,
}

impl AppState {
    pub fn new(
        conn: Connection,
        db_path: PathBuf,
        data_dir: PathBuf,
        app_version: String,
    ) -> Result<Self, AppError> {
        let mut loaded = settings::load_settings(&conn)?;
        loaded.start_with_windows = settings::autostart_enabled();
        let loaded = settings::validate_settings(loaded);

        let process_sys = System::new_all()
            .map_err(|err| AppError::internal(format!("Не вдалося ініціалізувати sysinfo: {err}")))?;

        Ok(Self {
            monitor: Arc::new(RwLock::new(MonitorState {
                snapshot: Snapshot::default(),
                history: VecDeque::with_capacity(crate::monitor::HISTORY_CAPACITY),
            })),
            db: Arc::new(Mutex::new(conn)),
            settings: Arc::new(RwLock::new(loaded)),
            process_sys: Arc::new(Mutex::new(process_sys)),
            scan_cancel: Arc::new(AtomicBool::new(false)),
            scan_running: Arc::new(AtomicBool::new(false)),
            db_path,
            data_dir,
            app_version,
        })
    }
}
