import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { ReportDocument } from "./report";
import type {
  AppError,
  CleanResult,
  CleanerScan,
  DiskStats,
  HistoryPoint,
  ProcessInfo,
  ScanProgress,
  ScanResult,
  Settings,
  Snapshot,
  StartupEntry,
  SystemInfo,
  ToolInfo,
} from "../types";

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function toAppError(error: unknown): AppError {
  if (error && typeof error === "object") {
    const candidate = error as Partial<AppError> & { message?: string };
    if (typeof candidate.code === "string" && typeof candidate.message === "string") {
      return { code: candidate.code, message: candidate.message };
    }
    if (typeof candidate.message === "string") {
      return { code: "ERROR", message: candidate.message };
    }
  }
  if (typeof error === "string") {
    return { code: "ERROR", message: error };
  }
  return { code: "ERROR", message: "Невідома помилка" };
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) {
    throw {
      code: "NO_BACKEND",
      message: "Tauri-бекенд недоступний. Запустіть застосунок через PC Command Center.",
    } satisfies AppError;
  }
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw toAppError(error);
  }
}

export const api = {
  getSnapshot: () => call<Snapshot>("get_snapshot"),
  getHistory: () => call<HistoryPoint[]>("get_history"),
  getSystemInfo: () => call<SystemInfo>("get_system_info"),
  getProcesses: () => call<ProcessInfo[]>("get_processes"),
  terminateProcess: (pid: number, force: boolean) =>
    call<void>("terminate_process", { pid, force }),
  getStartupEntries: () => call<StartupEntry[]>("get_startup_entries"),
  setStartupEnabled: (id: string, enabled: boolean) =>
    call<StartupEntry[]>("set_startup_enabled", { id, enabled }),
  getDisks: () => call<DiskStats[]>("get_disks"),
  scanLargeFiles: (root: string, minSizeMb: number, limit: number) =>
    call<ScanResult>("scan_large_files", { root, minSizeMb, limit }),
  cancelLargeFileScan: () => call<boolean>("cancel_large_file_scan"),
  revealInExplorer: (path: string) => call<void>("reveal_in_explorer", { path }),
  scanCleaner: () => call<CleanerScan>("scan_cleaner"),
  cleanItems: (categories: string[]) => call<CleanResult>("clean_items", { categories }),
  getTools: () => call<ToolInfo[]>("get_tools"),
  launchTool: (id: string) => call<void>("launch_tool", { id }),
  getSettings: () => call<Settings>("get_settings"),
  updateSettings: (settings: Settings) => call<Settings>("update_settings", { settings }),
  exportReportPdf: (document: ReportDocument, dialogTitle: string, defaultFileName: string) =>
    call<string | null>("export_report_pdf", { document, dialogTitle, defaultFileName }),
};

export async function onScanProgress(handler: (progress: ScanProgress) => void): Promise<UnlistenFn> {
  if (!isTauri()) return () => undefined;
  return listen<ScanProgress>("scan-progress", (event) => handler(event.payload));
}

export const windowApi = {
  minimize: async () => {
    if (!isTauri()) return;
    await getCurrentWindow().minimize();
  },
  toggleMaximize: async () => {
    if (!isTauri()) return;
    await getCurrentWindow().toggleMaximize();
  },
  close: async () => {
    if (!isTauri()) return;
    await getCurrentWindow().close();
  },
  isMaximized: async () => {
    if (!isTauri()) return false;
    return getCurrentWindow().isMaximized();
  },
  onResized: async (handler: () => void): Promise<UnlistenFn> => {
    if (!isTauri()) return () => undefined;
    return getCurrentWindow().onResized(() => handler());
  },
};
