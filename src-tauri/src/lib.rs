
use std::sync::Mutex;
use btleplug::api::{Central, Manager as _, Peripheral, ScanFilter};
use btleplug::platform::{Adapter, Manager};
use serde::Serialize;
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Manager as TauriManager, State, WindowEvent,
};
use uuid::Uuid;

const QUICKSHARE_BLE_SERVICE_UUID: Uuid = Uuid::from_u128(0x9b1deb4d_3b7d_4bad_9bdd_2b0d7b3dcb6d);

struct BleRuntimeState {
    scanning: Mutex<bool>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeRuntimeInfo {
    runtime: &'static str,
    platform: &'static str,
    app_id: &'static str,
    version: &'static str,
    installed: bool,
    supports_ble_scanning: bool,
    supports_ble_advertising: bool,
    supports_background_tray: bool,
}

fn current_platform_label() -> &'static str {
    if cfg!(target_os = "windows") {
        "Windows"
    } else if cfg!(target_os = "macos") {
        "Mac"
    } else {
        "Linux"
    }
}

async fn get_primary_ble_adapter() -> Result<Adapter, String> {
    let manager = Manager::new()
        .await
        .map_err(|e| format!("Bluetooth manager unavailable: {e}"))?;
    let adapters = manager
        .adapters()
        .await
        .map_err(|e| format!("Failed to query Bluetooth adapters: {e}"))?;
    adapters
        .into_iter()
        .next()
        .ok_or_else(|| "No Bluetooth Low Energy adapter detected on this system".to_string())
}

#[tauri::command]
fn get_native_runtime_info() -> NativeRuntimeInfo {
    NativeRuntimeInfo {
        runtime: "tauri",
        platform: current_platform_label(),
        app_id: "app.quickshare.desktop",
        version: env!("CARGO_PKG_VERSION"),
        installed: true,
        supports_ble_scanning: true,
        supports_ble_advertising: false,
        supports_background_tray: true,
    }
}

#[tauri::command]
async fn check_bluetooth_state() -> String {
    match get_primary_ble_adapter().await {
        Ok(_) => "available".to_string(),
        Err(msg) => {
            let lower = msg.to_lowercase();
            if lower.contains("permission") || lower.contains("denied") || lower.contains("unauthorized") {
                "permission-denied".to_string()
            } else {
                "disabled".to_string()
            }
        }
    }
}

#[tauri::command]
async fn start_ble_scan(state: State<'_, BleRuntimeState>) -> Result<Vec<String>, String> {
    {
        let mut active = state.scanning.lock().map_err(|_| "BLE state lock error")?;
        *active = true;
    }

    let adapter = get_primary_ble_adapter().await?;
    adapter
        .start_scan(ScanFilter {
            services: vec![QUICKSHARE_BLE_SERVICE_UUID],
        })
        .await
        .map_err(|e| format!("BLE scan failed: {e}"))?;

    tokio::time::sleep(std::time::Duration::from_millis(1200)).await;

    let peripherals = adapter
        .peripherals()
        .await
        .map_err(|e| format!("Failed reading BLE peripherals: {e}"))?;
    let mut found = Vec::new();
    for peripheral in peripherals {
        if let Ok(Some(props)) = peripheral.properties().await {
            if props.services.contains(&QUICKSHARE_BLE_SERVICE_UUID) {
                found.push(props.local_name.unwrap_or_else(|| "QuickShare Device".to_string()));
            }
        }
    }
    Ok(found)
}

#[tauri::command]
async fn stop_ble_scan(state: State<'_, BleRuntimeState>) -> Result<(), String> {
    {
        let mut active = state.scanning.lock().map_err(|_| "BLE state lock error")?;
        *active = false;
    }
    if let Ok(adapter) = get_primary_ble_adapter().await {
        let _ = adapter.stop_scan().await;
    }
    Ok(())
}

#[tauri::command]
fn save_received_file(app: tauri::AppHandle, filename: String, bytes: Vec<u8>) -> Result<String, String> {
    let downloads_dir = app
        .path()
        .download_dir()
        .map_err(|e| format!("Unable to locate Downloads directory: {e}"))?;
    std::fs::create_dir_all(&downloads_dir)
        .map_err(|e| format!("Unable to prepare Downloads directory: {e}"))?;

    let safe_name: String = filename
        .chars()
        .map(|c| match c {
            '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' | '\0' => '_',
            _ => c,
        })
        .collect();
    let base_name = if safe_name.trim().is_empty() {
        "quickshare_file".to_string()
    } else {
        safe_name
    };

    let mut target = downloads_dir.join(&base_name);
    if target.exists() {
        let path_obj = std::path::Path::new(&base_name);
        let stem = path_obj.file_stem().and_then(|s| s.to_str()).unwrap_or("file");
        let ext = path_obj.extension().and_then(|s| s.to_str()).unwrap_or("");
        let mut idx = 1usize;
        loop {
            let candidate = if ext.is_empty() {
                format!("{stem} ({idx})")
            } else {
                format!("{stem} ({idx}).{ext}")
            };
            let candidate_path = downloads_dir.join(candidate);
            if !candidate_path.exists() {
                target = candidate_path;
                break;
            }
            idx += 1;
        }
    }

    std::fs::write(&target, bytes).map_err(|e| format!("Failed saving file: {e}"))?;
    Ok(target.to_string_lossy().to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(BleRuntimeState {
            scanning: Mutex::new(false),
        })
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            let show_item = MenuItem::with_id(app, "show", "Open QuickShare", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit QuickShare", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("QuickShare — Ready for nearby transfers")
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // Keep QuickShare reachable in the background tray when the window is closed on desktop
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_native_runtime_info,
            check_bluetooth_state,
            start_ble_scan,
            stop_ble_scan,
            save_received_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running QuickShare desktop application");
}
