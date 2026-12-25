use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::time::UNIX_EPOCH;
use tauri::{Emitter, Manager, PhysicalPosition, PhysicalSize, WindowEvent};
use tauri_plugin_dialog::DialogExt;

const MAX_PROJECT_FILE_BYTES: u64 = 25 * 1024 * 1024;
const OPEN_FILE_EVENT: &str = "roomcraft://open-file";

#[derive(Default)]
struct PendingOpenFiles(Mutex<Vec<String>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopFolderInfo {
    path: String,
    name: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopBackupFile {
    name: String,
    last_modified: u64,
    size_bytes: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopProjectFile {
    path: String,
    file_name: String,
    content: String,
}

#[derive(Serialize, Deserialize)]
struct SavedWindowState {
    width: u32,
    height: u32,
    x: i32,
    y: i32,
    maximized: bool,
}

fn window_state_path(app: &tauri::AppHandle) -> Option<PathBuf> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|dir| dir.join("window-state.json"))
}

fn save_window_state(window: &tauri::Window) {
    let Some(path) = window_state_path(window.app_handle()) else {
        return;
    };
    let maximized = window.is_maximized().unwrap_or(false);
    let Ok(size) = window.inner_size() else {
        return;
    };
    let Ok(pos) = window.outer_position() else {
        return;
    };
    if size.width < 400 || size.height < 300 {
        return;
    }
    let state = SavedWindowState {
        width: size.width,
        height: size.height,
        x: pos.x,
        y: pos.y,
        maximized,
    };
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string(&state) {
        let _ = fs::write(path, json);
    }
}

fn restore_window_state(app: &tauri::AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let Some(path) = window_state_path(app) else {
        return;
    };
    let Ok(raw) = fs::read_to_string(path) else {
        return;
    };
    let Ok(state) = serde_json::from_str::<SavedWindowState>(&raw) else {
        return;
    };
    if state.width >= 800 && state.height >= 600 {
        let _ = window.set_size(PhysicalSize::new(state.width, state.height));
    }
    if state.x > -4000 && state.y > -4000 && state.x < 16000 && state.y < 16000 {
        let _ = window.set_position(PhysicalPosition::new(state.x, state.y));
    }
    if state.maximized {
        let _ = window.maximize();
    }
}

fn extract_project_paths<I, S>(args: I) -> Vec<String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    args.into_iter()
        .skip(1)
        .filter_map(|raw| {
            let s = raw.as_ref().trim();
            if s.is_empty() || s.starts_with('-') {
                return None;
            }
            let p = Path::new(s);
            if p.is_file() && s.to_lowercase().ends_with(".json") {
                Some(p.to_string_lossy().into_owned())
            } else {
                None
            }
        })
        .collect()
}

/// Ensures `file_name` is a single safe filename without path traversal.
fn sanitize_json_file_name(file_name: &str) -> Result<String, String> {
    let trimmed = file_name.trim();
    if trimmed.is_empty() {
        return Err("Numele fișierului nu poate fi gol.".to_string());
    }
    let path = Path::new(trimmed);
    let mut components = path.components();
    let single = match (components.next(), components.next()) {
        (Some(Component::Normal(name)), None) => name.to_string_lossy().into_owned(),
        _ => return Err("Numele fișierului este invalid.".to_string()),
    };
    if !single.to_lowercase().ends_with(".json") {
        return Err("Sunt permise doar fișiere .json / .roomcraft.json.".to_string());
    }
    Ok(single)
}

