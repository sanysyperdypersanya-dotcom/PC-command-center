# PC Command Center

**[English](README.md)** | Українська

**PC Command Center** — настільний застосунок для Windows 11, який показує стан комп'ютера «від операційної системи до ядра»: процесор, пам'ять, відеокарту NVIDIA, диски, мережу, процеси, автозапуск, очищення тимчасових файлів і вбудовані утиліти Windows.

Усі показники реальні: застосунок читає дані з `sysinfo`, NVIDIA NVML, WMI, реєстру Windows і Win32 API. Демонстраційних або вигаданих метрик немає. Інтерфейс — українською (за замовчуванням) та англійською.

![Панель огляду](docs/screenshots/dashboard.jpg)

| Обладнання | Процеси |
| --- | --- |
| ![Обладнання](docs/screenshots/hardware.jpg) | ![Процеси](docs/screenshots/processes.jpg) |

| Очищення | Інструменти Windows |
| --- | --- |
| ![Очищення](docs/screenshots/cleaner.jpg) | ![Інструменти Windows](docs/screenshots/tools.jpg) |

Більше знімків: [Обладнання — накопичувачі, виробник і стан](docs/screenshots/hardware-disks.jpg), [Накопичувачі](docs/screenshots/storage.jpg), [Dashboard англійською, тема Violet](docs/screenshots/dashboard-en.jpg), [Settings англійською](docs/screenshots/settings-en.jpg).

## Завантаження

