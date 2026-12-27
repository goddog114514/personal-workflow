//! 个人工作流 · 原生桌面应用（Tauri 2 + 系统 WebView2 + 纯 Rust 引擎）
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::PathBuf;
use std::process::Command;
use std::sync::Arc;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use workflow_desktop::engine::Ctx;
use workflow_desktop::server;

struct AppState {
    root: PathBuf,
}

fn has_workflow(dir: &std::path::Path) -> bool {
    dir.join("07_WebUI").join("store").is_dir()
}

/// 安装版数据目录：`WORKFLOW_DATA_DIR` 显式指定优先；否则 `%APPDATA%\个人工作流`。
fn installed_data_dir() -> Option<PathBuf> {
    if let Some(p) = explicit_data_dir() {
        return Some(p);
    }
    std::env::var("APPDATA")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .map(|a| PathBuf::from(a).join("个人工作流"))
}

fn explicit_data_dir() -> Option<PathBuf> {
    std::env::var("WORKFLOW_DATA_DIR")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
}

/// 解析工作流根目录，返回 (根目录, 是否安装版数据目录)。
///
/// 1. `WORKFLOW_DATA_DIR`：强制安装版，数据目录为该路径（测试/自定义位置）
/// 2. `WORKFLOW_ROOT`：工作区模式，直接读写指定工作区
/// 3. 便携模式：exe 所在目录向上 5 层内存在 `07_WebUI/store`
/// 4. 当前目录下存在 `07_WebUI/store`
/// 5. 桌面默认工作区 `~\Desktop\个人日常生活与学习工作流`
/// 6. 安装版独立数据目录：`%APPDATA%\个人工作流`（首次运行释放 exe 内置前端与初始数据）
fn resolve_root() -> Option<(PathBuf, bool)> {
    if let Some(d) = explicit_data_dir() {
        return Some((d, true));
    }
    if let Ok(env) = std::env::var("WORKFLOW_ROOT") {
        let p = PathBuf::from(env);
        if has_workflow(&p) {
            return Some((p, false));
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let mut cur = Some(dir.to_path_buf());
            for _ in 0..5 {
                match cur {
                    Some(d) => {
                        if has_workflow(&d) {
                            return Some((d, false));
                        }
                        cur = d.parent().map(|p| p.to_path_buf());
                    }
                    None => break,
                }
            }
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        if has_workflow(&cwd) {
            return Some((cwd, false));
        }
    }
    if let Ok(profile) = std::env::var("USERPROFILE") {
        let p = PathBuf::from(profile).join("Desktop").join("个人日常生活与学习工作流");
        if has_workflow(&p) {
            return Some((p, false));
        }
    }
    installed_data_dir().map(|d| (d, true))
}

fn log_line(msg: &str) {
    use std::io::Write;
    let path = std::env::temp_dir().join("workflow-desktop.log");
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(f, "{} {}", chrono::Local::now().format("%H:%M:%S"), msg);
    }
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn autostart_enabled() -> bool {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::ERROR_SUCCESS;
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_SZ};
    let subkey = wide("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
    let value = wide("PersonalWorkflow");
    let mut size: u32 = 0;
    unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey.as_ptr()),
            PCWSTR(value.as_ptr()),
            RRF_RT_REG_SZ,
            None,
            None,
            Some(&mut size),
        ) == ERROR_SUCCESS
    }
}

fn set_autostart(enable: bool) -> bool {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::ERROR_SUCCESS;
    use windows::Win32::System::Registry::{RegDeleteKeyValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ};
    let subkey = wide("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
    let value = wide("PersonalWorkflow");
    if enable {
        let exe = std::env::current_exe().map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
        let data = wide(&format!("\"{}\"", exe));
        unsafe {
            RegSetKeyValueW(
                HKEY_CURRENT_USER,
                PCWSTR(subkey.as_ptr()),
                PCWSTR(value.as_ptr()),
                REG_SZ.0,
                Some(data.as_ptr() as *const std::ffi::c_void),
                (data.len() * 2) as u32,
            ) == ERROR_SUCCESS
        }
    } else {
        unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, PCWSTR(subkey.as_ptr()), PCWSTR(value.as_ptr())) == ERROR_SUCCESS }
    }
}

