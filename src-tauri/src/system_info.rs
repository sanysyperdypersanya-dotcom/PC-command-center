use crate::error::AppError;
use crate::models::*;
use crate::state::AppState;
use crate::windows_api;
use serde::Deserialize;
use std::collections::HashMap;
use std::mem::size_of;
use tauri::State;
use winreg::enums::*;
use winreg::RegKey;

const CURRENT_VERSION_KEY: &str = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion";
const BIOS_KEY: &str = r"HARDWARE\DESCRIPTION\System\BIOS";
const CPU_KEY: &str = r"HARDWARE\DESCRIPTION\System\CentralProcessor\0";
const STORAGE_NAMESPACE: &str = r"ROOT\Microsoft\Windows\Storage";

fn read_hklm_string(path: &str, value: &str) -> Option<String> {
    RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(path)
        .ok()?
        .get_value::<String, _>(value)
        .ok()
        .map(|text| text.trim().to_string())
        .filter(|text| !text.is_empty())
}

fn read_hklm_u32(path: &str, value: &str) -> Option<u32> {
    RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(path)
        .ok()?
        .get_value::<u32, _>(value)
        .ok()
}

pub fn normalize_os_name(product_name: &str, build: u32) -> String {
    if build >= 22_000 && product_name.starts_with("Windows 10") {
        product_name.replacen("Windows 10", "Windows 11", 1)
    } else if product_name.is_empty() {
        "Windows".to_string()
    } else {
        product_name.to_string()
    }
}

pub fn memory_type_name(code: u32) -> String {
    match code {
        20 => "DDR",
        21 => "DDR2",
        22 => "DDR2 FB-DIMM",
        24 => "DDR3",
        25 => "FBD2",
        26 => "DDR4",
        27 => "LPDDR",
        28 => "LPDDR2",
        29 => "LPDDR3",
        30 => "LPDDR4",
        34 => "DDR5",
        35 => "LPDDR5",
        36 => "LPDDR5X",
        _ => "Unknown",
    }
    .to_string()
}

#[derive(Debug, Deserialize)]
#[serde(rename = "Win32_PhysicalMemory")]
struct Win32PhysicalMemory {
    #[serde(rename = "Capacity")]
    capacity: Option<u64>,
    #[serde(rename = "Speed")]
    speed: Option<u32>,
    #[serde(rename = "ConfiguredClockSpeed")]
    configured_clock_speed: Option<u32>,
    #[serde(rename = "Manufacturer")]
    manufacturer: Option<String>,
    #[serde(rename = "PartNumber")]
    part_number: Option<String>,
    #[serde(rename = "DeviceLocator")]
    device_locator: Option<String>,
    #[serde(rename = "SMBIOSMemoryType")]
    smbios_memory_type: Option<u32>,
}

fn collect_memory_modules() -> Vec<MemoryModule> {
    let Ok(connection) = wmi::WMIConnection::new() else {
        return Vec::new();
    };
    let rows: Vec<Win32PhysicalMemory> = match connection.raw_query(
        "SELECT Capacity, Speed, ConfiguredClockSpeed, Manufacturer, PartNumber, DeviceLocator, SMBIOSMemoryType FROM Win32_PhysicalMemory",
    ) {
        Ok(rows) => rows,
        Err(_) => return Vec::new(),
    };
    rows.into_iter()
        .map(|row| MemoryModule {
            slot: row.device_locator.unwrap_or_else(|| "DIMM".to_string()).trim().to_string(),
            manufacturer: row
                .manufacturer
                .unwrap_or_default()
                .trim()
                .to_string(),
            part_number: row.part_number.unwrap_or_default().trim().to_string(),
            capacity_bytes: row.capacity.unwrap_or(0),
            speed_mhz: row.speed.unwrap_or(0),
            configured_speed_mhz: row.configured_clock_speed.unwrap_or(0),
            memory_type: memory_type_name(row.smbios_memory_type.unwrap_or(0)),
        })
        .collect()
}

/* --------------------------- Physical disks --------------------------- */

