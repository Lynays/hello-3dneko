use base64::Engine;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::{DialogExt, FilePath};
use tauri_plugin_opener::OpenerExt;

use crate::backend::{BackendInfo, BackendManager};

const MAX_AUDIO_BYTES: usize = 2 * 1024 * 1024;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PickFilterOption {
    pub name: String,
    pub extensions: Vec<String>,
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PickFileOptions {
    pub title: Option<String>,
    pub multiple: Option<bool>,
    pub filters: Option<Vec<PickFilterOption>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PickedAudioResult {
    pub name: String,
    pub data_url: String,
}

fn file_path_to_string(fp: FilePath) -> Option<String> {
    let raw = match fp {
        FilePath::Path(p) => Some(p),
        FilePath::Url(u) => u.to_file_path().ok(),
    }?;
    #[cfg(windows)]
    let cleaned = strip_windows_verbatim_prefix(&raw);
    #[cfg(not(windows))]
    let cleaned = raw;
    Some(cleaned.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn get_backend_info(backend: State<'_, BackendManager>) -> Result<BackendInfo, String> {
    let mgr = backend.inner().clone();
    tauri::async_runtime::spawn_blocking(move || mgr.wait_until_ready())
        .await
        .map_err(|e| format!("Backend wait task failed: {e}"))?
}

#[tauri::command]
pub async fn retry_backend_start(backend: State<'_, BackendManager>) -> Result<BackendInfo, String> {
    let mgr = backend.inner().clone();
    tauri::async_runtime::spawn_blocking(move || mgr.retry_start())
        .await
        .map_err(|e| format!("Backend retry task failed: {e}"))?
}

async fn recv_dialog_blocking<T: Send + 'static>(
    rx: mpsc::Receiver<T>,
    label: &'static str,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || rx.recv())
        .await
        .map_err(|e| format!("{label} dialog task failed: {e}"))?
        .map_err(|e| format!("{label} dialog interrupted: {e}"))
}

fn read_audio_data_url(path: &Path) -> Result<PickedAudioResult, String> {
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    let mime = match ext.as_str() {
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "ogg" => "audio/ogg",
        _ => return Err("Unsupported audio format (expected .mp3, .wav, or .ogg)".to_string()),
    };

    let meta = fs::metadata(path).map_err(|e| format!("Failed to inspect audio file: {e}"))?;
    if meta.len() > MAX_AUDIO_BYTES as u64 {
        return Err("Audio file exceeds 2 MB limit".to_string());
    }

    let bytes = fs::read(path).map_err(|e| format!("Failed to read audio file: {e}"))?;
    if bytes.len() > MAX_AUDIO_BYTES {
        return Err("Audio file exceeds 2 MB limit".to_string());
    }
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    let name = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("audio")
        .to_string();

    Ok(PickedAudioResult {
        name,
        data_url: format!("data:{mime};base64,{encoded}"),
    })
}

#[tauri::command]
pub async fn pick_file(
    app: AppHandle,
    options: Option<PickFileOptions>,
) -> Result<Option<Vec<String>>, String> {
    let opts = options.unwrap_or_default();
    let mut builder = app.dialog().file();
    if let Some(title) = opts.title {
        if !title.trim().is_empty() {
            builder = builder.set_title(title);
        }
    }
    if let Some(filters) = opts.filters {
        for f in filters {
            let exts: Vec<&str> = f.extensions.iter().map(String::as_str).collect();
            if !exts.is_empty() {
                builder = builder.add_filter(&f.name, &exts);
            }
        }
    }

    if opts.multiple.unwrap_or(false) {
        let (tx, rx) = mpsc::channel();
        builder.pick_files(move |paths| {
            let out = paths.map(|list| list.into_iter().filter_map(file_path_to_string).collect());
            let _ = tx.send(out);
        });
        recv_dialog_blocking(rx, "File").await
    } else {
        let (tx, rx) = mpsc::channel();
        builder.pick_file(move |path| {
            let out = path.and_then(file_path_to_string).map(|s| vec![s]);
            let _ = tx.send(out);
        });
        recv_dialog_blocking(rx, "File").await
    }
}

#[tauri::command]
pub async fn pick_audio_file(app: AppHandle) -> Result<Option<PickedAudioResult>, String> {
    let (tx, rx) = mpsc::channel();
    app.dialog()
        .file()
        .set_title("Import Splash Audio (.mp3 / .wav / .ogg)")
        .add_filter("Audio", &["mp3", "wav", "ogg"])
        .pick_file(move |path| {
            let _ = tx.send(path.and_then(file_path_to_string));
        });

    let Some(picked) = recv_dialog_blocking(rx, "Audio").await? else {
        return Ok(None);
    };

    read_audio_data_url(&PathBuf::from(&picked)).map(Some)
}

#[tauri::command]
pub async fn pick_directory(
    app: AppHandle,
    title: Option<String>,
) -> Result<Option<String>, String> {
    let mut builder = app.dialog().file();
    if let Some(t) = title {
        if !t.trim().is_empty() {
            builder = builder.set_title(t);
        }
    }
    let (tx, rx) = mpsc::channel();
    builder.pick_folder(move |folder| {
        let _ = tx.send(folder.and_then(file_path_to_string));
    });
    recv_dialog_blocking(rx, "Folder").await
}

pub fn strip_windows_verbatim_prefix(path: &Path) -> PathBuf {
    let s = path.to_string_lossy();
    if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{rest}"));
    }
    if let Some(rest) = s.strip_prefix(r"\\?\") {
        return PathBuf::from(rest);
    }
    path.to_path_buf()
}

pub fn normalize_os_path(path: &Path) -> Result<PathBuf, String> {
    let canonical = fs::canonicalize(path)
        .map_err(|e| format!("Path unavailable ({}): {e}", path.display()))?;
    #[cfg(windows)]
    {
        Ok(strip_windows_verbatim_prefix(&canonical))
    }
    #[cfg(not(windows))]
    {
        Ok(canonical)
    }
}

pub fn open_or_reveal_path(app: &AppHandle, path: &Path) -> Result<(), String> {
    let normalized = normalize_os_path(path)?;
    if normalized.is_dir() {
        let dir_str = normalized.to_string_lossy().into_owned();
        app.opener()
            .open_path(dir_str, None::<&str>)
            .map_err(|e| format!("Failed to open directory in OS: {e}"))
    } else {
        app.opener()
            .reveal_item_in_dir(&normalized)
            .map_err(|e| format!("Failed to reveal path in OS: {e}"))
    }
}

#[tauri::command]
pub fn open_path_in_os(app: AppHandle, path: String) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Empty path".to_string());
    }
    open_or_reveal_path(&app, Path::new(trimmed))
}

