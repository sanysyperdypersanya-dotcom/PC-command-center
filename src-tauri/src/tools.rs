use crate::error::AppError;
use crate::models::ToolInfo;
use crate::util::find_executable;
use std::path::PathBuf;
use std::process::Command;

struct ToolDef {
    id: &'static str,
    name: &'static str,
    description: &'static str,
    category: &'static str,
    icon: &'static str,
    requires_admin: bool,
    program: &'static str,
    args: &'static [&'static str],
    path_override: Option<&'static str>,
}

const TOOLS: &[ToolDef] = &[
    ToolDef {
        id: "task-manager",
        name: "Task Manager",
        description: "Процеси, продуктивність, автозапуск і служби",
        category: "system",
        icon: "activity",
        requires_admin: false,
        program: "taskmgr.exe",
        args: &[],
        path_override: None,
    },
    ToolDef {
        id: "device-manager",
        name: "Device Manager",
        description: "Обладнання, драйвери та конфлікти пристроїв",
        category: "system",
        icon: "cpu",
        requires_admin: false,
        program: "mmc.exe",
        args: &["devmgmt.msc"],
        path_override: None,
    },
    ToolDef {
        id: "services",
        name: "Services",
        description: "Служби Windows, тип запуску та стан",
        category: "system",
        icon: "settings-2",
        requires_admin: false,
        program: "mmc.exe",
        args: &["services.msc"],
        path_override: None,
    },
    ToolDef {
        id: "computer-management",
        name: "Computer Management",
        description: "Єдина консоль для керування системою",
        category: "system",
        icon: "wrench",
        requires_admin: true,
        program: "mmc.exe",
        args: &["compmgmt.msc"],
        path_override: None,
    },
    ToolDef {
        id: "event-viewer",
        name: "Event Viewer",
        description: "Журнали подій Windows і діагностика помилок",
        category: "diagnostics",
        icon: "scroll-text",
        requires_admin: false,
        program: "mmc.exe",
        args: &["eventvwr.msc"],
        path_override: None,
    },
    ToolDef {
        id: "resource-monitor",
        name: "Resource Monitor",
        description: "Детальний моніторинг CPU, пам'яті, диска й мережі",
        category: "diagnostics",
        icon: "line-chart",
        requires_admin: false,
        program: "resmon.exe",
        args: &[],
        path_override: None,
    },
    ToolDef {
        id: "performance-monitor",
        name: "Performance Monitor",
        description: "Лічильники продуктивності та власні графіки",
        category: "diagnostics",
        icon: "gauge",
        requires_admin: false,
        program: "perfmon.exe",
        args: &[],
        path_override: None,
    },
    ToolDef {
        id: "system-information",
        name: "System Information",
        description: "Повна апаратна та програмна конфігурація",
        category: "system",
        icon: "info",
        requires_admin: false,
        program: "msinfo32.exe",
        args: &[],
        path_override: None,
    },
    ToolDef {
        id: "dxdiag",
        name: "DirectX Diagnostic Tool",
        description: "Діагностика DirectX, відео- та аудіопристроїв",
        category: "diagnostics",
        icon: "monitor-play",
        requires_admin: false,
        program: "dxdiag.exe",
        args: &[],
        path_override: None,
    },
    ToolDef {
        id: "disk-management",
        name: "Disk Management",
        description: "Розділи, томи та ініціалізація дисків",
        category: "storage",
        icon: "hard-drive",
        requires_admin: true,
        program: "mmc.exe",
        args: &["diskmgmt.msc"],
        path_override: None,
    },
    ToolDef {
        id: "task-scheduler",
        name: "Task Scheduler",
        description: "Заплановані завдання та тригери Windows",
        category: "system",
        icon: "calendar-clock",
        requires_admin: false,
        program: "mmc.exe",
        args: &["taskschd.msc"],
        path_override: None,
    },
    ToolDef {
        id: "registry-editor",
        name: "Registry Editor",
        description: "Перегляд і редагування реєстру Windows",
        category: "system",
        icon: "database",
        requires_admin: false,
        program: "regedit.exe",
        args: &[],
        path_override: None,
    },
    ToolDef {
        id: "control-panel",
        name: "Control Panel",
        description: "Класична панель керування Windows",
        category: "system",
        icon: "sliders-horizontal",
        requires_admin: false,
        program: "control.exe",
        args: &[],
        path_override: None,
    },
    ToolDef {
        id: "windows-settings",
        name: "Windows Settings",
        description: "Параметри Windows 11",
        category: "system",
        icon: "settings",
        requires_admin: false,
        program: "explorer.exe",
        args: &["ms-settings:"],
        path_override: None,
    },
    ToolDef {
        id: "about-pc",
        name: "About PC",
        description: "Відомості про пристрій, процесор і пам'ять",
        category: "system",
        icon: "laptop",
        requires_admin: false,
        program: "explorer.exe",
        args: &["ms-settings:about"],
        path_override: None,
    },
    ToolDef {
        id: "windows-update",
        name: "Windows Update",
        description: "Оновлення системи та історія встановлень",
        category: "system",
        icon: "refresh-cw",
        requires_admin: false,
        program: "explorer.exe",
        args: &["ms-settings:windowsupdate"],
        path_override: None,
    },
    ToolDef {
        id: "installed-apps",
        name: "Installed Apps",
        description: "Встановлені програми та компоненти",
        category: "system",
        icon: "package",
        requires_admin: false,
        program: "explorer.exe",
        args: &["ms-settings:appsfeatures"],
        path_override: None,
    },
    ToolDef {
        id: "msconfig",
        name: "System Configuration",
        description: "Завантаження, служби та параметри запуску",
        category: "system",
        icon: "list-checks",
        requires_admin: false,
        program: "msconfig.exe",
        args: &[],
        path_override: None,
    },
    ToolDef {
        id: "power-options",
        name: "Power Options",
        description: "Схеми електроживлення та плани живлення",
        category: "system",
        icon: "battery-charging",
        requires_admin: false,
        program: "control.exe",
        args: &["powercfg.cpl"],
        path_override: None,
    },
    ToolDef {
        id: "network-connections",
        name: "Network Connections",
        description: "Адаптери, IP-параметри та стани підключень",
        category: "network",
        icon: "network",
        requires_admin: false,
        program: "control.exe",
        args: &["ncpa.cpl"],
        path_override: None,
    },
    ToolDef {
        id: "firewall",
        name: "Windows Firewall",
        description: "Правила брандмауера Windows Defender",
        category: "network",
        icon: "shield",
        requires_admin: true,
        program: "mmc.exe",
        args: &["wf.msc"],
        path_override: None,
    },
    ToolDef {
        id: "startup-folder",
        name: "Startup Folder",
        description: "Папка автозапуску поточного користувача",
        category: "system",
        icon: "folder-open",
        requires_admin: false,
        program: "explorer.exe",
        args: &["shell:startup"],
        path_override: None,
    },
    ToolDef {
        id: "recycle-bin",
        name: "Recycle Bin",
        description: "Вміст кошика Windows",
        category: "storage",
        icon: "trash-2",
        requires_admin: false,
        program: "explorer.exe",
        args: &["shell:RecycleBinFolder"],
        path_override: None,
    },
    ToolDef {
        id: "command-prompt",
        name: "Command Prompt",
        description: "Класичний командний рядок Windows",
        category: "developer",
        icon: "terminal",
        requires_admin: false,
        program: "cmd.exe",
        args: &[],
        path_override: None,
    },
    ToolDef {
        id: "powershell",
        name: "PowerShell",
        description: "Windows PowerShell 5.1",
        category: "developer",
        icon: "square-terminal",
        requires_admin: false,
        program: "powershell.exe",
        args: &[],
        path_override: None,
    },
    ToolDef {
        id: "windows-terminal",
        name: "Windows Terminal",
        description: "Сучасний термінал Windows",
        category: "developer",
        icon: "terminal-square",
        requires_admin: false,
        program: "wt.exe",
        args: &[],
        path_override: None,
    },
    ToolDef {
        id: "nvidia-app",
        name: "NVIDIA App",
        description: "Драйвери, ігри, оверлей і налаштування NVIDIA",
        category: "hardware",
        icon: "zap",
        requires_admin: false,
        program: "NVIDIA App.exe",
        args: &[],
        path_override: Some(r"C:\Program Files\NVIDIA Corporation\NVIDIA App\CEF\NVIDIA App.exe"),
    },
    ToolDef {
        id: "nvidia-control-panel",
        name: "NVIDIA Control Panel",
        description: "Класична панель керування NVIDIA",
        category: "hardware",
        icon: "sliders",
        requires_admin: false,
        program: "nvcplui.exe",
        args: &[],
        path_override: Some(r"C:\Program Files\NVIDIA Corporation\Control Panel Client\nvcplui.exe"),
    },
];