#[derive(Debug, Deserialize)]
#[serde(rename = "MSFT_PhysicalDisk")]
struct MsftPhysicalDisk {
    #[serde(rename = "DeviceId")]
    device_id: Option<String>,
    #[serde(rename = "FriendlyName")]
    friendly_name: Option<String>,
    #[serde(rename = "Manufacturer")]
    manufacturer: Option<String>,
    #[serde(rename = "Model")]
    model: Option<String>,
    #[serde(rename = "SerialNumber")]
    serial_number: Option<String>,
    #[serde(rename = "MediaType")]
    media_type: Option<u16>,
    #[serde(rename = "BusType")]
    bus_type: Option<u16>,
    #[serde(rename = "HealthStatus")]
    health_status: Option<u16>,
    #[serde(rename = "OperationalStatus")]
    operational_status: Option<Vec<u16>>,
    #[serde(rename = "Size")]
    size: Option<u64>,
    #[serde(rename = "FirmwareVersion")]
    firmware_version: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename = "MSFT_Disk")]
struct MsftDisk {
    #[serde(rename = "Number")]
    number: Option<u32>,
    #[serde(rename = "Manufacturer")]
    manufacturer: Option<String>,
    #[serde(rename = "Model")]
    model: Option<String>,
    #[serde(rename = "IsBoot")]
    is_boot: Option<bool>,
    #[serde(rename = "IsSystem")]
    is_system: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename = "MSFT_Partition")]
struct MsftPartition {
    #[serde(rename = "DiskNumber")]
    disk_number: Option<u32>,
    #[serde(rename = "AccessPaths")]
    access_paths: Option<Vec<String>>,
}

struct DiskMeta {
    is_boot: bool,
    is_system: bool,
    manufacturer: String,
    model: String,
}

/// `MSFT_PhysicalDisk.HealthStatus` (0 Healthy, 1 Warning, 2 Unhealthy,
/// 5 Unknown), refined with the operational status when Windows reports a
/// degraded or failing drive.
pub fn health_key(code: Option<u16>, operational: &[String]) -> &'static str {
    let op_has = |name: &str| {
        operational
            .iter()
            .any(|value| value.eq_ignore_ascii_case(name))
    };
    let degraded_ops = op_has("Predicting Failure") || op_has("Degraded") || op_has("Stressed");
    let failed_ops = op_has("Error")
        || op_has("Non-Recoverable Error")
        || op_has("Lost Communication")
        || op_has("No Contact")
        || op_has("No Response");
    match code {
        Some(2) => "unhealthy",
        Some(1) => "warning",
        Some(0) if failed_ops => "unhealthy",
        Some(0) if degraded_ops => "warning",
        Some(0) => "healthy",
        _ if failed_ops => "unhealthy",
        _ if degraded_ops => "warning",
        _ => "unknown",
    }
}

/// CIM `OperationalStatus` codes of `MSFT_PhysicalDisk` as readable names.
pub fn operational_status_names(codes: &[u16]) -> Vec<String> {
    let mut names: Vec<String> = Vec::new();
    for &code in codes {
        let name = match code {
            0 => "Unknown",
            1 => "Other",
            2 => "OK",
            3 => "Degraded",
            4 => "Stressed",
            5 => "Predicting Failure",
            6 => "Error",
            7 => "Non-Recoverable Error",
            8 => "Starting",
            9 => "Stopping",
            10 => "Stopped",
            11 => "In Service",
            12 => "No Contact",
            13 => "Lost Communication",
            14 => "No Response",
            15 => "Dormant",
            16 => "Completed",
            17 => "Power Mode",
            18 => "Relocated",
            _ => "Unknown",
        };
        if !names.iter().any(|existing| existing == name) {
            names.push(name.to_string());
        }
    }
    names
}

/// `MSFT_PhysicalDisk.MediaType` values.
pub fn media_type_name(code: u16) -> &'static str {
    match code {
        3 => "HDD",
        4 => "SSD",
        5 => "SCM",
        _ => "Unspecified",
    }
}