#[tauri::command]
pub fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://") && !trimmed.starts_with("http://") {
        return Err("Only http:// and https:// URLs may be opened externally".to_string());
    }
    app.opener()
        .open_url(trimmed, None::<&str>)
        .map_err(|e| format!("Failed to open external URL: {e}"))
}

#[tauri::command]
pub fn copy_text(app: AppHandle, text: String) -> Result<(), String> {
    app.clipboard()
        .write_text(text)
        .map_err(|e| format!("Failed to copy text to clipboard: {e}"))
}

pub fn focus_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn read_audio_data_url_rejects_oversized_file_before_full_read_and_accepts_valid_wav() {
        let tmp = std::env::temp_dir().join(format!("h3d_audio_cmd_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();

        let big_wav = tmp.join("too_large.wav");
        let f = fs::File::create(&big_wav).unwrap();
        f.set_len((MAX_AUDIO_BYTES as u64) + 1).unwrap();
        drop(f);

        let err = read_audio_data_url(&big_wav).unwrap_err();
        assert!(err.contains("exceeds 2 MB"), "unexpected error: {err}");

        let ok_wav = tmp.join("ok.wav");
        fs::write(&ok_wav, b"RIFF").unwrap();
        let res = read_audio_data_url(&ok_wav).expect("valid small wav");
        assert_eq!(res.name, "ok.wav");
        assert!(res.data_url.starts_with("data:audio/wav;base64,"));

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn strip_windows_verbatim_prefix_handles_drive_unc_and_ordinary_paths() {
        let drive_verbatim = [r"\\?\", "X", r":\workspace\model.glb"].concat();
        let drive_expected = ["X", r":\workspace\model.glb"].concat();
        assert_eq!(
            strip_windows_verbatim_prefix(Path::new(&drive_verbatim)),
            PathBuf::from(&drive_expected)
        );

        let unc_verbatim = r"\\?\UNC\fileserver\share\studio";
        assert_eq!(
            strip_windows_verbatim_prefix(Path::new(unc_verbatim)),
            PathBuf::from(r"\\fileserver\share\studio")
        );

        let ordinary = ["X", r":\workspace\studio"].concat();
        assert_eq!(
            strip_windows_verbatim_prefix(Path::new(&ordinary)),
            PathBuf::from(&ordinary)
        );
    }
}
