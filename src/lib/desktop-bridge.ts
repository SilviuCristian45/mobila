// Pod ușor către backend-ul Rust (Tauri v2) atunci când RoomCraft rulează ca aplicație desktop.
// În browser-ul web, `isTauriDesktop()` este `false` și modulul nu are niciun cost sau dependență externă.

interface TauriInternals {
  invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

interface TauriWindow {
  __TAURI_INTERNALS__?: TauriInternals;
}

export interface DesktopFolderInfo {
  path: string;
  name: string;
}

export interface DesktopBackupFile {
  name: string;
  lastModified: number;
  sizeBytes: number;
}

export interface DesktopProjectFile {
  path: string;
  fileName: string;
  content: string;
}

export interface DesktopSavedEvent {
  fileName: string;
  path: string;
}

const savedListeners = new Set<(info: DesktopSavedEvent) => void>();

export function notifyDesktopSaved(fileName: string, path: string): void {
  const info: DesktopSavedEvent = { fileName, path };
  savedListeners.forEach((fn) => fn(info));
}

export function subscribeDesktopSaved(listener: (info: DesktopSavedEvent) => void): () => void {
  savedListeners.add(listener);
  return () => savedListeners.delete(listener);
}

function getTauriInternals(): TauriInternals | null {
  if (typeof window === 'undefined') return null;
  const internals = (window as unknown as TauriWindow).__TAURI_INTERNALS__;
  return internals && typeof internals.invoke === 'function' ? internals : null;
}

/** Returnează `true` când aplicația rulează în containerul desktop Tauri v2 (Windows, macOS, Linux). */
export function isTauriDesktop(): boolean {
  return getTauriInternals() !== null;
}

function invokeDesktop<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const internals = getTauriInternals();
  if (!internals) {
    return Promise.reject(new Error('Mediul desktop Tauri nu este disponibil.'));
  }
  return internals.invoke<T>(cmd, args);
}

export function tauriSaveTextFile(suggestedName: string, content: string): Promise<string | null> {
  return invokeDesktop<string | null>('save_text_file', { suggestedName, content });
}

export function tauriSaveBinaryFile(
  suggestedName: string,
  bytes: Uint8Array,
): Promise<string | null> {
  return invokeDesktop<string | null>('save_binary_file', {
    suggestedName,
    bytes: Array.from(bytes),
  });
}

export function tauriRevealInFolder(path: string): Promise<void> {
  return invokeDesktop<void>('reveal_in_folder', { path });
}

export function tauriOpenExternalUrl(url: string): Promise<void> {
  return invokeDesktop<void>('open_external_url', { url });
}

export function tauriTakePendingOpenFiles(): Promise<string[]> {
  return invokeDesktop<string[]>('take_pending_open_files');
}

export function tauriReadProjectFile(path: string): Promise<DesktopProjectFile> {
  return invokeDesktop<DesktopProjectFile>('read_project_file', { path });
}

export function tauriPickBackupFolder(): Promise<DesktopFolderInfo | null> {
  return invokeDesktop<DesktopFolderInfo | null>('pick_backup_folder');
}

export function tauriWriteFolderBackup(
  folderPath: string,
  fileName: string,
  content: string,
): Promise<void> {
  return invokeDesktop<void>('write_folder_backup', { folderPath, fileName, content });
}

export function tauriListFolderBackups(folderPath: string): Promise<DesktopBackupFile[]> {
  return invokeDesktop<DesktopBackupFile[]>('list_folder_backups', { folderPath });
}

export function tauriReadFolderBackup(folderPath: string, fileName: string): Promise<string> {
  return invokeDesktop<string>('read_folder_backup', { folderPath, fileName });
}