/// Windows `BusType` values used by `MSFT_PhysicalDisk.BusType`.
pub fn bus_type_name(code: u16) -> &'static str {
    match code {
        1 => "SCSI",
        2 => "ATAPI",
        3 => "ATA",
        4 => "IEEE 1394",
        5 => "SSA",
        6 => "Fibre Channel",
        7 => "USB",
        8 => "RAID",
        9 => "iSCSI",
        10 => "SAS",
        11 => "SATA",
        12 => "SD",
        13 => "MMC",
        14 => "Virtual",
        15 => "File Backed Virtual",
        16 => "Storage Spaces",
        17 => "NVMe",
        18 => "SCM",
        19 => "UFS",
        _ => "Unknown",
    }
}

/// Manufacturer as reported by WMI. Placeholder values such as
/// "(Standard disk drives)" are treated as missing.
pub fn clean_manufacturer(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.eq_ignore_ascii_case("(standard disk drives)")
        || trimmed.eq_ignore_ascii_case("standard disk drives")
        || trimmed.eq_ignore_ascii_case("unknown")
    {
        None
    } else {
        Some(trimmed.to_string())
    }
}

/// NVMe drives usually expose an empty `Manufacturer` in Windows Storage WMI,
/// while the model name starts with the vendor (e.g. `KINGSTON SNV3S1000G`).
/// Identify well-known brands from the model string as a fallback.
pub fn brand_from_model(model: &str) -> Option<&'static str> {
    let upper = model.trim().to_ascii_uppercase();
    if upper.is_empty() {
        return None;
    }
    let starts = |prefix: &str| upper.starts_with(prefix);
    let digit_at = |index: usize| {
        upper
            .as_bytes()
            .get(index)
            .is_some_and(|byte| byte.is_ascii_digit())
    };

    if starts("SK HYNIX") || starts("SK_HYNIX") {
        return Some("SK hynix");
    }
    if starts("KINGSTON") {
        return Some("Kingston");
    }
    if starts("SAMSUNG") {
        return Some("Samsung");
    }
    if starts("WESTERN DIGITAL")
        || starts("WDC ")
        || starts("WDC_")
        || starts("WD_")
        || starts("WD ")
        || (starts("WD") && digit_at(2))
    {
        return Some("Western Digital");
    }
    if starts("SEAGATE") || (starts("ST") && digit_at(2)) {
        return Some("Seagate");
    }
    if starts("TOSHIBA") {
        return Some("Toshiba");
    }
    if starts("SANDISK") {
        return Some("SanDisk");
    }
    if starts("CRUCIAL") || (starts("CT") && digit_at(2)) {
        return Some("Crucial");
    }
    if starts("MICRON") {
        return Some("Micron");
    }
    if starts("KIOXIA") {
        return Some("KIOXIA");
    }
    if starts("INTEL") {
        return Some("Intel");
    }
    if starts("HP ") || starts("HP_") || starts("HP-") || starts("HPE ") || starts("HPE_") {
        return Some("HP");
    }
    if starts("ADATA") {
        return Some("ADATA");
    }
    if starts("GOODRAM") {
        return Some("Goodram");
    }
    if starts("PATRIOT") {
        return Some("Patriot");
    }
    if starts("LEXAR") {
        return Some("Lexar");
    }
    if starts("NETAC") {
        return Some("Netac");
    }
    if starts("TRANSCEND") {
        return Some("Transcend");
    }
    if starts("PNY") {
        return Some("PNY");
    }
    if starts("CORSAIR") {
        return Some("Corsair");
    }
    if starts("SABRENT") {
        return Some("Sabrent");
    }
    if starts("PLEXTOR") {
        return Some("Plextor");
    }
    if starts("OCZ") {
        return Some("OCZ");
    }
    if starts("VERBATIM") {
        return Some("Verbatim");
    }
    if starts("SILICON POWER") || starts("SPCC") {
        return Some("Silicon Power");
    }
    if starts("HIKVISION") {
        return Some("Hikvision");
    }
    if starts("APACER") {
        return Some("Apacer");
    }
    if starts("TEAMGROUP") || starts("TEAM GROUP") || starts("T-FORCE") {
        return Some("TeamGroup");
    }
    if starts("FANXIANG") {
        return Some("Fanxiang");
    }
    if starts("ASUS") {
        return Some("ASUS");
    }
    if starts("GIGABYTE") {
        return Some("Gigabyte");
    }
    if starts("MSI") {
        return Some("MSI");
    }
    if starts("ACER") {
        return Some("Acer");
    }
    if starts("DELL") {
        return Some("Dell");
    }
    if starts("LENOVO") {
        return Some("Lenovo");
    }
    None
}

