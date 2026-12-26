use crate::error::AppError;
use crate::models::*;
use crate::state::AppState;
use crate::windows_api;
use serde::Deserialize;
use std::mem::size_of;
use tauri::State;
use winreg::enums::*;
use winreg::RegKey;

const CURRENT_VERSION_KEY: &str = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion";
const BIOS_KEY: &str = r"HARDWARE\DESCRIPTION\System\BIOS";
const CPU_KEY: &str = r"HARDWARE\DESCRIPTION\System\CentralProcessor\0";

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
}
