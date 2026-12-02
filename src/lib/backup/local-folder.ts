// Backup în folder local ales de utilizator (File System Access API — Chrome / Edge desktop).
// Permite salvarea direct în folderul local Google Drive Desktop, OneDrive, Dropbox sau pe un stick USB,
// 100% offline, fără cont Google Cloud și fără expirare de token.

const HANDLE_DB_NAME = 'roomcraft-local-backup-v1';
const HANDLE_STORE = 'handles';
const HANDLE_KEY = 'backup-dir';

export interface LocalFolderBackupFile {
  name: string;
  lastModified: number;
  sizeBytes: number;
}

interface FsWritable {
  write: (data: string) => Promise<void>;
  close: () => Promise<void>;
}

interface FsFileHandle {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<FsWritable>;
}

export interface FsDirectoryHandle {
  kind: 'directory';
  name: string;
  queryPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<FsFileHandle>;
  values: () => AsyncIterable<FsFileHandle | FsDirectoryHandle>;
}

interface PickerWindow {
  showDirectoryPicker?: (opts?: {
    id?: string;
    mode?: 'read' | 'readwrite';
  }) => Promise<FsDirectoryHandle>;
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

export function subscribeLocalFolder(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Verifică dacă browserul suportă alegerea unui folder local (Chrome / Edge / Brave desktop). */
export function isLocalFolderSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as PickerWindow).showDirectoryPicker === 'function'
  );
}

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB nu este disponibil.'));
      return;
    }
    const req = indexedDB.open(HANDLE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(HANDLE_STORE)) {
        req.result.createObjectStore(HANDLE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Nu s-a putut deschide stocarea folderului.'));
  });
}

async function saveFolderHandle(handle: FsDirectoryHandle | null): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, 'readwrite');
      const store = tx.objectStore(HANDLE_STORE);
      if (handle) store.put(handle, HANDLE_KEY);
      else store.delete(HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignoră dacă IndexedDB e blocat
  }
}

export async function getSavedFolderHandle(): Promise<FsDirectoryHandle | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openHandleDb();
    const handle = await new Promise<FsDirectoryHandle | null>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, 'readonly');
      const req = tx.objectStore(HANDLE_STORE).get(HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as FsDirectoryHandle | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

/** Deschide dialogul nativ al sistemului pentru alegerea folderului de backup (ex. Google Drive / OneDrive local). */
export async function pickBackupFolder(): Promise<{ name: string; handle: FsDirectoryHandle }> {
  if (!isLocalFolderSupported()) {
    throw new Error(
      'Browserul tău nu suportă acces direct la foldere locale (folosește Chrome/Edge pe desktop sau varianta Google Drive Cloud).',
    );
  }
  const picker = (window as unknown as PickerWindow).showDirectoryPicker!;
  const handle = await picker({ id: 'roomcraft-backup', mode: 'readwrite' });
  await saveFolderHandle(handle);
  notify();
  return { name: handle.name, handle };
}

export async function disconnectBackupFolder(): Promise<void> {
  await saveFolderHandle(null);
  notify();
}

export async function ensureFolderPermission(
  handle: FsDirectoryHandle,
  interactive: boolean,
): Promise<boolean> {
  if (handle.queryPermission) {
    const current = await handle.queryPermission({ mode: 'readwrite' });
    if (current === 'granted') return true;
  }
  if (!interactive) return false;
  if (handle.requestPermission) {
    const requested = await handle.requestPermission({ mode: 'readwrite' });
    return requested === 'granted';
  }
  return true;
}

/** Scrie un fișier `.roomcraft.json` în folderul local ales de utilizator. */
export async function writeBackupToLocalFolder(
  fileName: string,
  content: string,
  opts?: { handle?: FsDirectoryHandle; interactive?: boolean },
): Promise<{ folderName: string; fileName: string }> {
  const handle = opts?.handle ?? (await getSavedFolderHandle());
  if (!handle) {
    throw new Error('Nu ai ales încă un folder local de backup.');
  }
  const ok = await ensureFolderPermission(handle, opts?.interactive ?? true);
  if (!ok) {
    throw new Error(
      `Browserul cere permisiunea de scriere pentru folderul „${handle.name}”. Apasă din nou pentru a confirma.`,
    );
  }
  const fileHandle = await handle.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
  return { folderName: handle.name, fileName };
}

/** Listează fișierele `.json` / `.roomcraft.json` din folderul local de backup. */
export async function listLocalFolderBackups(opts?: {
  handle?: FsDirectoryHandle;
  interactive?: boolean;
}): Promise<LocalFolderBackupFile[]> {
  const handle = opts?.handle ?? (await getSavedFolderHandle());
  if (!handle) return [];
  const ok = await ensureFolderPermission(handle, opts?.interactive ?? true);
  if (!ok) {
    throw new Error(`Permisiune necesară pentru a citi folderul „${handle.name}”.`);
  }
  const files: LocalFolderBackupFile[] = [];
  for await (const entry of handle.values()) {
    if (entry.kind === 'file' && entry.name.endsWith('.json')) {
      const f = await entry.getFile();
      files.push({ name: entry.name, lastModified: f.lastModified, sizeBytes: f.size });
    }
  }
  return files.sort((a, b) => b.lastModified - a.lastModified);
}

/** Citește textul unui fișier din folderul local de backup. */
export async function readLocalFolderBackup(
  fileName: string,
  opts?: { handle?: FsDirectoryHandle; interactive?: boolean },
): Promise<string> {
  const handle = opts?.handle ?? (await getSavedFolderHandle());
  if (!handle) {
    throw new Error('Nu ai ales încă un folder local de backup.');
  }
  const ok = await ensureFolderPermission(handle, opts?.interactive ?? true);
  if (!ok) {
    throw new Error(`Permisiune necesară pentru a citi folderul „${handle.name}”.`);
  }
  const fileHandle = await handle.getFileHandle(fileName);
  const file = await fileHandle.getFile();
  return file.text();
}