/// Trim whitespace and the trailing dot that Storage WMI appends to serials.
pub fn normalize_serial(raw: &str) -> String {
    raw.trim().trim_end_matches('.').trim().to_string()
}

/// Extract a drive letter (`C:`) from a partition access path such as `C:\`.
/// Volume GUID paths (`\\?\Volume{...}\`) and mount-point paths are ignored.
pub fn drive_letter_from_path(path: &str) -> Option<String> {
    let bytes = path.as_bytes();
    if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        Some(format!(
            "{}:",
            (bytes[0] as char).to_ascii_uppercase()
        ))
    } else {
        None
    }
}

fn first_non_empty<'a>(values: impl IntoIterator<Item = Option<&'a str>>) -> Option<&'a str> {
    values
        .into_iter()
        .flatten()
        .map(str::trim)
        .find(|value| !value.is_empty())
}

/// Collect physical disks with manufacturer, model, bus, firmware and health
/// from the Windows Storage WMI provider. Requires no administrator rights;
/// returns an empty list when the provider is unavailable.
fn collect_physical_disks() -> Vec<PhysicalDisk> {
    let Ok(connection) = wmi::WMIConnection::with_namespace_path(STORAGE_NAMESPACE) else {
        return Vec::new();
    };

    let rows: Vec<MsftPhysicalDisk> = match connection.raw_query(
        "SELECT DeviceId, FriendlyName, Manufacturer, Model, SerialNumber, MediaType, \
         BusType, HealthStatus, OperationalStatus, Size, FirmwareVersion FROM MSFT_PhysicalDisk",
    ) {
        Ok(rows) => rows,
        Err(_) => return Vec::new(),
    };

    let disk_rows: Vec<MsftDisk> = connection
        .raw_query("SELECT Number, Manufacturer, Model, IsBoot, IsSystem FROM MSFT_Disk")
        .unwrap_or_default();
    let partition_rows: Vec<MsftPartition> = connection
        .raw_query("SELECT DiskNumber, AccessPaths FROM MSFT_Partition")
        .unwrap_or_default();

    let mut meta_by_number: HashMap<u32, DiskMeta> = HashMap::new();
    for disk in disk_rows {
        let Some(number) = disk.number else { continue };
        meta_by_number.insert(
            number,
            DiskMeta {
                is_boot: disk.is_boot.unwrap_or(false),
                is_system: disk.is_system.unwrap_or(false),
                manufacturer: disk.manufacturer.unwrap_or_default().trim().to_string(),
                model: disk.model.unwrap_or_default().trim().to_string(),
            },
        );
    }

    let mut letters_by_number: HashMap<u32, Vec<String>> = HashMap::new();
    for partition in partition_rows {
        let Some(number) = partition.disk_number else {
            continue;
        };
        for path in partition.access_paths.unwrap_or_default() {
            if let Some(letter) = drive_letter_from_path(&path) {
                let entry = letters_by_number.entry(number).or_default();
                if !entry.contains(&letter) {
                    entry.push(letter);
                }
            }
        }
    }

    let mut disks: Vec<PhysicalDisk> = rows
        .into_iter()
        .map(|row| {
            let device_id = row.device_id.unwrap_or_default().trim().to_string();
            let number = device_id.parse::<u32>().ok();
            let meta = number.and_then(|value| meta_by_number.get(&value));
            let model = first_non_empty([
                row.model.as_deref(),
                row.friendly_name.as_deref(),
                meta.map(|value| value.model.as_str()),
            ])
            .unwrap_or("Disk")
            .to_string();
            let manufacturer =
                clean_manufacturer(row.manufacturer.as_deref().unwrap_or_default())
                    .or_else(|| meta.and_then(|value| clean_manufacturer(&value.manufacturer)))
                    .or_else(|| brand_from_model(&model).map(str::to_string))
                    .unwrap_or_default();
            let operational_status =
                operational_status_names(&row.operational_status.unwrap_or_default());
            let health = health_key(row.health_status, &operational_status).to_string();
            let mut volumes = number
                .and_then(|value| letters_by_number.get(&value).cloned())
                .unwrap_or_default();
            volumes.sort();

            PhysicalDisk {
                device_id,
                model,
                manufacturer,
                serial_number: normalize_serial(row.serial_number.as_deref().unwrap_or_default()),
                firmware_version: row.firmware_version.unwrap_or_default().trim().to_string(),
                media_type: media_type_name(row.media_type.unwrap_or(0)).to_string(),
                bus_type: bus_type_name(row.bus_type.unwrap_or(0)).to_string(),
                health,
                operational_status,
                size_bytes: row.size.unwrap_or(0),
                volumes,
                is_system: meta
                    .map(|value| value.is_boot || value.is_system)
                    .unwrap_or(false),
            }
        })
        .collect();
    disks.sort_by(|a, b| a.device_id.cmp(&b.device_id));
    disks
}

