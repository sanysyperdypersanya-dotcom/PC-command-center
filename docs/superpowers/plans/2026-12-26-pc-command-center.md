# PC Command Center Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and ship a real Windows 11 desktop app (Tauri 2 + React) that monitors and manages the PC from OS/kernel information down to processes, startup, storage, cleaning, tools and settings, delivered as an EXE.

**Architecture:** A Rust/Tauri backend owns all system access: a tokio sampler keeps a live snapshot and 180-point history; async commands serve processes, startup, storage, cleaner, tools, settings and system info; SQLite stores settings and disabled startup entries. React/TypeScript renders a premium dark Fluent-style UI with real data only.

**Tech Stack:** Rust stable (GNU toolchain on this machine), Tauri 2, Tokio, sysinfo, nvml-wrapper, windows-rs, rusqlite (bundled), serde, tracing, walkdir, winreg; React 19, TypeScript, Vite, Tailwind CSS, Recharts, Lucide.

**Spec:** `docs/superpowers/specs/2026-12-26-pc-command-center-design.md`

## Global Constraints

- No fake/demo metrics; every number comes from sysinfo, NVML, Windows API, registry or filesystem.
- No blocking the UI: heavy work runs in `spawn_blocking`; Tauri commands are async.
- NVML failure or missing NVIDIA GPU is a normal state (`gpu: null`, `gpu_error`), never a crash.
- No arbitrary shell commands; tools launch only from a fixed allowlist.
- Deletion always requires frontend confirmation; cleaner only removes files older than 24h in allowed categories.
- No admin requirement for normal use; system-scope startup entries are read-only without elevation.
- After every stage: Rust compiles, TypeScript compiles, app still runs.
- Final deliverables: portable EXE and NSIS installer under `release/`.

## Review Focus

- NVML missing/failing on a machine without NVIDIA: dashboard and hardware page must still render with a clear empty state.
- Locked/temp files during cleaner: skip, count as skipped, never abort the whole clean.
- Killing critical processes (System, lsass, csrss, etc.): backend must refuse even if frontend is bypassed.
- Startup entries toggled twice / re-enabled externally: no duplicates, no lost commands, HKLM without admin returns a clear error.
- Large-file scan on a huge drive: UI stays responsive, progress updates, cancel stops promptly, access-denied folders are skipped.

---

### Task 1: Scaffold Tauri 2 + React + Tailwind and verify GNU build

**Files:**
- Create: `package.json`, `index.html`, `vite.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `tailwind.config.js`, `postcss.config.js`, `.gitignore`
- Create: `src/main.tsx`, `src/App.tsx`, `src/index.css`, `src/vite-env.d.ts`
- Create: `src-tauri/Cargo.toml`, `src-tauri/build.rs`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`, `src-tauri/src/main.rs`, `src-tauri/src/lib.rs`
- Test: `npm run build`, `cargo check`

**Interfaces:**
- Produces: Tauri app named `pc-command-center`, identifier `com.pccommandcenter.app`, window `main` (1440×900, min 1080×700, custom titlebar), frontend dist `../dist`.

- [ ] Write config and minimal React shell; install npm deps with `npm.cmd install`.
- [ ] Write minimal Tauri Rust entry; run `cargo check` with GNU toolchain + MinGW in PATH.
- [ ] Run `npm run build` and `cargo check`; both pass.
- [ ] Commit scaffold.

### Task 2: Backend models, state, monitor sampler and Dashboard data

**Files:**
- Create: `src-tauri/src/models.rs`, `state.rs`, `monitor.rs`, `error.rs`, `util.rs`, `windows_api.rs`
- Modify: `src-tauri/src/lib.rs`
- Test: unit tests in `monitor.rs`/`util.rs`

**Interfaces:**
- Produces: `Snapshot`, `CpuStats`, `MemoryStats`, `GpuStats`, `DiskStats`, `NetworkStats`, `HistoryPoint`, `SystemBrief`; commands `get_snapshot() -> Snapshot`, `get_history() -> Vec<HistoryPoint>`.
- `MonitorState` holds `snapshot: Snapshot`, `history: VecDeque<HistoryPoint>`; background task ticks every 1000 ms.

- [ ] Implement models with serde camelCase.
- [ ] Implement sampler: sysinfo CPU/RAM/disks/networks, NVML GPU (graceful error), history ring buffer, network rate delta.
- [ ] Add tests for network rate calculation and history cap; run `cargo test`.
- [ ] Commit.

### Task 3: Frontend design system, shell, Dashboard

**Files:**
- Create: `src/types.ts`, `src/lib/api.ts`, `src/lib/format.ts`, `src/lib/i18n.ts`, `src/lib/themes.ts`
- Create: `src/components/*` (Sidebar, TitleBar, Card, RadialGauge, Sparkline, Toggle, Badge, ConfirmDialog, Toast, ChartTooltip, EmptyState, ErrorState)
- Create: `src/pages/Dashboard.tsx`
- Modify: `src/App.tsx`, `src/index.css`, `tailwind.config.js`

**Interfaces:**
- Consumes: `get_snapshot`, `get_history`.
- Produces: navigation shell, theme variables, i18n `t(key)`, formatting helpers (`formatBytes`, `formatRate`, `formatUptime`, `formatPercent`), Dashboard cards.

