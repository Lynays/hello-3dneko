use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

pub const DEFAULT_PREFERRED_PORT: u16 = 8765;

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSettings {
    pub custom_workspace_dir: Option<String>,
    pub custom_blender_exe: Option<String>,
    pub preferred_port: Option<u16>,
}

impl DesktopSettings {
    pub fn effective_port(&self) -> u16 {
        match self.preferred_port {
            Some(p) if p > 0 => p,
            _ => DEFAULT_PREFERRED_PORT,
        }
    }

    pub fn effective_blender_exe(&self) -> Option<String> {
        self.custom_blender_exe
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned)
    }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn load_settings_returns_defaults_when_missing_or_invalid() {
        let tmp = std::env::temp_dir().join(format!("h3d_settings_default_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();

        let missing = load_settings(&tmp);
        assert_eq!(missing, DesktopSettings::default());
        assert_eq!(missing.effective_port(), DEFAULT_PREFERRED_PORT);
        assert_eq!(missing.effective_blender_exe(), None);

        fs::write(settings_path(&tmp), "{invalid json").unwrap();
        let invalid = load_settings(&tmp);
        assert_eq!(invalid, DesktopSettings::default());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn save_and_load_settings_roundtrips_port_workspace_and_blender() {
        let tmp = std::env::temp_dir().join(format!("h3d_settings_rt_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);

        let custom = DesktopSettings {
            custom_workspace_dir: Some("custom_ws".to_string()),
            custom_blender_exe: Some("  custom_blender  ".to_string()),
            preferred_port: Some(9123),
        };
        save_settings(&tmp, &custom).expect("save settings");

        let loaded = load_settings(&tmp);
        assert_eq!(loaded, custom);
        assert_eq!(loaded.effective_port(), 9123);
        assert_eq!(loaded.effective_blender_exe().as_deref(), Some("custom_blender"));

        let zero_port = DesktopSettings {
            custom_workspace_dir: None,
            custom_blender_exe: Some("   ".to_string()),
            preferred_port: Some(0),
        };
        assert_eq!(zero_port.effective_port(), DEFAULT_PREFERRED_PORT);
        assert_eq!(zero_port.effective_blender_exe(), None);

        let _ = fs::remove_dir_all(&tmp);
    }
}
