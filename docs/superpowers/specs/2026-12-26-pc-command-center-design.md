# PC Command Center — дизайн

**Дата:** 2026-12-26
**Статус:** затверджено специфікацією користувача; реалізація за планом.

## Ідея

PC Command Center — настільна програма для Windows 11, яка збирає в одному
преміальному темному інтерфейсі все, що потрібно знати про комп'ютер: від
версії Windows і ядра до процесів, автозапуску, дисків, мережі та NVIDIA GPU.
Кожен показник береться з реального джерела (sysinfo, NVML, Windows API,
реєстр, файлова система). Демонстраційних або вигаданих значень немає.

## Цілі

- Dashboard із реальними CPU, GPU, RAM, дисками та мережею.
- Hardware Monitor: докладні характеристики, історія графіків, per-core CPU,
  VRAM, температура/потужність/вентилятор GPU, інформація про ОС і ядро.
- Processes: пошук, сортування, деталі, безпечне завершення з підтвердженням.
- Startup Manager: реєстр Run (HKCU/HKLM, зокрема WOW6432Node) і папки
  автозапуску; вимкнення/ввімкнення без видалення записів.
- Storage: реальні диски, пошук великих файлів із прогресом і скасуванням.
- Cleaner: безпечне очищення тимчасових файлів, старших за 24 години,
  кошика, crash dump і thumbnail cache; підтвердження перед очищенням.
- Windows Tools: запуск лише дозволеного списку системних інструментів.
- Settings: теми, мова (українська/англійська), автозапуск, частота
  оновлення, системний трей, згортання в трей.

## Не-цілі

- Не запускаємо довільні shell-команди й не редагуємо реєстр поза
  дозволеними гілками автозапуску.
- Не видаляємо файли без явного підтвердження користувача.
- Не вимагаємо адміністратора для звичайних операцій. Системні записи
  автозапуску та Windows Temp доступні лише для читання/частково без прав
  адміністратора; інтерфейс чесно показує це.
- Не використовуємо фіктивні температуру CPU, швидкість RAM тощо. Якщо
  датчик недоступний — показуємо «Н/Д» і пояснення.

## Підходи

1. **Tauri 2 + React (обрано).** Rust-бекенд із tokio, sysinfo, NVML,
   windows-rs, rusqlite; React/TS/Vite/Tailwind/Recharts/Lucide. Малий
   розмір EXE, нативний доступ до Windows API, асинхронні команди.
2. Electron + Node native addons. Простіше для фронтенду, але важчий
   дистрибутив, гірша інтеграція з Windows API і NVML.
3. WinUI 3 + Rust-сервіс. Найбільш «нативно», але не відповідає заданому
   стеку й ускладнює збірку без MSVC/Visual Studio.

Обрано підхід 1, як указано в специфікації.

## Архітектура

- **Rust/Tauri**: фоновий семплер моніторингу (tokio interval, 1 с) пише
  знімок у `RwLock`; історія — кільцевий буфер на 180 точок. Команди
  `get_snapshot`, `get_history`, `get_processes`, `terminate_process`,
  `get_startup_entries`, `set_startup_enabled`, `get_disks`,
  `scan_large_files`, `cancel_large_file_scan`, `reveal_in_explorer`,
  `scan_cleaner`, `clean_items`, `get_tools`, `launch_tool`,
  `get_settings`, `update_settings`, `get_system_info`.
- Важкі операції (процеси, пошук файлів, очищення, збір system info)
  виконуються в `spawn_blocking`, UI не блокується.
- **SQLite (rusqlite, bundled)**: таблиці `settings` і
  `disabled_startup`. Шлях — `%APPDATA%\PC Command Center\data.db`.
- **NVML**: `nvml-wrapper`; якщо бібліотека/пристрій недоступні, знімок
  містить `gpu: null` і `gpu_error`, UI показує акуратний empty state.
- **Windows API (windows-rs)**: завершення процесів, перевірка elevation,
  кошик, DWM-заокруглення вікна, запуск інструментів через allowlist.
- **Frontend**: React 19 + TypeScript + Vite + Tailwind; власна бібліотека
  компонентів (Card, RadialGauge, Sparkline, Toggle, ConfirmDialog, Toast),
  Recharts для історії, Lucide для іконок. Теми через CSS-змінні.

## Контракти даних (основне)

- `Snapshot`: `timestamp_ms`, `cpu`, `memory`, `gpus[]`, `gpu_error`,
  `disks[]`, `network`, `system`.