fn resolve_program(def: &ToolDef) -> Option<PathBuf> {
    if let Some(path) = def.path_override {
        let path = PathBuf::from(path);
        return path.is_file().then_some(path);
    }
    find_executable(def.program)
}

fn is_available(def: &ToolDef) -> bool {
    if resolve_program(def).is_none() {
        return false;
    }
    if def.program.eq_ignore_ascii_case("mmc.exe") {
        if let Some(snap_in) = def.args.first() {
            if snap_in.to_ascii_lowercase().ends_with(".msc") {
                let system_root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
                let snap_in_path = PathBuf::from(system_root)
                    .join("System32")
                    .join(snap_in);
                if !snap_in_path.is_file() {
                    return false;
                }
            }
        }
    }
    true
}

pub fn get_tools() -> Vec<ToolInfo> {
    TOOLS
        .iter()
        .map(|def| ToolInfo {
            id: def.id.to_string(),
            name: def.name.to_string(),
            description: def.description.to_string(),
            category: def.category.to_string(),
            icon: def.icon.to_string(),
            requires_admin: def.requires_admin,
            available: is_available(def),
            path_hint: def.path_override.map(|path| path.to_string()),
        })
        .collect()
}

pub fn launch_tool(id: &str) -> Result<(), AppError> {
    let def = TOOLS
        .iter()
        .find(|def| def.id == id)
        .ok_or_else(|| AppError::new("TOOL_NOT_FOUND", "Невідомий системний інструмент."))?;
    let program = resolve_program(def).ok_or_else(|| {
        AppError::new(
            "TOOL_NOT_AVAILABLE",
            format!("«{}» не знайдено на цьому комп'ютері.", def.name),
        )
    })?;
    if !is_available(def) {
        return Err(AppError::new(
            "TOOL_NOT_AVAILABLE",
            format!("«{}» недоступний у цій системі.", def.name),
        ));
    }
    Command::new(&program)
        .args(def.args)
        .spawn()
        .map_err(|err| {
            AppError::new(
                "LAUNCH_FAILED",
                format!("Не вдалося запустити «{}»: {err}", def.name),
            )
        })?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn tool_ids_are_unique() {
        let ids: HashSet<&str> = TOOLS.iter().map(|tool| tool.id).collect();
        assert_eq!(ids.len(), TOOLS.len());
    }

    #[test]
    fn tool_arguments_contain_no_shell_metacharacters() {
        for tool in TOOLS {
            for arg in tool.args {
                assert!(!arg.contains('&'), "{} arg has &", tool.id);
                assert!(!arg.contains('|'), "{} arg has |", tool.id);
                assert!(!arg.contains('>'), "{} arg has >", tool.id);
                assert!(!arg.contains('<'), "{} arg has <", tool.id);
            }
        }
    }

    #[test]
    fn unknown_tool_is_rejected() {
        let err = launch_tool("definitely-not-a-tool").unwrap_err();
        assert_eq!(err.code, "TOOL_NOT_FOUND");
    }
}