fn filter_for_file(file_name: &str) -> (&'static str, &'static [&'static str]) {
    let lower = file_name.to_lowercase();
    if lower.ends_with(".roomcraft.json") || lower.ends_with(".json") {
        ("Proiect RoomCraft (JSON)", &["json"])
    } else if lower.ends_with(".xlsx") {
        ("Excel (XLSX)", &["xlsx"])
    } else if lower.ends_with(".csv") {
        ("CSV", &["csv"])
    } else if lower.ends_with(".svg") {
        ("Imagine vectorială (SVG)", &["svg"])
    } else if lower.ends_with(".dxf") {
        ("Desen CAD (DXF)", &["dxf"])
    } else if lower.ends_with(".png") {
        ("Imagine (PNG)", &["png"])
    } else if lower.ends_with(".glb") {
        ("Model 3D (GLB)", &["glb"])
    } else if lower.ends_with(".obj") {
        ("Model 3D (OBJ)", &["obj"])
    } else if lower.ends_with(".stl") {
        ("Model 3D (STL)", &["stl"])
    } else {
        ("Toate fișierele", &["*"])
    }
}

fn pick_save_path(app: &tauri::AppHandle, suggested_name: &str) -> Result<Option<PathBuf>, String> {
    let (label, exts) = filter_for_file(suggested_name);
    let mut builder = app.dialog().file().set_file_name(suggested_name);
    if exts != ["*"] {
        builder = builder.add_filter(label, exts);
    }
    let chosen = builder.blocking_save_file();
    match chosen {
        Some(file_path) => file_path
            .into_path()
            .map(Some)
            .map_err(|e| format!("Cale de salvare invalidă: {e}")),
        None => Ok(None),
    }
}

#[tauri::command]
async fn save_text_file(
    app: tauri::AppHandle,
    suggested_name: String,
    content: String,
) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(path) = pick_save_path(&app, &suggested_name)? else {
            return Ok(None);
        };
        fs::write(&path, content.as_bytes())
            .map_err(|e| format!("Nu s-a putut scrie fișierul: {e}"))?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| format!("Eroare internă la salvare: {e}"))?
}

#[tauri::command]
async fn save_binary_file(
    app: tauri::AppHandle,
    suggested_name: String,
    bytes: Vec<u8>,
) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(path) = pick_save_path(&app, &suggested_name)? else {
            return Ok(None);
        };
        fs::write(&path, &bytes).map_err(|e| format!("Nu s-a putut scrie fișierul: {e}"))?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| format!("Eroare internă la salvare: {e}"))?
}

