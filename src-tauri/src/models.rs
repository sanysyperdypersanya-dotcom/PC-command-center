use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CpuStats {
    pub usage_percent: f32,
    pub per_core: Vec<f32>,
    pub frequency_mhz: u64,
    pub brand: String,
    pub physical_cores: usize,
    pub logical_cores: usize,
    pub temperature_c: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct MemoryStats {
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub available_bytes: u64,
    pub swap_total_bytes: u64,
    pub swap_used_bytes: u64,
    pub usage_percent: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GpuStats {
    pub index: u32,
    pub name: String,
    pub temperature_c: Option<f32>,
    pub utilization_percent: Option<f32>,
    pub memory_utilization_percent: Option<f32>,
    pub vram_total_bytes: u64,
    pub vram_used_bytes: u64,
    pub power_watts: Option<f32>,
    pub power_limit_watts: Option<f32>,
    pub fan_percent: Option<f32>,
    pub clock_mhz: Option<u32>,
    pub memory_clock_mhz: Option<u32>,
    pub pci_bus_id: Option<String>,
    pub driver_version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DiskStats {
    pub name: String,
    pub mount_point: String,
    pub file_system: String,
    pub total_bytes: u64,
    pub available_bytes: u64,
    pub used_bytes: u64,
    pub usage_percent: f32,
    pub is_removable: bool,
    pub is_system: bool,
    pub kind: String,
}

/// Physical storage device details assembled from the Windows Storage WMI
/// provider (`MSFT_PhysicalDisk`, `MSFT_Disk`, `MSFT_Partition`).
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PhysicalDisk {
    /// Windows disk number as a string (`MSFT_PhysicalDisk.DeviceId`).
    pub device_id: String,
    pub model: String,
    /// Manufacturer reported by WMI, or the brand identified from the model name.
    pub manufacturer: String,
    pub serial_number: String,
    pub firmware_version: String,
    /// `SSD`, `HDD`, `SCM` or `Unspecified`.
    pub media_type: String,
    /// `NVMe`, `SATA`, `USB`, `RAID`, ...
    pub bus_type: String,
    /// `healthy`, `warning`, `unhealthy` or `unknown`.
    pub health: String,
    /// Windows operational status names, e.g. `["OK"]`.
    pub operational_status: Vec<String>,
    pub size_bytes: u64,
    /// Drive letters (`C:`) of the volumes hosted on this disk.
    pub volumes: Vec<String>,
    pub is_system: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct NetworkInterface {
    pub name: String,
    pub received_per_sec: f64,
    pub transmitted_per_sec: f64,
    pub total_received_bytes: u64,
    pub total_transmitted_bytes: u64,
    pub mac_address: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct NetworkStats {
    pub received_per_sec: f64,
    pub transmitted_per_sec: f64,
    pub total_received_bytes: u64,
    pub total_transmitted_bytes: u64,
    pub interfaces: Vec<NetworkInterface>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SystemBrief {
    pub hostname: String,
    pub user_name: String,
    pub os_name: String,
    pub os_version: String,
    pub kernel_version: String,
    pub uptime_secs: u64,
    pub process_count: usize,
    pub is_elevated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub timestamp_ms: u64,
    pub cpu: CpuStats,
    pub memory: MemoryStats,
    pub gpus: Vec<GpuStats>,
    pub gpu_error: Option<String>,
    pub disks: Vec<DiskStats>,
    pub network: NetworkStats,
    pub system: SystemBrief,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct HistoryPoint {
    pub t: u64,
    pub cpu: f32,
    pub ram: f32,
    pub gpu: f32,
    pub gpu_temp: Option<f32>,
    pub cpu_temp: Option<f32>,
    pub net_rx: f64,
    pub net_tx: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct MemoryModule {
    pub slot: String,
    pub manufacturer: String,
    pub part_number: String,
    pub capacity_bytes: u64,
    pub speed_mhz: u32,
    pub configured_speed_mhz: u32,
    pub memory_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BoardInfo {
    pub manufacturer: String,
    pub product: String,
    pub version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BiosInfo {
    pub vendor: String,
    pub version: String,
    pub release_date: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CpuDetail {
    pub brand: String,
    pub vendor: String,
    pub physical_cores: usize,
    pub logical_cores: usize,
    pub base_frequency_mhz: u64,
    pub current_frequency_mhz: u64,
    pub usage_percent: f32,
    pub per_core: Vec<f32>,
    pub temperature_c: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub hostname: String,
    pub user_name: String,
    pub os_name: String,
    pub os_version: String,
    pub os_build: String,
    pub os_edition: String,
    pub kernel_version: String,
    pub architecture: String,
    pub uptime_secs: u64,
    pub boot_time: u64,
    pub process_count: usize,
    pub thread_count: Option<u32>,
    pub handle_count: Option<u32>,
    pub is_elevated: bool,
    pub app_version: String,
    pub data_dir: String,
    pub db_path: String,
    pub cpu: CpuDetail,
    pub memory: MemoryStats,
    pub gpus: Vec<GpuStats>,
    pub gpu_error: Option<String>,
    pub disks: Vec<DiskStats>,
    pub network: NetworkStats,
    pub physical_disks: Vec<PhysicalDisk>,
    pub memory_modules: Vec<MemoryModule>,
    pub motherboard: Option<BoardInfo>,
    pub bios: Option<BiosInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProcessInfo {
    pub pid: u32,
    pub name: String,
    pub cpu_percent: f32,
    pub memory_bytes: u64,
    pub virtual_memory_bytes: u64,
    pub status: String,
    pub exe: Option<String>,
    pub cmd: Option<String>,
    pub user: Option<String>,
    pub start_time: u64,
    pub run_time_secs: u64,
    pub parent_pid: Option<u32>,
    pub protected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct StartupEntry {
    pub id: String,
    pub name: String,
    pub command: String,
    pub location: String,
    pub scope: String,
    pub source: String,
    pub enabled: bool,
    pub can_toggle: bool,
    pub locked_reason: Option<String>,
    pub file_exists: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LargeFile {
    pub path: String,
    pub name: String,
    pub size_bytes: u64,
    pub modified_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    pub root: String,
    pub min_size_bytes: u64,
    pub files: Vec<LargeFile>,
    pub scanned_files: u64,
    pub matched_files: u64,
    pub elapsed_ms: u64,
    pub cancelled: bool,
    pub errors: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ScanProgress {
    pub scanned: u64,
    pub matched: u64,
    pub current_path: String,
    pub done: bool,
    pub cancelled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CleanerCategory {
    pub id: String,
    pub label: String,
    pub description: String,
    pub file_count: u64,
    pub total_bytes: u64,
    pub requires_admin: bool,
    pub available: bool,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CleanerScan {
    pub categories: Vec<CleanerCategory>,
    pub total_bytes: u64,
    pub total_files: u64,
    pub scanned_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CategoryCleanResult {
    pub id: String,
    pub freed_bytes: u64,
    pub deleted_files: u64,
    pub skipped_files: u64,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CleanResult {
    pub freed_bytes: u64,
    pub deleted_files: u64,
    pub skipped_files: u64,
    pub categories: Vec<CategoryCleanResult>,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ToolInfo {
    pub id: String,
    pub name: String,
    pub description: String,
    pub category: String,
    pub icon: String,
    pub requires_admin: bool,
    pub available: bool,
    pub path_hint: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub theme: String,
    pub language: String,
    pub refresh_ms: u64,
    pub start_with_windows: bool,
    pub minimize_to_tray: bool,
    pub tray_enabled: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: "midnight".to_string(),
            language: "uk".to_string(),
            refresh_ms: 1000,
            start_with_windows: false,
            minimize_to_tray: false,
            tray_enabled: true,
        }
    }
}