fn performance_counts() -> (Option<u32>, Option<u32>) {
    use windows::Win32::System::ProcessStatus::{GetPerformanceInfo, PERFORMANCE_INFORMATION};
    unsafe {
        let mut info: PERFORMANCE_INFORMATION = std::mem::zeroed();
        info.cb = size_of::<PERFORMANCE_INFORMATION>() as u32;
        if GetPerformanceInfo(&mut info, info.cb).is_ok() {
            (Some(info.ThreadCount), Some(info.HandleCount))
        } else {
            (None, None)
        }
    }
}

fn architecture() -> String {
    match std::env::var("PROCESSOR_ARCHITECTURE")
        .unwrap_or_default()
        .to_ascii_uppercase()
        .as_str()
    {
        "AMD64" => "x64".to_string(),
        "ARM64" => "ARM64".to_string(),
        "X86" => "x86".to_string(),
        other if !other.is_empty() => other.to_string(),
        _ => std::env::consts::ARCH.to_string(),
    }
}

fn build_system_info(state: &AppState, snapshot: Snapshot) -> SystemInfo {
    let product_name = read_hklm_string(CURRENT_VERSION_KEY, "ProductName")
        .unwrap_or_else(|| snapshot.system.os_name.clone());
    let display_version = read_hklm_string(CURRENT_VERSION_KEY, "DisplayVersion")
        .or_else(|| read_hklm_string(CURRENT_VERSION_KEY, "ReleaseId"))
        .unwrap_or_else(|| snapshot.system.os_version.clone());
    let build_number = read_hklm_string(CURRENT_VERSION_KEY, "CurrentBuildNumber")
        .and_then(|value| value.parse::<u32>().ok())
        .unwrap_or(0);
    let ubr = read_hklm_u32(CURRENT_VERSION_KEY, "UBR").unwrap_or(0);
    let major = read_hklm_u32(CURRENT_VERSION_KEY, "CurrentMajorVersionNumber").unwrap_or(10);
    let minor = read_hklm_u32(CURRENT_VERSION_KEY, "CurrentMinorVersionNumber").unwrap_or(0);
    let edition = read_hklm_string(CURRENT_VERSION_KEY, "EditionID").unwrap_or_default();

    let os_name = normalize_os_name(&product_name, build_number);
    let os_build = if ubr > 0 {
        format!("{build_number}.{ubr}")
    } else {
        build_number.to_string()
    };
    let kernel_version = if build_number > 0 {
        format!("{major}.{minor}.{build_number}.{ubr}")
    } else {
        snapshot.system.kernel_version.clone()
    };

    let (thread_count, handle_count) = performance_counts();

    let cpu_vendor = read_hklm_string(CPU_KEY, "VendorIdentifier").unwrap_or_default();
    let base_frequency_mhz = read_hklm_u32(CPU_KEY, "~MHz").unwrap_or(0) as u64;
    let cpu = CpuDetail {
        brand: snapshot.cpu.brand.clone(),
        vendor: cpu_vendor,
        physical_cores: snapshot.cpu.physical_cores,
        logical_cores: snapshot.cpu.logical_cores,
        base_frequency_mhz,
        current_frequency_mhz: snapshot.cpu.frequency_mhz,
        usage_percent: snapshot.cpu.usage_percent,
        per_core: snapshot.cpu.per_core.clone(),
        temperature_c: snapshot.cpu.temperature_c,
    };

    let motherboard = Some(BoardInfo {
        manufacturer: read_hklm_string(BIOS_KEY, "BaseBoardManufacturer").unwrap_or_default(),
        product: read_hklm_string(BIOS_KEY, "BaseBoardProduct").unwrap_or_default(),
        version: read_hklm_string(BIOS_KEY, "BaseBoardVersion").unwrap_or_default(),
    })
    .filter(|board| !board.manufacturer.is_empty() || !board.product.is_empty());

    let bios = Some(BiosInfo {
        vendor: read_hklm_string(BIOS_KEY, "BIOSVendor").unwrap_or_default(),
        version: read_hklm_string(BIOS_KEY, "BIOSVersion").unwrap_or_default(),
        release_date: read_hklm_string(BIOS_KEY, "BIOSReleaseDate").unwrap_or_default(),
    })
    .filter(|bios| !bios.vendor.is_empty() || !bios.version.is_empty());

    SystemInfo {
        hostname: snapshot.system.hostname.clone(),
        user_name: snapshot.system.user_name.clone(),
        os_name,
        os_version: display_version,
        os_build,
        os_edition: edition,
        kernel_version,
        architecture: architecture(),
        uptime_secs: snapshot.system.uptime_secs,
        boot_time: sysinfo::System::boot_time().unwrap_or(0),
        process_count: snapshot.system.process_count,
        thread_count,
        handle_count,
        is_elevated: windows_api::is_elevated(),
        app_version: state.app_version.clone(),
        data_dir: state.data_dir.to_string_lossy().to_string(),
        db_path: state.db_path.to_string_lossy().to_string(),
        cpu,
        memory: snapshot.memory.clone(),
        gpus: snapshot.gpus.clone(),
        gpu_error: snapshot.gpu_error.clone(),
        disks: snapshot.disks.clone(),
        network: snapshot.network.clone(),
        physical_disks: collect_physical_disks(),
        memory_modules: collect_memory_modules(),
        motherboard,
        bios,
    }
}