Готові збірки опубліковані на сторінці **[Releases](https://github.com/sanysyperdypersanya-dotcom/PC-command-center/releases/latest)**:

- `PC-Command-Center-1.0.0-portable-win64.zip` — портативна версія: розпакуйте архів і запустіть `PC Command Center.exe`.
- `PC-Command-Center-1.0.0-x64-setup.exe` — інсталятор NSIS для поточного користувача (створює ярлики та встановлює застосунок).

---

## Можливості

| Розділ | Що робить |
| --- | --- |
| **Панель огляду** | Живі показники CPU / RAM / GPU у вигляді кільцевих індикаторів, графік динаміки за 90 секунд, мережева активність із мініграфіком, заповнення дисків, топ-6 найактивніших процесів. |
| **Обладнання** | ОС, ядро, збірка, час роботи, процесор (навантаження по потоках, частота, температура), модулі пам'яті з WMI (слоти, тип, швидкість, виробник), відеокарти NVIDIA (NVML), материнська плата, BIOS, накопичувачі (виробник, модель, інтерфейс NVMe/SATA, прошивка, стан здоров'я Windows, заповнення томів), мережеві інтерфейси. Звіт про систему: копіювання в буфер обміну та збереження як PDF-файлу (A4, багатосторінковий, зі шрифтами Windows). |
| **Процеси** | Пошук за назвою, PID, шляхом чи командним рядком; фільтри «Усі / Мої процеси / Захищені»; сортування за стовпцями; картка деталей; автооновлення. Коректне закриття (WM_CLOSE) або примусове завершення з підтвердженням. Критичні системні процеси та сам застосунок захищені від завершення. |
| **Автозапуск** | Записи реєстру (HKCU/HKLM `Run`) і папок Startup (користувача та системної). Вимкнення не видаляє записи: реєстрові зберігаються в SQLite, файли переносяться до резервної теки. Системні записи без прав адміністратора заблоковані. |
| **Накопичувачі** | Картки дисків із заповненням, фоновий пошук великих файлів із прогресом у реальному часі, скасуванням, лімітом кількості та відкриттям файлу в Провіднику. |
| **Очищення** | Сканування категорій (тимчасові файли користувача й Windows, звіти про збої, кеш мініатюр, кошик), вибір категорій, підтвердження перед видаленням, звіт про звільнене місце та пропущені файли. Видаляються лише файли, старші за 24 години. |
| **Інструменти Windows** | Швидкий запуск вбудованих утиліт (Диспетчер завдань, керування комп'ютером, реєстр, служби, керування дисками, PowerShell, CMD, NVIDIA App, NVIDIA Control Panel та ін.) із фіксованого списку дозволених програм. |
| **Налаштування** | 4 теми оформлення (Midnight, Violet, Emerald, Daylight), мова інтерфейсу, частота оновлення (500–5000 мс), запуск разом із Windows, значок у треї, згортання в трей замість закриття, шляхи до теки даних і бази SQLite. |

---

## Реальні джерела даних

- **CPU, RAM, диски, мережа, процеси** — крейт `sysinfo`.
- **NVIDIA GPU** — NVML через `nvml-wrapper` (температура, завантаження GPU та шини пам'яті, відеопам'ять, споживання й ліміт потужності, вентилятор, частоти, PCI Bus ID, версія драйвера). Якщо NVML недоступний або відеокарти NVIDIA немає, GPU-показники коректно позначаються як недоступні.
- **Модулі пам'яті, материнська плата, BIOS** — WMI (`Win32_PhysicalMemory`, `Win32_BaseBoard`, `Win32_BIOS`).
- **Виробник, модель, прошивка та стан накопичувачів** — WMI `root\Microsoft\Windows\Storage` (`MSFT_PhysicalDisk`, `MSFT_Disk`, `MSFT_Partition`): апаратний стан Healthy / Warning / Unhealthy / Unknown, робочий статус, інтерфейс і медіатип. Якщо Windows не повертає виробника для NVMe-диска, бренд визначається з назви моделі.
- **Версія ОС, редакція, збірка, ядро, права процесу** — реєстр Windows і Win32 API (`windows` crate).
- **Автозапуск** — реєстр (`Run`) і файлова система.
- **Налаштування та резервні копії вимкненого автозапуску** — локальна база SQLite (`rusqlite`).

Збір метрик виконується у фоновому потоці з інтервалом 1 секунда. Інтерфейс опитує готовий знімок стану через асинхронні команди Tauri, тому UI не блокується.

---

## Безпека

- Завершення процесів — лише за явним підтвердженням; критичні процеси та сам застосунок захищені.
- Очищення ніколи не видаляє файли, молодші за 24 години, не переслідує символічні посилання й пропускає заблоковані файли.
- Вимкнення автозапуску не видаляє записи — їх можна відновити на вкладці «Вимкнені в застосунку».
- Інструменти Windows запускаються напряму (`std::process::Command`) із фіксованого allowlist без командної оболонки.
- Права адміністратора не вимагаються: застосунок працює зі стандартними правами, а недоступні без адміністратора дії чесно позначаються в інтерфейсі.
- Застосунок працює в одному екземплярі: повторний запуск EXE (із ярлика, трею чи автозапуску) показує вже відкрите вікно, а не створює другу копію.

---

## Технології

- **Backend:** Rust (stable), Tauri 2, Tokio, `sysinfo`, `windows`, `nvml-wrapper`, `rusqlite`, `wmi`, `walkdir`, `serde`, `tracing`, `tauri-plugin-single-instance`.
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Recharts, Lucide Icons.
- **Збірка:** Tauri CLI 2, NSIS (інсталятор для поточного користувача) + портативний EXE.

---

## Структура проєкту

```
pc-command-center/
├─ src/                        # React + TypeScript інтерфейс
│  ├─ components/              # TitleBar, Sidebar, Gauge, Charts, Toast, ConfirmDialog, ui
│  ├─ lib/                     # api, i18n (uk/en), themes, format, report (звіт), app-context
│  ├─ pages/                   # Dashboard, Hardware, Processes, Startup, Storage, Cleaner, Tools, Settings
│  ├─ App.tsx                  # оболонка застосунку, опитування знімка, провайдери
│  └─ index.css                # теми (CSS-змінні) та Fluent-стилі
├─ src-tauri/                  # Rust-бекенд Tauri
│  ├─ src/
│  │  ├─ lib.rs                # команди Tauri, трей, close-to-tray, ініціалізація
│  │  ├─ monitor.rs            # фоновий семплер, історія показників, NVML
│  │  ├─ processes.rs          # список процесів, WM_CLOSE / примусове завершення
│  │  ├─ startup.rs            # автозапуск (реєстр + папки Startup)
│  │  ├─ storage.rs            # диски, фоновий пошук великих файлів
│  │  ├─ cleaner.rs            # сканування та безпечне очищення
│  │  ├─ tools.rs              # allowlist інструментів Windows
│  │  ├─ system_info.rs        # WMI, реєстр, відомості про систему
│  │  ├─ windows_api.rs        # Win32 API (права, процеси, вікна, кошик)
│  │  ├─ settings.rs           # SQLite: налаштування та вимкнений автозапуск
│  │  ├─ report.rs             # PDF-звіт (printpdf, системні шрифти, діалог збереження rfd)
│  │  ├─ state.rs, models.rs, error.rs, util.rs
│  ├─ icons/                   # іконки застосунку
│  ├─ capabilities/            # дозволи Tauri
│  └─ tauri.conf.json          # конфігурація вікна та збірки
├─ docs/superpowers/           # специфікація та план реалізації
├─ docs/screenshots/           # знімки інтерфейсу
├─ scripts/build-release.ps1   # автоматична збірка + копіювання в release/
├─ release/                    # готові EXE та інсталятор
├─ README.md                   # документація англійською
└─ README.uk.md                # ця документація українською
```

---

## Готові артефакти

Після збірки в теці `release/` лежать:

- `PC Command Center\PC Command Center.exe` + `WebView2Loader.dll` — портативна версія (не потребує встановлення; DLL має лежати поруч із EXE).
- `PC Command Center_1.0.0_x64-setup.exe` — інсталятор NSIS для поточного користувача (встановлює застосунок, `WebView2Loader.dll` і ярлики).

Автоматизувати збірку й копіювання артефактів можна скриптом:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build-release.ps1
```

Застосунок не підписаний сертифікатом коду, тому SmartScreen може показати попередження під час першого запуску.

---

## Запуск із вихідного коду

### Вимоги

- Windows 11 (x64) із встановленим WebView2 Runtime (у Windows 11 уже є).
- Node.js 20+ і npm.
- Rust stable та компоненти збірки C/C++ (Visual Studio Build Tools «Desktop development with C++» або інструменти GNU, як описано нижче).

### Розробка

```powershell
npm install
npm run tauri dev
```

### Збірка

```powershell
npm run tauri build
```

Готові файли з'являться у:

- `src-tauri/target/release/pc-command-center.exe`
- `src-tauri/target/release/bundle/nsis/PC Command Center_1.0.0_x64-setup.exe`

### Збірка без Visual Studio (GNU-інструменти)

Якщо Build Tools відсутні, використовується Rust-тулчейн `x86_64-pc-windows-gnu` і MinGW-w64 (UCRT). Перед збіркою додайте до `PATH` теку `bin` MinGW та `%USERPROFILE%\.cargo\bin`:

```powershell
$env:PATH = "<шлях-до-mingw64>\bin;$env:USERPROFILE\.cargo\bin;$env:PATH"
npm run tauri build
```

Попередження лінкера `ld.exe: .rsrc merge failure: multiple non-default manifests` не є критичним.

---

## Де зберігаються дані

- Налаштування та резервні копії вимкнених записів реєстру: `%APPDATA%\com.pccommandcenter.app\data.db`
- Файли автозапуску, вимкнені застосунком: `%APPDATA%\PC Command Center\disabled_startup\` (для користувача) або `%PROGRAMDATA%\PC Command Center\disabled_startup\` (для системи, якщо є права).

Точні шляхи завжди показані в розділі **Налаштування → Про застосунок і дані**.

---

## Перевірка якості

```powershell
npm run check                 # TypeScript
npm run build                 # TypeScript + Vite production build
cargo test --manifest-path src-tauri/Cargo.toml --lib   # модульні тести Rust (36 тестів)
cargo check --manifest-path src-tauri/Cargo.toml
```

---

## Ліцензія

MIT © 2026 LinxArch. Деталі — у файлі [LICENSE](LICENSE).
