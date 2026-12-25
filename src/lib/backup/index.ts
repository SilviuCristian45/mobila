// Coordonare unitară pentru ambele destinații de backup: Google Drive Cloud + Folder Local (Google Drive Desktop / OneDrive / USB).
// Utilizatorul poate activa una dintre ele sau AMBELE simultan.
import {
  getGoogleDriveSession,
  uploadBackupToDrive,
  type DriveBackupFile,
  type GoogleDriveSessionState,
} from './google-drive';
import {
  getSavedFolderHandle,
  writeBackupToLocalFolder,
  type FsDirectoryHandle,
  type LocalFolderBackupFile,
} from './local-folder';

export * from './google-drive';
export * from './local-folder';

export interface BackupSyncPrefs {
  /** Face backup automat în Google Drive când sesiunea e conectată și utilizatorul salvează. */
  autoSyncDrive: boolean;
  /** Face backup automat în folderul local ales când permisiunea e activă și utilizatorul salvează. */
  autoSyncFolder: boolean;
  lastDriveBackupAt: string | null;
  lastFolderBackupAt: string | null;
}

const PREFS_KEY = 'rc:backup-sync-prefs';
const EVENT = 'rc:backup-sync-prefs-changed';

export const DEFAULT_BACKUP_SYNC_PREFS: BackupSyncPrefs = {
  autoSyncDrive: false,
  autoSyncFolder: false,
  lastDriveBackupAt: null,
  lastFolderBackupAt: null,
};

export function readBackupSyncPrefs(): BackupSyncPrefs {
  if (typeof window === 'undefined') return DEFAULT_BACKUP_SYNC_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_BACKUP_SYNC_PREFS;
    const parsed = JSON.parse(raw) as Partial<BackupSyncPrefs>;
    return {
      autoSyncDrive: parsed.autoSyncDrive === true,
      autoSyncFolder: parsed.autoSyncFolder === true,
      lastDriveBackupAt:
        typeof parsed.lastDriveBackupAt === 'string' ? parsed.lastDriveBackupAt : null,
      lastFolderBackupAt:
        typeof parsed.lastFolderBackupAt === 'string' ? parsed.lastFolderBackupAt : null,
    };
  } catch {
    return DEFAULT_BACKUP_SYNC_PREFS;
  }
}

export function writeBackupSyncPrefs(patch: Partial<BackupSyncPrefs>): BackupSyncPrefs {
  const next = { ...readBackupSyncPrefs(), ...patch };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignoră
    }
    window.dispatchEvent(new Event(EVENT));
  }
  return next;
}

export function subscribeBackupSyncPrefs(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

export interface TargetBackupOutcome {
  ok: boolean;
  message: string;
}

export interface MultiTargetBackupResult {
  drive?: TargetBackupOutcome;
  folder?: TargetBackupOutcome;
}

/** Rulează backup-ul unui fișier `.roomcraft.json` spre Google Drive, Folder Local sau AMBELE. */
export async function backupFileToDestinations(
  fileName: string,
  content: string,
  opts: {
    drive: boolean;
    folder: boolean;
    interactive?: boolean;
    fetchImpl?: typeof fetch;
    folderHandle?: FsDirectoryHandle;
  },
): Promise<MultiTargetBackupResult> {
  const out: MultiTargetBackupResult = {};
  const tasks: Promise<void>[] = [];

  if (opts.drive) {
    tasks.push(
      (async () => {
        try {
          const st = getGoogleDriveSession();
          if (!st.connected) {
            out.drive = { ok: false, message: 'Google Drive nu este conectat.' };
            return;
          }
          const r = await uploadBackupToDrive(fileName, content, { fetchImpl: opts.fetchImpl });
          writeBackupSyncPrefs({ lastDriveBackupAt: new Date().toISOString() });
          out.drive = {
            ok: true,
            message: r.updated
              ? `Actualizat în Google Drive (${r.name})`
              : `Salvat în Google Drive (${r.name})`,
          };
        } catch (e) {
          out.drive = {
            ok: false,
            message: e instanceof Error ? e.message : 'Eroare la salvarea în Google Drive.',
          };
        }
      })(),
    );
  }

  if (opts.folder) {
    tasks.push(
      (async () => {
        try {
          const handle = opts.folderHandle ?? (await getSavedFolderHandle());
          if (!handle) {
            out.folder = { ok: false, message: 'Niciun folder local selectat.' };
            return;
          }
          const r = await writeBackupToLocalFolder(fileName, content, {
            handle,
            interactive: opts.interactive ?? true,
          });
          writeBackupSyncPrefs({ lastFolderBackupAt: new Date().toISOString() });
          out.folder = {
            ok: true,
            message: `Salvat în folderul „${r.folderName}” (${r.fileName})`,
          };
        } catch (e) {
          out.folder = {
            ok: false,
            message: e instanceof Error ? e.message : 'Eroare la scrierea în folderul local.',
          };
        }
      })(),
    );
  }

  await Promise.all(tasks);
  return out;
}

export type { DriveBackupFile, GoogleDriveSessionState, LocalFolderBackupFile };