fn main() {
    // 更新等待进程：`个人工作流.exe --wf-apply-update <安装包> <安装目录> <便携版回写路径|空> <启动路径>`
    // 不进入 Tauri，静默安装后重启应用并退出（见 update.rs）。
    if let Some(code) = workflow_desktop::update::handle_apply_mode() {
        std::process::exit(code);
    }

    let mut root_opt: Option<PathBuf> = None;
    let mut port: u16 = 0;

    if let Some((root, installed)) = resolve_root() {
        let mut ready = true;
        if installed {
            // 安装版：释放内置前端与初始数据（只替换非用户组件，不覆盖已有用户数据）
            if let Err(e) = workflow_desktop::seed::prepare_installed(&root) {
                log_line(&format!("prepare_installed failed: {}", e));
                ready = false;
            }
        } else {
            // 工作区模式：已有数据但缺少前端组件时只补缺失，不覆盖任何已有文件
            if let Err(e) = workflow_desktop::seed::ensure_frontend_present(&root) {
                log_line(&format!("ensure_frontend_present failed: {}", e));
            }
        }
        if ready {
            log_line(&format!("root={:?} installed={}", root, installed));
            let ctx = Arc::new(Ctx::new(root.clone()));
            let _ = ctx.regenerate_all();
            port = server::start(ctx);
            root_opt = Some(root);
        }
    }

    let state_root = root_opt.clone().unwrap_or_else(|| PathBuf::from("."));

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main(app);
        }))
        .manage(AppState { root: state_root })
        .setup(move |app| {
            let url = if root_opt.is_some() && port != 0 {
                let parsed: tauri::Url = format!("http://127.0.0.1:{}/", port).parse()?;
                log_line(&format!("setup url={} root={:?}", parsed, root_opt));
                WebviewUrl::External(parsed)
            } else {
                log_line("setup: no root -> placeholder");
                WebviewUrl::App("index.html".into())
            };

            let win = WebviewWindowBuilder::new(app, "main", url)
                .title("个人工作流")
                .inner_size(1320.0, 880.0)
                .min_inner_size(980.0, 640.0)
                .center()
                .build()?;
            log_line(&format!("window built, url={:?}", win.url()));

            // 更新安装完成后由服务端回调退出应用
            let exit_handle = app.handle().clone();
            server::set_exit_hook(move || {
                exit_handle.exit(0);
            });

            // 托盘菜单
            let show_item = MenuItem::with_id(app, "show", "打开主界面", true, None::<&str>)?;
            let folder_item = MenuItem::with_id(app, "folder", "打开工作流文件夹", true, None::<&str>)?;
            let update_item = MenuItem::with_id(
                app,
                "check_update",
                format!("检查更新（当前 v{}）…", workflow_desktop::update::APP_VERSION),
                true,
                None::<&str>,
            )?;
            let sep = PredefinedMenuItem::separator(app)?;
            let auto_item = CheckMenuItem::with_id(app, "autostart", "开机自启", true, autostart_enabled(), None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &folder_item, &update_item, &sep, &auto_item, &sep, &quit_item])?;

            if let Some(icon) = app.default_window_icon().cloned() {
                let auto_for_menu = auto_item.clone();
                TrayIconBuilder::with_id("main-tray")
                    .icon(icon)
                    .tooltip("个人工作流")
                    .menu(&menu)
                    .show_menu_on_left_click(false)
                    .on_menu_event(move |app, event| match event.id().as_ref() {
                        "show" => show_main(app),
                        "folder" => {
                            let root = app.state::<AppState>().root.clone();
                            let _ = Command::new("explorer").arg(root).spawn();
                        }
                        "check_update" => {
                            show_main(app);
                            if let Some(w) = app.get_webview_window("main") {
                                // 通知页面打开“检查更新”弹窗（由 assets/update.js 监听）
                                let _ = w.eval("window.dispatchEvent(new CustomEvent('wf:check-update'))");
                            }
                        }
                        "autostart" => {
                            let target = !autostart_enabled();
                            if set_autostart(target) {
                                let _ = auto_for_menu.set_checked(target);
                            }
                        }
                        "quit" => app.exit(0),
                        _ => {}
                    })
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                            show_main(tray.app_handle());
                        }
                    })
                    .build(app)?;
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("启动个人工作流失败");
}
