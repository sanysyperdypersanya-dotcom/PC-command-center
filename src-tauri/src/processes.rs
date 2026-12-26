use crate::error::AppError;
use crate::models::ProcessInfo;
use crate::util::{is_critical_process, normalize_process_cpu};
use crate::windows_api;
use std::ffi::OsString;
use std::sync::{Arc, Mutex};
use sysinfo::{ProcessesToUpdate, System, Users};

pub fn collect_processes(system: &mut System) -> Vec<ProcessInfo> {
    system.refresh_processes(ProcessesToUpdate::All, true);
    let logical_cores = system.cpus().len().max(1);
    let users = Users::new_with_refreshed_list().ok();

    let mut processes: Vec<ProcessInfo> = system
        .processes()
        .iter()
        .map(|(pid, process)| {
            let pid_u32 = pid.as_u32();
            let name = process.name().to_string_lossy().to_string();
            let user = process
                .user_id()
                .and_then(|uid| users.as_ref().and_then(|list| list.get_user_by_id(uid)))
                .map(|user| user.name().to_string());
            ProcessInfo {
                pid: pid_u32,
                name: name.clone(),
                cpu_percent: normalize_process_cpu(process.cpu_usage(), logical_cores),
                memory_bytes: process.memory(),
                virtual_memory_bytes: process.virtual_memory(),
                status: process.status().to_string(),
                exe: process.exe().map(|path| path.to_string_lossy().to_string()),
                cmd: (!process.cmd().is_empty()).then(|| format_command_line(process.cmd())),
                user,
                start_time: process.start_time(),
                run_time_secs: process.run_time(),
                parent_pid: process.parent().map(|parent| parent.as_u32()),
                protected: is_critical_process(pid_u32, &name),
            }
        })
        .collect();

    processes.sort_by(|a, b| {
        b.cpu_percent
            .partial_cmp(&a.cpu_percent)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| b.memory_bytes.cmp(&a.memory_bytes))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    processes
}

pub fn get_processes(process_sys: &Arc<Mutex<System>>) -> Result<Vec<ProcessInfo>, AppError> {
    let mut system = process_sys
        .lock()
        .map_err(|_| AppError::internal("Не вдалося отримати доступ до списку процесів"))?;
    Ok(collect_processes(&mut system))
}

pub fn terminate_process(
    process_sys: &Arc<Mutex<System>>,
    pid: u32,
    force: bool,
) -> Result<(), AppError> {
    if pid == std::process::id() {
        return Err(AppError::new(
            "PROTECTED_PROCESS",
            "Не можна завершити сам PC Command Center.",
        ));
    }

    let name = {
        let mut system = process_sys
            .lock()
            .map_err(|_| AppError::internal("Не вдалося отримати доступ до списку процесів"))?;
        system.refresh_processes(ProcessesToUpdate::All, true);
        system
            .process(sysinfo::Pid::from_u32(pid))
            .map(|process| process.name().to_string_lossy().to_string())
    };

    let Some(name) = name else {
        return Err(AppError::new(
            "PROCESS_NOT_FOUND",
            "Процес уже не запущений.",
        ));
    };

    if is_critical_process(pid, &name) {
        return Err(AppError::new(
            "PROTECTED_PROCESS",
            format!("«{name}» — критичний системний процес. Його завершення заблоковано."),
        ));
    }

    if force {
        windows_api::terminate_process_force(pid)?;
        return Ok(());
    }

    let closed = windows_api::close_process_windows(pid)?;
    if closed == 0 {
        return Err(AppError::new(
            "NO_WINDOWS",
            "Процес не має видимих вікон для коректного закриття. Увімкніть примусове завершення, щоб зупинити його.",
        ));
    }
    Ok(())
}

pub fn format_command_line(args: &[OsString]) -> String {
    args.iter()
        .map(|arg| {
            let text = arg.to_string_lossy();
            if text.contains(' ') && !text.starts_with('"') {
                format!("\"{text}\"")
            } else {
                text.to_string()
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn command_line_quotes_arguments_with_spaces() {
        let args = vec![
            OsString::from("C:\\Program Files\\App\\app.exe"),
            OsString::from("--flag"),
            OsString::from("hello world"),
        ];
        assert_eq!(
            format_command_line(&args),
            "\"C:\\Program Files\\App\\app.exe\" --flag \"hello world\""
        );
    }
}
