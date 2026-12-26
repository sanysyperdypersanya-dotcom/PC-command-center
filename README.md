# PC Command Center

**PC Command Center** is a Windows 11 desktop control center that shows everything about your computer — from the operating system and hardware down to the kernel — in one premium dark Fluent UI: live CPU, RAM and NVIDIA GPU telemetry, process control, a startup manager, storage insights, safe cleanup, Windows tools and PDF system reports.

![Platform](https://img.shields.io/badge/platform-Windows%2011%20x64-0078D6?style=flat-square)
![Tauri 2](https://img.shields.io/badge/Tauri-2.x-24C8DB?style=flat-square)
![Rust](https://img.shields.io/badge/Rust-stable-000000?style=flat-square&logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=1a1a1a)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Version](https://img.shields.io/badge/version-1.0.0-5865F2?style=flat-square)
![License](https://img.shields.io/badge/license-MIT-22C55E?style=flat-square)

**English** | [Українська](README.uk.md)

![PC Command Center — Dashboard](docs/screenshots/dashboard.jpg)

> **Real data only.** Every metric is read live from `sysinfo`, NVIDIA NVML, Windows Storage WMI, the Windows registry and Win32 API — there are no mock values or demo numbers anywhere in the app. The interface ships in Ukrainian (default) and English.

## Download

Ready-to-run builds are published on the **[Releases](https://github.com/sanysyperdypersanya-dotcom/PC-command-center/releases/latest)** page:

| Asset | Description |
| --- | --- |
| `PC-Command-Center-1.0.0-portable-win64.zip` | **Portable build** — unzip the archive and run `PC Command Center.exe`. Keep `WebView2Loader.dll` next to the executable. |
| `PC-Command-Center-1.0.0-x64-setup.exe` | **Installer** (NSIS, per-user) — installs the app, `WebView2Loader.dll`, Start Menu and desktop shortcuts. |

**Requirements:** Windows 11 x64 with WebView2 Runtime (already included in Windows 11). The binaries are not code-signed, so Windows SmartScreen may show a warning on first launch.

## Features

| Area | What it does |
| --- | --- |
| **Dashboard** | Live CPU / RAM / GPU radial gauges, a 90-second performance history chart, network activity with sparklines, storage usage and the top 6 busiest processes. |
| **Hardware** | OS, kernel, build, uptime, per-thread CPU load, frequency and temperature; memory modules from WMI (slots, type, speed, manufacturer); NVIDIA graphics cards via NVML; motherboard and BIOS; drives with **manufacturer, model, firmware, NVMe/SATA bus, media type and Windows health status**; network interfaces. The system report can be **copied to the clipboard** or **saved as a multi-page A4 PDF**. |
| **Processes** | Search by name, PID, path or command line; filters (All / My processes / Protected); column sorting; details dialog; auto-refresh. Graceful close (`WM_CLOSE`) or forced termination, always behind a confirmation. Critical system processes and the app itself are protected. |
| **Startup** | Entries from the registry (`HKCU`/`HKLM` `Run`) and Startup folders (user and system). Disabling never deletes anything: registry entries are backed up in SQLite, files are moved to a backup folder and can be restored from the "Disabled in app" tab. System entries are read-only without administrator rights. |
| **Storage** | Drive cards with usage bars and a background large-file scan with real-time progress, cancellation, a result limit and "reveal in Explorer". |
| **Cleaner** | Scans categories (user and Windows temp files, crash dumps, thumbnail cache, Recycle Bin), lets you pick categories, asks for confirmation with details and reports freed space and skipped files. Only files older than 24 hours are removed. |
| **Windows Tools** | One-click launch of built-in utilities (Task Manager, Computer Management, Registry Editor, Services, Disk Management, PowerShell, Command Prompt, NVIDIA App and more) from a fixed allowlist. |
| **Settings** | 4 themes (Midnight, Violet, Emerald, Daylight), interface language, refresh rate (500–5000 ms), launch with Windows, system tray icon, minimize-to-tray instead of closing, and data folder / SQLite paths. |

## Screenshots

| Hardware | Processes |
| --- | --- |
| ![Hardware](docs/screenshots/hardware.jpg) | ![Processes](docs/screenshots/processes.jpg) |

| Cleaner | Windows Tools |
| --- | --- |
| ![Cleaner](docs/screenshots/cleaner.jpg) | ![Windows Tools](docs/screenshots/tools.jpg) |

More: [Storage](docs/screenshots/storage.jpg) · [Hardware — drive manufacturer & health](docs/screenshots/hardware-disks.jpg) · [Dashboard in English (Violet theme)](docs/screenshots/dashboard-en.jpg) · [Settings in English](docs/screenshots/settings-en.jpg)

## Real data sources

- **CPU, RAM, disks, network, processes** — the `sysinfo` crate.
- **NVIDIA GPU** — NVML via `nvml-wrapper` (temperature, GPU and memory-bus utilization, VRAM, power draw and limit, fan, clocks, PCI bus ID, driver version). When NVML is unavailable or no NVIDIA GPU is present, GPU metrics are reported as unavailable instead of failing.
- **Memory modules, motherboard, BIOS** — WMI (`Win32_PhysicalMemory`, `Win32_BaseBoard`, `Win32_BIOS`).
- **Drive manufacturer, model, firmware and health** — WMI `root\Microsoft\Windows\Storage` (`MSFT_PhysicalDisk`, `MSFT_Disk`, `MSFT_Partition`): hardware health (`Healthy` / `Warning` / `Unhealthy` / `Unknown`), operational status, bus and media type. When Windows reports no manufacturer for an NVMe drive, the brand is derived from the model name (Kingston, Samsung, WD, Crucial, Seagate and others).
- **OS version, edition, build, kernel, privileges** — Windows registry and the `windows` crate (Win32 API).
- **Startup entries** — registry (`Run`) and the file system.
- **Settings and backups of disabled startup entries** — local SQLite database (`rusqlite`).

Metrics are collected on a background thread at a 1-second interval. The UI polls the ready snapshot through async Tauri commands, so rendering never blocks.

## Safety

- Process termination always requires explicit confirmation; critical processes and the app itself are protected in the backend.
- The cleaner never removes files younger than 24 hours, never follows symbolic links and skips locked files.
- Disabling a startup entry never deletes it — it can be restored from the "Disabled in app" tab.
- Windows tools are launched directly with `std::process::Command` from a fixed allowlist, without a command shell.
- No administrator rights are required: the app runs as a standard user and honestly marks actions that need elevation.
- Single instance: launching the EXE again (from a shortcut, the tray or autostart) focuses the existing window instead of creating a duplicate.

## Tech stack

- **Backend:** Rust (stable), Tauri 2, Tokio, `sysinfo`, `windows`, `nvml-wrapper`, `rusqlite`, `wmi`, `walkdir`, `printpdf`, `rfd`, `serde`, `tracing`, `tauri-plugin-single-instance`.
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Recharts, Lucide Icons.
- **Packaging:** Tauri CLI 2, NSIS per-user installer + portable EXE.

## Project structure

```
pc-command-center/
├─ src/                        # React + TypeScript UI
│  ├─ components/              # TitleBar, Sidebar, Gauge, Charts, Toast, ConfirmDialog, ui
│  ├─ lib/                     # api, i18n (uk/en), themes, format, report (PDF/clipboard), app-context
│  ├─ pages/                   # Dashboard, Hardware, Processes, Startup, Storage, Cleaner, Tools, Settings
│  ├─ App.tsx                  # app shell, snapshot polling, providers
│  └─ index.css                # themes (CSS variables) and Fluent styling
├─ src-tauri/                  # Rust backend (Tauri)
│  ├─ src/
│  │  ├─ lib.rs                # Tauri commands, tray, close-to-tray, bootstrap
│  │  ├─ monitor.rs            # background sampler, metrics history, NVML
│  │  ├─ processes.rs          # process list, WM_CLOSE / forced termination
│  │  ├─ startup.rs            # startup entries (registry + Startup folders)
│  │  ├─ storage.rs            # disks, background large-file scan
│  │  ├─ cleaner.rs            # safe scanning and cleanup
│  │  ├─ tools.rs              # Windows tools allowlist
│  │  ├─ system_info.rs        # WMI, registry, hardware details
│  │  ├─ windows_api.rs        # Win32 API (privileges, processes, windows, Recycle Bin)
│  │  ├─ settings.rs           # SQLite: settings and disabled startup entries
│  │  ├─ report.rs             # PDF report (printpdf, Windows fonts, rfd save dialog)
│  │  ├─ state.rs, models.rs, error.rs, util.rs
│  ├─ icons/                   # app icons
│  ├─ capabilities/            # Tauri permissions
│  └─ tauri.conf.json          # window and bundle configuration
├─ docs/superpowers/           # design spec and implementation plan
├─ docs/screenshots/           # UI screenshots
├─ scripts/build-release.ps1   # one-command build + copy artifacts to release/
├─ release/                    # ready EXE and installer
├─ README.md                   # this file (English)
└─ README.uk.md                # Ukrainian documentation
```

## Build from source

### Requirements

- Windows 11 (x64) with WebView2 Runtime installed (included in Windows 11).
- Node.js 20+ and npm.
- Rust stable and C/C++ build tools (Visual Studio Build Tools "Desktop development with C++", or GNU tools as described below).

### Development

```powershell
npm install
npm run tauri dev
```

### Release build

```powershell
npm run tauri build
```

The build produces:

- `src-tauri/target/release/pc-command-center.exe` (portable executable; copy `WebView2Loader.dll` from the same folder next to it)
- `src-tauri/target/release/bundle/nsis/PC Command Center_1.0.0_x64-setup.exe` (NSIS installer)

To build and copy both artifacts into `release/` in one step:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build-release.ps1
```

### Building without Visual Studio (GNU toolchain)

When MSVC Build Tools are not available, the `x86_64-pc-windows-gnu` Rust toolchain and MinGW-w64 (UCRT) can be used. Add the MinGW `bin` folder and `%USERPROFILE%\.cargo\bin` to `PATH` before building:

```powershell
$env:PATH = "<path-to-mingw64>\bin;$env:USERPROFILE\.cargo\bin;$env:PATH"
npm run tauri build
```

The linker warning `ld.exe: .rsrc merge failure: multiple non-default manifests` is harmless.

## Where data is stored

- Settings and backups of disabled registry startup entries: `%APPDATA%\com.pccommandcenter.app\data.db`
- Startup files disabled by the app: `%APPDATA%\PC Command Center\disabled_startup\` (user scope) or `%PROGRAMDATA%\PC Command Center\disabled_startup\` (system scope, when permitted).

The exact paths are always shown in **Settings → About & data**.

## Quality checks

```powershell
npm run check                 # TypeScript
npm run build                 # TypeScript + Vite production build
cargo test --manifest-path src-tauri/Cargo.toml --lib   # Rust unit tests (36 tests)
cargo check --manifest-path src-tauri/Cargo.toml
```

## License

MIT © 2026 LinxArch. See [LICENSE](LICENSE) for details.
