use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
use tauri_plugin_clipboard_manager::ClipboardExt;

use crate::backend::BackendManager;
use crate::commands::{focus_main_window, open_or_reveal_path};

pub fn init_tray(app: &AppHandle) -> Result<(), String> {
    let show_item = MenuItemBuilder::with_id("tray_show", "显示窗口 / Show Window")
        .build(app)
        .map_err(|e| format!("Failed to create show tray item: {e}"))?;
    let copy_mcp_item = MenuItemBuilder::with_id("tray_copy_mcp", "复制 MCP 端点 / Copy MCP URL")
        .build(app)
        .map_err(|e| format!("Failed to create copy-mcp tray item: {e}"))?;
    let open_ws_item = MenuItemBuilder::with_id("tray_open_ws", "打开工作区目录 / Open Workspace")
        .build(app)
        .map_err(|e| format!("Failed to create open-ws tray item: {e}"))?;
    let quit_item = MenuItemBuilder::with_id("tray_quit", "安全退出 / Quit")
        .build(app)
        .map_err(|e| format!("Failed to create quit tray item: {e}"))?;

    let menu = MenuBuilder::new(app)
        .items(&[&show_item, &copy_mcp_item, &open_ws_item, &quit_item])
        .build()
        .map_err(|e| format!("Failed to build tray menu: {e}"))?;

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .menu(&menu)
        .tooltip("Hello 3DNeko Studio")
        .on_menu_event(|app_handle, event| match event.id().as_ref() {
            "tray_show" => {
                focus_main_window(app_handle);
            }
            "tray_copy_mcp" => {
                if let Some(mcp) = app_handle.state::<BackendManager>().get_mcp_url() {
                    let _ = app_handle.clipboard().write_text(mcp);
                }
            }
            "tray_open_ws" => {
                if let Some(ws) = app_handle.state::<BackendManager>().get_workspace_dir() {
                    let _ = std::fs::create_dir_all(&ws);
                    let _ = open_or_reveal_path(app_handle, &ws);
                }
            }
            "tray_quit" => {
                app_handle.state::<BackendManager>().shutdown();
                app_handle.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                focus_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder
        .build(app)
        .map_err(|e| format!("Failed to register system tray icon: {e}"))?;
    Ok(())
}