- `CpuStats`: `usage_percent`, `per_core[]`, `frequency_mhz`, `brand`,
  `physical_cores`, `logical_cores`, `temperature_c`.
- `MemoryStats`: `total_bytes`, `used_bytes`, `available_bytes`,
  `swap_total_bytes`, `swap_used_bytes`, `usage_percent`.
- `GpuStats`: `index`, `name`, `temperature_c`, `utilization_percent`,
  `memory_utilization_percent`, `vram_total_bytes`, `vram_used_bytes`,
  `power_watts`, `power_limit_watts`, `fan_percent`, `clock_mhz`.
- `DiskStats`: `name`, `mount_point`, `file_system`, `total_bytes`,
  `available_bytes`, `used_bytes`, `usage_percent`, `is_removable`, `kind`.
- `NetworkStats`: `received_per_sec`, `transmitted_per_sec`,
  `total_received_bytes`, `total_transmitted_bytes`, `interfaces[]`.
- `HistoryPoint`: `t`, `cpu`, `ram`, `gpu`, `gpu_temp`, `net_rx`, `net_tx`.
- `ProcessInfo`: `pid`, `name`, `cpu_percent`, `memory_bytes`, `status`,
  `exe`, `cmd`, `user`, `start_time`, `run_time_secs`, `parent_pid`,
  `protected`.
- `StartupEntry`: `id`, `name`, `command`, `location`, `scope`, `source`,
  `enabled`, `can_toggle`, `locked_reason`.
- `CleanerCategory`: `id`, `label`, `description`, `file_count`,
  `total_bytes`, `requires_admin`, `available`.
- `Settings`: `theme`, `language`, `refresh_ms`, `start_with_windows`,
  `minimize_to_tray`, `tray_enabled`, `accent`.

## Дизайн інтерфейсу

- Вікно 1440×900 за замовчуванням, мінімум 1080×700; кастомний titlebar
  з drag-зоною та кнопками згортання/розгортання/закриття.
- Ліва бічна панель 248 px із логотипом, навігацією та карткою стану
  системи; на вузьких екранах — компактна/прихована з кнопкою меню.
- Темна палітра: майже чорний фон, скляні картки з тонкою рамкою,
  акцентні градієнти (за замовчуванням electric blue → violet).
- Dashboard: привітання з реальним ім'ям користувача/хостом, health-картка,
  4 великі картки (CPU, GPU, RAM, Storage) з радіальними гейджами й
  спарклайнами, мережевий графік, швидкі дії.
- Анімації: появи карток, плавні переходи гейджів, hover-підсвітка,
  повага до `prefers-reduced-motion`.
- Теми: Midnight (за замовчуванням), Violet, Emerald, Daylight.
- Мова: українська (за замовчуванням) та англійська; перемикач у Settings.

## Безпека та надійність

- Завершення процесів: підтвердження; критичні процеси (System, Idle,
  Registry, Memory Compression, csrss, wininit, winlogon, services, lsass,
  smss, fontdrvhost, dwm) заблоковані на бекенді; за замовчуванням
  надсилається WM_CLOSE вікнам процесу, примусове завершення — лише після
  окремого підтвердження.
- Cleaner видаляє лише файли, старші за 24 години, у дозволених категоріях;
  заблоковані файли пропускаються й підраховуються; кошик очищується через
  `SHEmptyRecycleBinW`.
- Startup: HKCU змінюється без адміністратора; HKLM — лише за наявності
  elevation, інакше `can_toggle=false`. Вимкнені записи зберігаються в БД
  і відновлюються, а не видаляються.
- Tools: тільки фіксований allowlist; жодних довільних аргументів від
  фронтенду.
- Помилки повертаються як серіалізовані `AppError` з кодом і повідомленням;
  UI показує toast/error state, не падає.

## Збірка

- Середовище: Windows 11 x64, Node 24, Rust stable. У цій машині немає
  MSVC Build Tools і немає прав адміністратора, тому використовується
  per-user Rust toolchain `x86_64-pc-windows-gnu` + portable WinLibs
  MinGW-w64 (UCRT). WebView2 Runtime уже встановлено.
- `npm run tauri build` → portable EXE і NSIS installer у `release/`.
- Перевірки після кожного етапу: `cargo check`/`cargo test`, `tsc --noEmit`,
  `npm run build`, запуск збірки й візуальна перевірка.
