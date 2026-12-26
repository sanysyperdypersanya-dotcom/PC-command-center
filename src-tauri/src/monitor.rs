use crate::error::AppError;
use crate::models::*;
use crate::state::MonitorState;
use crate::util::{clamp_percent, now_ms, usage_percent};
use crate::windows_api;
use nvml_wrapper::enum_wrappers::device::{Clock, TemperatureSensor};
use nvml_wrapper::Nvml;
use std::collections::{HashMap, VecDeque};
use std::ffi::OsString;
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};
use sysinfo::{Components, Disks, Networks, ProcessesToUpdate, System};

pub const HISTORY_CAPACITY: usize = 180;
const SAMPLE_INTERVAL: Duration = Duration::from_millis(1000);

pub struct MonitorSampler {
    system: System,
    disks: Disks,
    networks: Networks,
    components: Components,
    nvml: Option<Nvml>,
    gpu_error: Option<String>,
    previous_network: HashMap<OsString, (u64, u64)>,
    previous_network_at: Option<Instant>,
    previous_network_totals: (u64, u64),
}

impl MonitorSampler {
    pub fn new() -> Result<Self, AppError> {
        let system = System::new_all()
            .map_err(|err| AppError::internal(format!("Не вдалося ініціалізувати sysinfo: {err}")))?;
        let disks = Disks::new_with_refreshed_list()
            .map_err(|err| AppError::internal(format!("Не вдалося прочитати диски: {err}")))?;
        let networks = Networks::new_with_refreshed_list()
            .map_err(|err| AppError::internal(format!("Не вдалося прочитати мережу: {err}")))?;
        let components = Components::new_with_refreshed_list()
            .map_err(|err| AppError::internal(format!("Не вдалося прочитати сенсори: {err}")))?;

        let (nvml, gpu_error) = match Nvml::init() {
            Ok(nvml) => match nvml.device_count() {
                Ok(0) => (None, Some("NVIDIA GPU не знайдено".to_string())),
                Ok(_) => (Some(nvml), None),
                Err(err) => (None, Some(format!("NVML: {err}"))),
            },
            Err(err) => (None, Some(format!("NVML недоступний: {err}"))),
        };

        Ok(Self {
            system,
            disks,
            networks,
            components,
            nvml,
            gpu_error,
            previous_network: HashMap::new(),
            previous_network_at: None,
            previous_network_totals: (0, 0),
        })
    }