- [ ] Build design tokens/themes and shell (sidebar, custom titlebar, page transitions).
- [ ] Build Dashboard with real CPU/GPU/RAM/Storage/Network data, health card, quick actions.
- [ ] `tsc --noEmit` + `npm run build` pass; visual check.
- [ ] Commit.

### Task 4: Hardware Monitor and system info

**Files:**
- Create: `src-tauri/src/system_info.rs`, `src/pages/Hardware.tsx`
- Modify: `src-tauri/src/lib.rs`, `src/App.tsx`

**Interfaces:**
- Produces: `get_system_info() -> SystemInfo` (OS, kernel, build, hostname, user, uptime, CPU, GPU, memory modules if available, motherboard/BIOS if available); Hardware page with charts, per-core bars, GPU details, disks, network interfaces.

- [ ] Implement system info via registry/sysinfo/windows-rs; test pure parsing helpers.
- [ ] Build Hardware page; verify compile.
- [ ] Commit.

### Task 5: Processes with safe termination

**Files:**
- Create: `src-tauri/src/processes.rs`, `src/pages/Processes.tsx`
- Modify: `src-tauri/src/lib.rs`, `src/App.tsx`, `src-tauri/capabilities/default.json` if needed

**Interfaces:**
- Produces: `get_processes() -> Vec<ProcessInfo>`, `terminate_process(pid: u32, force: bool) -> Result<(), AppError>`; critical-PID protection; graceful WM_CLOSE then explicit force.

- [ ] Implement process listing in `spawn_blocking`; normalize CPU by logical cores; mark protected.
- [ ] Implement termination via windows-rs; unit-test critical PID predicate.
- [ ] Build Processes page with search, sort, details, confirm modal.
- [ ] Compile + test; commit.

### Task 6: Startup Manager

**Files:**
- Create: `src-tauri/src/startup.rs`, `src/pages/Startup.tsx`
- Modify: `src-tauri/src/lib.rs`, `src/App.tsx`, `src-tauri/src/state.rs`

**Interfaces:**
- Produces: `get_startup_entries() -> Vec<StartupEntry>`, `set_startup_enabled(id: String, enabled: bool) -> Result<(), AppError>`; SQLite `disabled_startup` table; HKCU/HKLM Run + Startup folders; elevation check.

- [ ] Implement enumeration + disable/enable with DB backup; tests for command parsing and id stability.
- [ ] Build Startup page with toggles, badges, lock states, refresh.
- [ ] Compile + test; commit.

### Task 7: Storage and Cleaner

**Files:**
- Create: `src-tauri/src/storage.rs`, `src-tauri/src/cleaner.rs`, `src/pages/Storage.tsx`, `src/pages/Cleaner.tsx`
- Modify: `src-tauri/src/lib.rs`, `src/App.tsx`, `src-tauri/src/state.rs`

**Interfaces:**
- Produces: `get_disks() -> Vec<DiskStats>`, `scan_large_files(root, min_size_mb, limit) -> ScanResult`, `cancel_large_file_scan()`, `reveal_in_explorer(path)`, `scan_cleaner() -> CleanerScan`, `clean_items(categories) -> CleanResult`; events `scan-progress`.

- [ ] Implement disk listing, cancellable large-file scan with progress events, explorer reveal.
- [ ] Implement cleaner scan/clean with 24h rule, skip locked, recycle bin API; tests for age/size helpers.
- [ ] Build Storage and Cleaner pages with confirmation dialogs.
- [ ] Compile + test; commit.

### Task 8: Windows Tools and Settings + tray/autostart

**Files:**
- Create: `src-tauri/src/tools.rs`, `src-tauri/src/settings.rs`, `src/pages/Tools.tsx`, `src/pages/Settings.tsx`
- Modify: `src-tauri/src/lib.rs`, `src-tauri/src/state.rs`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`

**Interfaces:**
- Produces: `get_tools() -> Vec<ToolInfo>`, `launch_tool(id)`, `get_settings() -> Settings`, `update_settings(settings) -> Settings`; tray icon with Show/Quit; HKCU Run autostart; close-to-tray; theme/language/refresh applied live.

- [ ] Implement allowlisted tools and launch.
- [ ] Implement settings persistence, autostart registry, tray and close-to-tray.
- [ ] Build Tools and Settings pages; wire i18n/themes/refresh.
- [ ] Compile + test; commit.

### Task 9: Polish, error states, responsive layout, accessibility

**Files:**
- Modify: all pages/components as needed; `README.md`

**Interfaces:**
- Produces: consistent loading/empty/error states, keyboard-accessible dialogs, reduced-motion support, responsive sidebar, README with build/run instructions.

- [ ] Audit every page for real-data/error/empty states.
- [ ] Add README and screenshots.
- [ ] Compile + test; commit.

### Task 10: Full build, runtime verification and release artifacts

**Files:**
- Create: `release/PC-Command-Center.exe`, `release/PC-Command-Center-Setup.exe`, `scripts/build-release.ps1`

- [ ] Run `cargo test`, `tsc --noEmit`, `npm run build`.
- [ ] Run `npm run tauri build`; fix GNU/WebView2Loader issues if any.
- [ ] Launch built EXE, verify window and real data via screenshot; test key flows.
- [ ] Copy EXE + installer to `release/`; commit.
