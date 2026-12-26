export interface CpuStats {
  usagePercent: number;
  perCore: number[];
  frequencyMhz: number;
  brand: string;
  physicalCores: number;
  logicalCores: number;
  temperatureC: number | null;
}

export interface MemoryStats {
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  swapTotalBytes: number;
  swapUsedBytes: number;
  usagePercent: number;
}

export interface GpuStats {
  index: number;
  name: string;
  temperatureC: number | null;
  utilizationPercent: number | null;
  memoryUtilizationPercent: number | null;
  vramTotalBytes: number;
  vramUsedBytes: number;
  powerWatts: number | null;
  powerLimitWatts: number | null;
  fanPercent: number | null;
  clockMhz: number | null;
  memoryClockMhz: number | null;
  pciBusId: string | null;
  driverVersion: string | null;
}

export interface DiskStats {
  name: string;
  mountPoint: string;
  fileSystem: string;
  totalBytes: number;
  availableBytes: number;
  usedBytes: number;
  usagePercent: number;
  isRemovable: boolean;
  isSystem: boolean;
  kind: string;
}

export interface PhysicalDisk {
  deviceId: string;
  model: string;
  manufacturer: string;
  serialNumber: string;
  firmwareVersion: string;
  mediaType: string;
  busType: string;
  health: "healthy" | "warning" | "unhealthy" | "unknown" | string;
  operationalStatus: string[];
  sizeBytes: number;
  volumes: string[];
  isSystem: boolean;
}

export interface NetworkInterface {
  name: string;
  receivedPerSec: number;
  transmittedPerSec: number;
  totalReceivedBytes: number;
  totalTransmittedBytes: number;
  macAddress: string;
}

export interface NetworkStats {
  receivedPerSec: number;
  transmittedPerSec: number;
  totalReceivedBytes: number;
  totalTransmittedBytes: number;
  interfaces: NetworkInterface[];
}

export interface SystemBrief {
  hostname: string;
  userName: string;
  osName: string;
  osVersion: string;
  kernelVersion: string;
  uptimeSecs: number;
  processCount: number;
  isElevated: boolean;
}

export interface Snapshot {
  timestampMs: number;
  cpu: CpuStats;
  memory: MemoryStats;
  gpus: GpuStats[];
  gpuError: string | null;
  disks: DiskStats[];
  network: NetworkStats;
  system: SystemBrief;
}

export interface HistoryPoint {
  t: number;
  cpu: number;
  ram: number;
  gpu: number;
  gpuTemp: number | null;
  cpuTemp: number | null;
  netRx: number;
  netTx: number;
}

export interface MemoryModule {
  slot: string;
  manufacturer: string;
  partNumber: string;
  capacityBytes: number;
  speedMhz: number;
  configuredSpeedMhz: number;
  memoryType: string;
}

export interface BoardInfo {
  manufacturer: string;
  product: string;
  version: string;
}

export interface BiosInfo {
  vendor: string;
  version: string;
  releaseDate: string;
}

export interface CpuDetail {
  brand: string;
  vendor: string;
  physicalCores: number;
  logicalCores: number;
  baseFrequencyMhz: number;
  currentFrequencyMhz: number;
  usagePercent: number;
  perCore: number[];
  temperatureC: number | null;
}

export interface SystemInfo {
  hostname: string;
  userName: string;
  osName: string;
  osVersion: string;
  osBuild: string;
  osEdition: string;
  kernelVersion: string;
  architecture: string;
  uptimeSecs: number;
  bootTime: number;
  processCount: number;
  threadCount: number | null;
  handleCount: number | null;
  isElevated: boolean;
  appVersion: string;
  dataDir: string;
  dbPath: string;
  cpu: CpuDetail;
  memory: MemoryStats;
  gpus: GpuStats[];
  gpuError: string | null;
  disks: DiskStats[];
  network: NetworkStats;
  physicalDisks: PhysicalDisk[];
  memoryModules: MemoryModule[];
  motherboard: BoardInfo | null;
  bios: BiosInfo | null;
}

export interface ProcessInfo {
  pid: number;
  name: string;
  cpuPercent: number;
  memoryBytes: number;
  virtualMemoryBytes: number;
  status: string;
  exe: string | null;
  cmd: string | null;
  user: string | null;
  startTime: number;
  runTimeSecs: number;
  parentPid: number | null;
  protected: boolean;
}

export interface StartupEntry {
  id: string;
  name: string;
  command: string;
  location: string;
  scope: "user" | "system" | string;
  source: "registry" | "folder" | string;
  enabled: boolean;
  canToggle: boolean;
  lockedReason: string | null;
  fileExists: boolean | null;
}

export interface LargeFile {
  path: string;
  name: string;
  sizeBytes: number;
  modifiedMs: number | null;
}

export interface ScanResult {
  root: string;
  minSizeBytes: number;
  files: LargeFile[];
  scannedFiles: number;
  matchedFiles: number;
  elapsedMs: number;
  cancelled: boolean;
  errors: number;
}

export interface ScanProgress {
  scanned: number;
  matched: number;
  currentPath: string;
  done: boolean;
  cancelled: boolean;
}

export interface CleanerCategory {
  id: string;
  label: string;
  description: string;
  fileCount: number;
  totalBytes: number;
  requiresAdmin: boolean;
  available: boolean;
  note: string | null;
}

export interface CleanerScan {
  categories: CleanerCategory[];
  totalBytes: number;
  totalFiles: number;
  scannedAtMs: number;
}

export interface CategoryCleanResult {
  id: string;
  freedBytes: number;
  deletedFiles: number;
  skippedFiles: number;
  error: string | null;
}

export interface CleanResult {
  freedBytes: number;
  deletedFiles: number;
  skippedFiles: number;
  categories: CategoryCleanResult[];
  errors: string[];
}

export interface ToolInfo {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  requiresAdmin: boolean;
  available: boolean;
  pathHint: string | null;
}

export interface Settings {
  theme: string;
  language: string;
  refreshMs: number;
  startWithWindows: boolean;
  minimizeToTray: boolean;
  trayEnabled: boolean;
}

export interface AppError {
  code: string;
  message: string;
}

export type PageId =
  | "dashboard"
  | "hardware"
  | "processes"
  | "startup"
  | "storage"
  | "cleaner"
  | "tools"
  | "settings";

export type ToastKind = "success" | "error" | "info" | "warning";