    pub fn sample(&mut self) -> (Snapshot, HistoryPoint) {
        let timestamp_ms = now_ms();

        // CPU: usage + frequency, then memory.
        self.system
            .refresh_cpu_specifics(sysinfo::CpuRefreshKind::nothing().with_usage().with_frequency());
        self.system.refresh_memory();
        self.system.refresh_processes(ProcessesToUpdate::All, true);

        let cpus = self.system.cpus();
        let logical_cores = cpus.len().max(1);
        let per_core: Vec<f32> = cpus
            .iter()
            .map(|cpu| clamp_percent(cpu.usage()))
            .collect();
        let usage = clamp_percent(self.system.global_cpu_usage());
        let frequency_mhz = cpus.iter().map(|cpu| cpu.frequency()).max().unwrap_or(0);
        let brand = cpus
            .first()
            .map(|cpu| cpu.brand().trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Unknown CPU".to_string());
        let physical_cores = System::physical_core_count().unwrap_or(logical_cores);

        self.components.refresh(true);
        let cpu_temperature_c = read_cpu_temperature(&self.components);

        let cpu = CpuStats {
            usage_percent: usage,
            per_core,
            frequency_mhz,
            brand,
            physical_cores,
            logical_cores,
            temperature_c: cpu_temperature_c,
        };

        let total_memory = self.system.total_memory();
        let used_memory = self.system.used_memory();
        let memory = MemoryStats {
            total_bytes: total_memory,
            used_bytes: used_memory,
            available_bytes: self.system.available_memory(),
            swap_total_bytes: self.system.total_swap(),
            swap_used_bytes: self.system.used_swap(),
            usage_percent: usage_percent(used_memory, total_memory),
        };

        let (gpus, gpu_error) = self.sample_gpus();

        self.disks.refresh(true);
        let disks = self.sample_disks();

        self.networks.refresh(true);
        let network = self.sample_network();

        let system = SystemBrief {
            hostname: System::host_name().unwrap_or_else(|_| "Windows PC".to_string()),
            user_name: std::env::var("USERNAME").unwrap_or_else(|_| "User".to_string()),
            os_name: System::long_os_version()
                .or_else(|_| System::name())
                .unwrap_or_else(|_| "Windows".to_string()),
            os_version: System::os_version().unwrap_or_default(),
            kernel_version: System::kernel_version().unwrap_or_default(),
            uptime_secs: System::uptime().unwrap_or(0),
            process_count: self.system.processes().len(),
            is_elevated: windows_api::is_elevated(),
        };

        let primary_gpu = gpus.first();
        let history_point = HistoryPoint {
            t: timestamp_ms,
            cpu: cpu.usage_percent,
            ram: memory.usage_percent,
            gpu: primary_gpu
                .and_then(|gpu| gpu.utilization_percent)
                .unwrap_or(0.0),
            gpu_temp: primary_gpu.and_then(|gpu| gpu.temperature_c),
            cpu_temp: cpu.temperature_c,
            net_rx: network.received_per_sec,
            net_tx: network.transmitted_per_sec,
        };

        let snapshot = Snapshot {
            timestamp_ms,
            cpu,
            memory,
            gpus,
            gpu_error,
            disks,
            network,
            system,
        };

        (snapshot, history_point)
    }

    fn sample_gpus(&self) -> (Vec<GpuStats>, Option<String>) {
        let Some(nvml) = &self.nvml else {
            return (Vec::new(), self.gpu_error.clone());
        };

        let count = match nvml.device_count() {
            Ok(count) => count,
            Err(err) => return (Vec::new(), Some(format!("NVML: {err}"))),
        };
        if count == 0 {
            return (Vec::new(), Some("NVIDIA GPU не знайдено".to_string()));
        }

        let driver_version = nvml.sys_driver_version().ok();
        let mut gpus = Vec::with_capacity(count as usize);
        let mut errors = Vec::new();

        for index in 0..count {
            let device = match nvml.device_by_index(index) {
                Ok(device) => device,
                Err(err) => {
                    errors.push(format!("GPU {index}: {err}"));
                    continue;
                }
            };
            let name = device
                .name()
                .unwrap_or_else(|_| format!("NVIDIA GPU {index}"));
            let temperature_c = device
                .temperature(TemperatureSensor::Gpu)
                .ok()
                .map(|v| v as f32);
            let utilization = device.utilization_rates().ok();
            let memory_info = device.memory_info().ok();
            let power_watts = device.power_usage().ok().map(|mw| mw as f32 / 1000.0);
            let power_limit_watts = device
                .power_management_limit()
                .ok()
                .map(|mw| mw as f32 / 1000.0);
            let fan_percent = device.fan_speed(0).ok().map(|v| v as f32);
            let clock_mhz = device.clock_info(Clock::Graphics).ok();
            let memory_clock_mhz = device.clock_info(Clock::Memory).ok();
            let pci_bus_id = device.pci_info().ok().map(|info| info.bus_id);

            gpus.push(GpuStats {
                index,
                name,
                temperature_c,
                utilization_percent: utilization.as_ref().map(|u| u.gpu as f32),
                memory_utilization_percent: utilization.as_ref().map(|u| u.memory as f32),
                vram_total_bytes: memory_info.as_ref().map(|m| m.total).unwrap_or(0),
                vram_used_bytes: memory_info.as_ref().map(|m| m.used).unwrap_or(0),
                power_watts,
                power_limit_watts,
                fan_percent,
                clock_mhz,
                memory_clock_mhz,
                pci_bus_id,
                driver_version: driver_version.clone(),
            });
        }

        let error = if gpus.is_empty() {
            Some(if errors.is_empty() {
                "NVIDIA GPU не знайдено".to_string()
            } else {
                errors.join("; ")
            })
        } else {
            None
        };
        (gpus, error)
    }

    fn sample_disks(&self) -> Vec<DiskStats> {
        let system_drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".to_string());
        let mut disks: Vec<DiskStats> = self
            .disks
            .iter()
            .map(|disk| {
                let total = disk.total_space();
                let available = disk.available_space();
                let used = total.saturating_sub(available);
                let mount_point = disk.mount_point().to_string_lossy().to_string();
                let name = disk.name().to_string_lossy().trim().to_string();
                let is_system = mount_point
                    .to_ascii_uppercase()
                    .starts_with(&system_drive.to_ascii_uppercase());
                DiskStats {
                    name: if name.is_empty() {
                        mount_point.clone()
                    } else {
                        name
                    },
                    mount_point,
                    file_system: disk.file_system().to_string_lossy().to_string(),
                    total_bytes: total,
                    available_bytes: available,
                    used_bytes: used,
                    usage_percent: usage_percent(used, total),
                    is_removable: disk.is_removable(),
                    is_system,
                    kind: format!("{:?}", disk.kind()),
                }
            })
            .collect();
        disks.sort_by(|a, b| a.mount_point.cmp(&b.mount_point));
        disks
    }

    fn sample_network(&mut self) -> NetworkStats {
        let now = Instant::now();
        let elapsed = self
            .previous_network_at
            .map(|previous| now.duration_since(previous).as_secs_f64())
            .unwrap_or(0.0);

        let mut interfaces = Vec::new();
        let mut total_rx_rate = 0.0;
        let mut total_tx_rate = 0.0;
        let mut total_rx_bytes = 0u64;
        let mut total_tx_bytes = 0u64;
        let mut next_previous = HashMap::new();

        for (name_os, data) in self.networks.iter() {
            let name = name_os.to_string_lossy().to_string();
            let rx_total = data.total_received();
            let tx_total = data.total_transmitted();
            next_previous.insert(name_os.clone(), (rx_total, tx_total));

            let is_loopback = name.to_ascii_lowercase().contains("loopback");
            let (rx_rate, tx_rate) = if elapsed > 0.0 {
                if let Some((prev_rx, prev_tx)) = self.previous_network.get(name_os.as_os_str()) {
                    (
                        rx_total.saturating_sub(*prev_rx) as f64 / elapsed,
                        tx_total.saturating_sub(*prev_tx) as f64 / elapsed,
                    )
                } else {
                    (0.0, 0.0)
                }
            } else {
                (0.0, 0.0)
            };

            if !is_loopback {
                total_rx_rate += rx_rate;
                total_tx_rate += tx_rate;
                total_rx_bytes = total_rx_bytes.saturating_add(rx_total);
                total_tx_bytes = total_tx_bytes.saturating_add(tx_total);
            }

            interfaces.push(NetworkInterface {
                name: name.clone(),
                received_per_sec: rx_rate,
                transmitted_per_sec: tx_rate,
                total_received_bytes: rx_total,
                total_transmitted_bytes: tx_total,
                mac_address: data.mac_address().to_string(),
            });
        }

        interfaces.sort_by(|a, b| {
            (b.received_per_sec + b.transmitted_per_sec)
                .partial_cmp(&(a.received_per_sec + a.transmitted_per_sec))
                .unwrap_or(std::cmp::Ordering::Equal)
        });

        self.previous_network = next_previous;
        self.previous_network_at = Some(now);
        self.previous_network_totals = (total_rx_bytes, total_tx_bytes);

        NetworkStats {
            received_per_sec: total_rx_rate,
            transmitted_per_sec: total_tx_rate,
            total_received_bytes: total_rx_bytes,
            total_transmitted_bytes: total_tx_bytes,
            interfaces,
        }
    }
}

fn read_cpu_temperature(components: &Components) -> Option<f32> {
    let mut best: Option<f32> = None;
    for component in components.iter() {
        let label = component.label().to_ascii_lowercase();
        let looks_like_cpu = label.contains("cpu")
            || label.contains("package")
            || label.contains("core")
            || label.contains("tctl")
            || label.contains("tdie")
            || label.contains("k10temp")
            || label.contains("zenpower");
        if !looks_like_cpu {
            continue;
        }
        if let Some(temp) = component.temperature() {
            if temp.is_finite() && temp > 0.0 && temp < 150.0 {
                best = Some(best.map_or(temp, |current| current.max(temp)));
            }
        }
    }
    best
}

/// Push a history point into the ring buffer, keeping at most `capacity` points.
pub fn push_history(history: &mut VecDeque<HistoryPoint>, point: HistoryPoint, capacity: usize) {
    history.push_back(point);
    while history.len() > capacity {
        history.pop_front();
    }
}

pub fn spawn_sampler(monitor: Arc<RwLock<MonitorState>>) {
    tauri::async_runtime::spawn(async move {
        let sampler = match tokio::task::spawn_blocking(MonitorSampler::new).await {
            Ok(Ok(sampler)) => sampler,
            Ok(Err(err)) => {
                tracing::error!("monitor sampler init failed: {err}");
                return;
            }
            Err(err) => {
                tracing::error!("monitor sampler init task failed: {err}");
                return;
            }
        };
        let mut sampler = Some(sampler);

        loop {
            let started = Instant::now();
            let Some(mut current) = sampler.take() else {
                break;
            };
            let result = tokio::task::spawn_blocking(move || {
                let (snapshot, point) = current.sample();
                (current, snapshot, point)
            })
            .await;

            match result {
                Ok((returned_sampler, snapshot, point)) => {
                    sampler = Some(returned_sampler);
                    if let Ok(mut guard) = monitor.write() {
                        guard.snapshot = snapshot;
                        push_history(&mut guard.history, point, HISTORY_CAPACITY);
                    }
                }
                Err(err) => {
                    tracing::error!("monitor sample failed: {err}");
                    break;
                }
            }

            let elapsed = started.elapsed();
            if elapsed < SAMPLE_INTERVAL {
                tokio::time::sleep(SAMPLE_INTERVAL - elapsed).await;
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn point(t: u64) -> HistoryPoint {
        HistoryPoint {
            t,
            cpu: 1.0,
            ram: 2.0,
            gpu: 3.0,
            gpu_temp: None,
            cpu_temp: None,
            net_rx: 0.0,
            net_tx: 0.0,
        }
    }

    #[test]
    fn history_is_capped_and_keeps_latest_points() {
        let mut history = VecDeque::new();
        for t in 0..10 {
            push_history(&mut history, point(t), 4);
        }
        assert_eq!(history.len(), 4);
        assert_eq!(history.front().unwrap().t, 6);
        assert_eq!(history.back().unwrap().t, 9);
    }

    #[test]
    fn history_below_capacity_is_untouched() {
        let mut history = VecDeque::new();
        push_history(&mut history, point(1), 4);
        push_history(&mut history, point(2), 4);
        assert_eq!(history.len(), 2);
    }
}
