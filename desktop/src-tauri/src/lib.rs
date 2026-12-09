pub mod backend;
pub mod commands;
pub mod settings;
pub mod tray;

use std::path::PathBuf;
use tauri::{DragDropEvent, Manager, RunEvent, WindowEvent};

use crate::backend::BackendManager;
use crate::commands::focus_main_window;
use crate::settings::{load_settings, save_settings};

fn resolve_workspace_dir(app_data_dir: &std::path::Path, custom: Option<&str>) -> PathBuf {
    if let Some(raw) = custom {
        let trimmed = raw.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    app_data_dir.join("workspace")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            focus_main_window(app);
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(BackendManager::new())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_local_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("hello-3dneko-studio"));
            let loaded_settings = load_settings(&app_data_dir);
            let _ = save_settings(&app_data_dir, &loaded_settings);

            let workspace_dir = resolve_workspace_dir(
                &app_data_dir,
                loaded_settings.custom_workspace_dir.as_deref(),
            );
            let resource_dir = app.path().resource_dir().ok();

            let backend = app.state::<BackendManager>();
            backend.configure(
                resource_dir,
                workspace_dir,
                loaded_settings.effective_blender_exe(),
                loaded_settings.effective_port(),
            );
            // Never panic on startup failure: surface diagnostic error via get_backend_info IPC
            let _ = backend.start();

            if let Err(err) = tray::init_tray(app.handle()) {
                eprintln!("[Hello 3DNeko Desktop] Tray warning: {err}");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                let path_strings: Vec<String> = paths
                    .iter()
                    .map(|p| p.to_string_lossy().into_owned())
                    .collect();
                if let Ok(json_paths) = serde_json::to_string(&path_strings) {
                    let script = format!(
                        "window.dispatchEvent(new CustomEvent('hello-3dneko:file-drop', {{ detail: {{ paths: {json_paths} }} }}));"
                    );
                    if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                        let _ = wv.eval(&script);
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_backend_info,
            commands::retry_backend_start,
            commands::pick_file,
            commands::pick_audio_file,
            commands::pick_directory,
            commands::open_path_in_os,
            commands::open_external_url,
            commands::copy_text,
        ]);

    let app = builder
        .build(tauri::generate_context!())
        .expect("error while building Hello 3DNeko Studio desktop application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            app_handle.state::<BackendManager>().shutdown();
        }
    });
}