#[tauri::command]
pub async fn get_system_info(state: State<'_, AppState>) -> Result<SystemInfo, AppError> {
    let snapshot = state
        .monitor
        .read()
        .map_err(|_| AppError::internal("Не вдалося прочитати знімок системи"))?
        .snapshot
        .clone();
    let state = state.inner().clone();
    tokio::task::spawn_blocking(move || build_system_info(&state, snapshot))
        .await
        .map_err(|err| AppError::internal(format!("Помилка збору відомостей про систему: {err}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_10_product_name_is_corrected_for_modern_builds() {
        assert_eq!(normalize_os_name("Windows 10 Pro", 26_100), "Windows 11 Pro");
        assert_eq!(normalize_os_name("Windows 10 Pro", 19_045), "Windows 10 Pro");
        assert_eq!(normalize_os_name("Windows 11 Home", 26_100), "Windows 11 Home");
        assert_eq!(normalize_os_name("", 26_100), "Windows");
    }

    #[test]
    fn memory_types_are_mapped() {
        assert_eq!(memory_type_name(34), "DDR5");
        assert_eq!(memory_type_name(26), "DDR4");
        assert_eq!(memory_type_name(24), "DDR3");
        assert_eq!(memory_type_name(999), "Unknown");
    }

    #[test]
    fn disk_health_and_operational_status_are_mapped() {
        assert_eq!(health_key(Some(0), &["OK".to_string()]), "healthy");
        assert_eq!(health_key(Some(1), &["OK".to_string()]), "warning");
        assert_eq!(health_key(Some(2), &[]), "unhealthy");
        assert_eq!(health_key(Some(5), &[]), "unknown");
        assert_eq!(health_key(None, &["OK".to_string()]), "unknown");
        assert_eq!(
            health_key(Some(0), &["Predicting Failure".to_string()]),
            "warning"
        );
        assert_eq!(
            health_key(Some(5), &["Error".to_string()]),
            "unhealthy"
        );
        assert_eq!(
            operational_status_names(&[2]),
            vec!["OK".to_string()]
        );
        assert_eq!(
            operational_status_names(&[3, 5, 3]),
            vec!["Degraded".to_string(), "Predicting Failure".to_string()]
        );
        assert_eq!(operational_status_names(&[]), Vec::<String>::new());
    }

    #[test]
    fn disk_bus_and_media_types_are_mapped() {
        assert_eq!(bus_type_name(17), "NVMe");
        assert_eq!(bus_type_name(11), "SATA");
        assert_eq!(bus_type_name(7), "USB");
        assert_eq!(bus_type_name(0), "Unknown");
        assert_eq!(bus_type_name(999), "Unknown");
        assert_eq!(media_type_name(4), "SSD");
        assert_eq!(media_type_name(3), "HDD");
        assert_eq!(media_type_name(0), "Unspecified");
    }

    #[test]
    fn disk_brands_are_identified_from_model_names() {
        assert_eq!(brand_from_model("KINGSTON SNV3S1000G"), Some("Kingston"));
        assert_eq!(brand_from_model("HP SSD EX950 512GB"), Some("HP"));
        assert_eq!(brand_from_model("Samsung SSD 980 PRO 1TB"), Some("Samsung"));
        assert_eq!(brand_from_model("WD_BLACK SN850X 2000GB"), Some("Western Digital"));
        assert_eq!(brand_from_model("WDC WD10EZEX-08WN4A0"), Some("Western Digital"));
        assert_eq!(brand_from_model("WD10EZEX"), Some("Western Digital"));
        assert_eq!(brand_from_model("CT1000MX500SSD1"), Some("Crucial"));
        assert_eq!(brand_from_model("ST2000DM008-2FR102"), Some("Seagate"));
        assert_eq!(brand_from_model("TOSHIBA HDWD110"), Some("Toshiba"));
        assert_eq!(brand_from_model("SanDisk SDSSDH3 1T00"), Some("SanDisk"));
        assert_eq!(brand_from_model("SK hynix PC801 HFS001TEJ9X101N"), Some("SK hynix"));
        assert_eq!(brand_from_model("INTEL SSDPEKNW010T8"), Some("Intel"));
        assert_eq!(brand_from_model("KIOXIA-EXCERIA G2 SSD"), Some("KIOXIA"));
        assert_eq!(brand_from_model("Generic USB Flash Disk"), None);
        assert_eq!(brand_from_model(""), None);
    }

    #[test]
    fn disk_manufacturer_serial_and_letters_are_normalized() {
        assert_eq!(clean_manufacturer("(Standard disk drives)"), None);
        assert_eq!(clean_manufacturer("  "), None);
        assert_eq!(clean_manufacturer("Samsung"), Some("Samsung".to_string()));
        assert_eq!(normalize_serial("  HBSE39310101299.  "), "HBSE39310101299");
        assert_eq!(normalize_serial("0000_0000_0000_0000_0026_B768_6574_61B5."), "0000_0000_0000_0000_0026_B768_6574_61B5");
        assert_eq!(drive_letter_from_path("C:\\").as_deref(), Some("C:"));
        assert_eq!(drive_letter_from_path("d:\\").as_deref(), Some("D:"));
        assert_eq!(drive_letter_from_path("\\\\?\\Volume{5e243f44}\\").as_deref(), None);
        assert_eq!(drive_letter_from_path("").as_deref(), None);
    }
}
