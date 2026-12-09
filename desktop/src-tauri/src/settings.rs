use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSettings {
    pub custom_workspace_dir: Option<String>,
    pub custom_blender_exe: Option<String>,
}

const SETTINGS_FILENAME: &str = "desktop_settings.json";

pub fn settings_path(app_local_data_dir: &Path) -> PathBuf {
    app_local_data_dir.join(SETTINGS_FILENAME)
}

pub fn load_settings(app_local_data_dir: &Path) -> DesktopSettings {
    let path = settings_path(app_local_data_dir);
    let Ok(raw) = fs::read_to_string(path) else {
        return DesktopSettings::default();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

pub fn save_settings(app_local_data_dir: &Path, settings: &DesktopSettings) -> Result<(), String> {
    fs::create_dir_all(app_local_data_dir)
        .map_err(|e| format!("Failed to create app data dir: {e}"))?;
    let path = settings_path(app_local_data_dir);
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Failed to serialize desktop settings: {e}"))?;
    fs::write(path, json).map_err(|e| format!("Failed to write desktop settings: {e}"))
}