/// Deschide folderul care conține fișierul salvat în Explorer (Windows), Finder (macOS) sau managerul de fișiere (Linux).
#[tauri::command]
fn reveal_in_folder(path: String) -> Result<(), String> {
    let target = Path::new(&path);
    if !target.exists() {
        return Err("Fișierul sau folderul nu mai există pe disc.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("explorer.exe");
        if target.is_file() {
            cmd.arg(format!("/select,{}", target.display()));
        } else {
            cmd.arg(target);
        }
        cmd.spawn()
            .map_err(|e| format!("Nu s-a putut deschide Windows Explorer: {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "macos")]
    {
        let mut cmd = Command::new("open");
        if target.is_file() {
            cmd.arg("-R");
        }
        cmd.arg(target);
        cmd.spawn()
            .map_err(|e| format!("Nu s-a putut deschide Finder: {e}"))?;
        return Ok(());
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let open_target = if target.is_file() {
            target.parent().unwrap_or(target)
        } else {
            target
        };
        Command::new("xdg-open")
            .arg(open_target)
            .spawn()
            .map_err(|e| format!("Nu s-a putut deschide managerul de fișiere: {e}"))?;
        return Ok(());
    }
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://github.com/SilviuCristian45/mobila/") {
        return Err("URL-ul extern nu este permis.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map_err(|e| format!("Nu s-a putut deschide browserul: {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Nu s-a putut deschide browserul: {e}"))?;
        return Ok(());
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Nu s-a putut deschide browserul: {e}"))?;
        return Ok(());
    }
}

#[tauri::command]
fn take_pending_open_files(state: tauri::State<'_, PendingOpenFiles>) -> Vec<String> {
    let mut guard = state.0.lock().unwrap_or_else(|e| e.into_inner());
    std::mem::take(&mut *guard)
}

#[tauri::command]
fn read_project_file(path: String) -> Result<DesktopProjectFile, String> {
    let p = Path::new(&path);
    if !p.is_file() || !path.to_lowercase().ends_with(".json") {
        return Err("Fișierul ales nu este un fișier .roomcraft.json valid.".to_string());
    }
    let meta = fs::metadata(p).map_err(|e| format!("Nu s-a putut citi fișierul: {e}"))?;
    if meta.len() > MAX_PROJECT_FILE_BYTES {
        return Err("Fișierul depășește limita maximă de 25 MB.".to_string());
    }
    let content =
        fs::read_to_string(p).map_err(|e| format!("Nu s-a putut citi conținutul: {e}"))?;
    let file_name = p
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.clone());
    Ok(DesktopProjectFile {
        path,
        file_name,
        content,
    })
}

#[tauri::command]
async fn pick_backup_folder(app: tauri::AppHandle) -> Result<Option<DesktopFolderInfo>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let chosen = app
            .dialog()
            .file()
            .set_title("Alege folderul local de backup RoomCraft")
            .blocking_pick_folder();
        match chosen {
            Some(folder_path) => {
                let path = folder_path
                    .into_path()
                    .map_err(|e| format!("Cale de folder invalidă: {e}"))?;
                let name = path
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_else(|| path.to_string_lossy().into_owned());
                Ok(Some(DesktopFolderInfo {
                    path: path.to_string_lossy().into_owned(),
                    name,
                }))
            }
            None => Ok(None),
        }
    })
    .await
    .map_err(|e| format!("Eroare la alegerea folderului: {e}"))?
}

#[tauri::command]
fn write_folder_backup(
    folder_path: String,
    file_name: String,
    content: String,
) -> Result<(), String> {
    let safe_name = sanitize_json_file_name(&file_name)?;
    let dir = Path::new(&folder_path);
    if !dir.is_dir() {
        return Err("Folderul local de backup nu mai există sau nu este accesibil.".to_string());
    }
    fs::write(dir.join(safe_name), content.as_bytes())
        .map_err(|e| format!("Nu s-a putut salva backup-ul în folder: {e}"))
}

#[tauri::command]
fn list_folder_backups(folder_path: String) -> Result<Vec<DesktopBackupFile>, String> {
    let dir = Path::new(&folder_path);
    if !dir.is_dir() {
        return Err("Folderul local de backup nu mai există sau nu este accesibil.".to_string());
    }
    let entries = fs::read_dir(dir)
        .map_err(|e| format!("Nu s-a putut citi folderul de backup: {e}"))?;
    let mut files = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().map(|n| n.to_string_lossy().into_owned()) else {
            continue;
        };
        if !name.to_lowercase().ends_with(".json") {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let last_modified = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        files.push(DesktopBackupFile {
            name,
            last_modified,
            size_bytes: meta.len(),
        });
    }
    files.sort_by(|a, b| b.last_modified.cmp(&a.last_modified));
    Ok(files)
}

#[tauri::command]
fn read_folder_backup(folder_path: String, file_name: String) -> Result<String, String> {
    let safe_name = sanitize_json_file_name(&file_name)?;
    let dir = Path::new(&folder_path);
    fs::read_to_string(dir.join(safe_name))
        .map_err(|e| format!("Nu s-a putut citi fișierul de backup: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_files = extract_project_paths(std::env::args());

    tauri::Builder::default()
        .manage(PendingOpenFiles(Mutex::new(initial_files)))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let paths = extract_project_paths(argv);
            if !paths.is_empty() {
                if let Some(state) = app.try_state::<PendingOpenFiles>() {
                    let mut guard = state.0.lock().unwrap_or_else(|e| e.into_inner());
                    guard.extend(paths.iter().cloned());
                }
                for path in paths {
                    let _ = app.emit(OPEN_FILE_EVENT, path);
                }
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .setup(|app| {
            restore_window_state(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { .. } = event {
                save_window_state(window);
            }
        })
        .invoke_handler(tauri::generate_handler![
            save_text_file,
            save_binary_file,
            reveal_in_folder,
            open_external_url,
            take_pending_open_files,
            read_project_file,
            pick_backup_folder,
            write_folder_backup,
            list_folder_backups,
            read_folder_backup,
        ])
        .run(tauri::generate_context!())
        .expect("Eroare la pornirea aplicației desktop RoomCraft");
}
