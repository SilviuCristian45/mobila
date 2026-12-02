'use client';

import { useEffect, useState } from 'react';
import { APP_VERSION } from '@/lib/app-info';
import {
  DRIVE_BACKUP_FOLDER_NAME,
  backupFileToDestinations,
  connectGoogleDrive,
  disconnectBackupFolder,
  disconnectGoogleDrive,
  downloadDriveBackup,
  getGoogleClientId,
  getGoogleDriveSession,
  getSavedFolderHandle,
  hasEnvGoogleClientId,
  isLocalFolderSupported,
  listDriveBackups,
  listLocalFolderBackups,
  pickBackupFolder,
  readBackupSyncPrefs,
  readLocalFolderBackup,
  setCustomGoogleClientId,
  subscribeBackupSyncPrefs,
  subscribeGoogleDrive,
  subscribeLocalFolder,
  writeBackupSyncPrefs,
  type BackupSyncPrefs,
  type DriveBackupFile,
  type GoogleDriveSessionState,
  type LocalFolderBackupFile,
} from '@/lib/backup';
import { recordExport } from '@/lib/backup-reminder';
import { backupFileName } from '@/lib/download';
import { formatDateTime } from '@/lib/format';
import type { ProjectManager } from '@/state/manager';
import type { ProjectMeta } from '@/state/types';
import { Button } from '@/ui/Button';
import { Alert } from '@/ui/feedback';
import { Modal } from '@/ui/Modal';

const formatKb = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export function BackupSyncModal({
  manager,
  projects,
  onImported,
  onClose,
}: {
  manager: ProjectManager;
  projects: readonly ProjectMeta[];
  onImported: () => void | Promise<void>;
  onClose: () => void;
}) {
  const [driveSession, setDriveSession] = useState<GoogleDriveSessionState>(() =>
    getGoogleDriveSession(),
  );
  const [folderName, setFolderName] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<BackupSyncPrefs>(() => readBackupSyncPrefs());
  const [clientIdDraft, setClientIdDraft] = useState<string>(() => getGoogleClientId());
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'error' | 'info';
    text: string;
  } | null>(null);

  const [driveFiles, setDriveFiles] = useState<DriveBackupFile[] | null>(null);
  const [folderFiles, setFolderFiles] = useState<LocalFolderBackupFile[] | null>(null);

  const folderSupported = isLocalFolderSupported();
  const envClientIdPresent = hasEnvGoogleClientId();

  useEffect(() => {
    let alive = true;
    const loadFolder = () => {
      void getSavedFolderHandle().then((h) => {
        if (alive) setFolderName(h?.name ?? null);
      });
    };
    loadFolder();
    const u1 = subscribeGoogleDrive(() => setDriveSession(getGoogleDriveSession()));
    const u2 = subscribeLocalFolder(loadFolder);
    const u3 = subscribeBackupSyncPrefs(() => setPrefs(readBackupSyncPrefs()));
    return () => {
      alive = false;
      u1();
      u2();
      u3();
    };
  }, []);

  const handleConnectDrive = async () => {
    setBusy('Se conectează la Google Drive…');
    setFeedback(null);
    try {
      const st = await connectGoogleDrive({ prompt: 'select_account' });
      setDriveSession(st);
      setFeedback({
        tone: 'success',
        text: `Conectat la Google Drive${st.email ? ` (${st.email})` : ''}. Backup-urile se salvează în folderul „${DRIVE_BACKUP_FOLDER_NAME}”.`,
      });
    } catch (e) {
      setFeedback({
        tone: 'error',
        text: e instanceof Error ? e.message : 'Conectarea la Google Drive a eșuat.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handlePickFolder = async () => {
    setBusy('Se selectează folderul local…');
    setFeedback(null);
    try {
      const { name } = await pickBackupFolder();
      setFolderName(name);
      setFeedback({
        tone: 'success',
        text: `Folderul „${name}” este conectat. Poți salva copii direct în el (inclusiv dacă este sincronizat cu Google Drive Desktop sau OneDrive).`,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Nu s-a putut selecta folderul.';
      if (!/abort/i.test(msg)) {
        setFeedback({ tone: 'error', text: msg });
      }
    } finally {
      setBusy(null);
    }
  };

  const handleBackupAll = async (targets: { drive: boolean; folder: boolean }) => {
    if (projects.length === 0) {
      setFeedback({ tone: 'info', text: 'Nu ai încă proiecte locale de salvat.' });
      return;
    }
    setBusy('Se creează copiile de siguranță…');
    setFeedback(null);
    try {
      const folderHandle = targets.folder ? await getSavedFolderHandle() : null;
      let driveOk = 0;
      let folderOk = 0;
      const errors: string[] = [];
      const meta = { exportedAt: new Date().toISOString(), appVersion: APP_VERSION };

      for (const p of projects) {
        const exp = await manager.exportFile(p.id, meta);
        if (!exp.ok) {
          errors.push(`${p.name}: nu s-a putut exporta`);
          continue;
        }
        const fileName = backupFileName(exp.value.name);
        const res = await backupFileToDestinations(fileName, exp.value.text, {
          drive: targets.drive,
          folder: targets.folder,
          interactive: true,
          ...(folderHandle ? { folderHandle } : {}),
        });
        if (res.drive) {
          if (res.drive.ok) driveOk++;
          else errors.push(`Drive (${p.name}): ${res.drive.message}`);
        }
        if (res.folder) {
          if (res.folder.ok) folderOk++;
          else errors.push(`Folder (${p.name}): ${res.folder.message}`);
        }
        if (res.drive?.ok || res.folder?.ok) recordExport(p.id);
      }

      const parts: string[] = [];
      if (targets.drive) parts.push(`Google Drive: ${driveOk}/${projects.length}`);
      if (targets.folder) parts.push(`Folder local: ${folderOk}/${projects.length}`);
      if (errors.length === 0) {
        setFeedback({
          tone: 'success',
          text: `Backup finalizat cu succes! ${parts.join(' · ')}.`,
        });
      } else {
        setFeedback({
          tone: 'warning',
          text: `${parts.join(' · ')}. Probleme: ${errors.slice(0, 2).join('; ')}`,
        });
      }
    } catch (e) {
      setFeedback({
        tone: 'error',
        text: e instanceof Error ? e.message : 'Eroare la backup.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleLoadDriveList = async () => {
    setBusy('Se citesc copiile din Google Drive…');
    setFeedback(null);
    try {
      const files = await listDriveBackups();
      setDriveFiles(files);
      if (files.length === 0) {
        setFeedback({
          tone: 'info',
          text: `Folderul „${DRIVE_BACKUP_FOLDER_NAME}” este gol momentan.`,
        });
      }
    } catch (e) {
      setFeedback({
        tone: 'error',
        text: e instanceof Error ? e.message : 'Nu s-au putut lista fișierele din Drive.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleLoadFolderList = async () => {
    setBusy('Se citesc copiile din folderul local…');
    setFeedback(null);
    try {
      const files = await listLocalFolderBackups({ interactive: true });
      setFolderFiles(files);
      if (files.length === 0) {
        setFeedback({
          tone: 'info',
          text: 'Nu am găsit fișiere .roomcraft.json în folderul selectat.',
        });
      }
    } catch (e) {
      setFeedback({
        tone: 'error',
        text: e instanceof Error ? e.message : 'Nu s-au putut lista fișierele din folder.',
      });
    } finally {
      setBusy(null);
    }
  };

  const importBackupText = async (fileName: string, text: string) => {
    const res = await manager.importFile(text);
    if (!res.ok) {
      setFeedback({
        tone: 'error',
        text: `Importul „${fileName}” a eșuat: ${res.error.errors[0] ?? res.error.stage}`,
      });
      return;
    }
    await onImported();
    setFeedback({
      tone: 'success',
      text: `Proiectul „${res.value.name}” a fost restaurat în lista ta locală${res.value.remapped ? ' (ca o copie nouă, originalul a rămas neatins)' : ''}.`,
    });
  };

  const handleImportFromDrive = async (file: DriveBackupFile) => {
    setBusy(`Se descarcă ${file.name}…`);
    setFeedback(null);
    try {
      const text = await downloadDriveBackup(file.id);
      await importBackupText(file.name, text);
    } catch (e) {
      setFeedback({
        tone: 'error',
        text: e instanceof Error ? e.message : 'Descărcarea din Drive a eșuat.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleImportFromFolder = async (file: LocalFolderBackupFile) => {
    setBusy(`Se citește ${file.name}…`);
    setFeedback(null);
    try {
      const text = await readLocalFolderBackup(file.name, { interactive: true });
      await importBackupText(file.name, text);
    } catch (e) {
      setFeedback({
        tone: 'error',
        text: e instanceof Error ? e.message : 'Citirea fișierului a eșuat.',
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      title="Backup Cloud & Folder Local"
      description="Alege unde să păstrezi copiile de siguranță .roomcraft.json: în Google Drive, într-un folder local de pe PC, sau în ambele simultan."
      onClose={onClose}
      maxWidthClass="max-w-4xl"
      testId="backup-sync-modal"
    >
      <div className="space-y-4 text-xs">
        {feedback ? (
          <Alert tone={feedback.tone} title={feedback.text} testId="backup-sync-feedback" />
        ) : null}

        {driveSession.connected && folderName ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/70 p-3">
            <p className="font-medium text-teal-950">
              Ambele destinații sunt conectate (Google Drive + „{folderName}”).
            </p>
            <Button
              size="xs"
              variant="primary"
              disabled={busy !== null}
              onClick={() => void handleBackupAll({ drive: true, folder: true })}
              data-testid="backup-all-both"
            >
              Backup toate ({projects.length}) în AMBELE
            </Button>
          </div>
        ) : null}

        <div className="grid gap-3 md:grid-cols-2">
          {/* Varianta 1: Google Drive Cloud */}
          <div
            className="flex flex-col justify-between space-y-3 rounded-2xl border border-stone-200 bg-surface-subtle p-4"
            data-testid="backup-card-drive"
          >
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-stone-900">1. Google Drive (Cloud)</h3>
                  <p className="text-[11px] text-stone-500">
                    Funcționează de pe orice PC, tabletă sau telefon. Doar folderul „
                    {DRIVE_BACKUP_FOLDER_NAME}”.
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    driveSession.connected
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-stone-200 text-stone-600'
                  }`}
                >
                  {driveSession.connected ? 'Conectat' : 'Neconectat'}
                </span>
              </div>

              {driveSession.connected ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2 text-[11px] text-emerald-950">
                  Cont: <strong>{driveSession.email ?? 'Google Drive activ'}</strong>
                  {prefs.lastDriveBackupAt ? (
                    <span className="block text-[10px] text-emerald-800">
                      Ultimul backup: {formatDateTime(prefs.lastDriveBackupAt)}
                    </span>
                  ) : null}
                </div>
              ) : null}

              {!envClientIdPresent ? (
                <details className="rounded-lg border border-stone-200 bg-surface p-2">
                  <summary className="cursor-pointer text-[11px] font-medium text-stone-700">
                    Configurare Google Client ID (opțional local)
                  </summary>
                  <div className="mt-2 flex gap-1.5">
                    <input
                      type="text"
                      value={clientIdDraft}
                      onChange={(e) => setClientIdDraft(e.target.value)}
                      placeholder="xxxx.apps.googleusercontent.com"
                      data-testid="gdrive-client-id-input"
                      className="min-w-0 flex-1 rounded-lg border border-stone-200 bg-surface-subtle px-2 py-1 text-[11px]"
                    />
                    <Button
                      size="xs"
                      onClick={() => {
                        setCustomGoogleClientId(clientIdDraft);
                        setFeedback({
                          tone: 'info',
                          text: clientIdDraft.trim()
                            ? 'Client ID salvat local. Poți apăsa „Conectează Google Drive”.'
                            : 'Client ID local șters.',
                        });
                      }}
                    >
                      Salvează
                    </Button>
                  </div>
                </details>
              ) : null}

              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-stone-200/80 bg-surface px-2.5 py-1.5 text-[11px]">
                <span className="font-medium text-stone-700">
                  Auto-backup în Drive la salvare (când e conectat)
                </span>
                <input
                  type="checkbox"
                  checked={prefs.autoSyncDrive}
                  onChange={(e) => writeBackupSyncPrefs({ autoSyncDrive: e.target.checked })}
                  data-testid="autosync-drive-toggle"
                  className="h-3.5 w-3.5 accent-teal-700"
                />
              </label>

              {driveFiles ? (
                <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-stone-200 bg-surface p-2">
                  <p className="text-[10px] font-semibold text-stone-500 uppercase">
                    Copii în Google Drive ({driveFiles.length})
                  </p>
                  {driveFiles.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between gap-2 border-t border-stone-100 pt-1 text-[11px]"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-stone-800">{f.name}</p>
                        <p className="text-[10px] text-stone-500">
                          {f.modifiedTime ? formatDateTime(f.modifiedTime) : '—'} ·{' '}
                          {formatKb(f.sizeBytes)}
                        </p>
                      </div>
                      <Button
                        size="xs"
                        disabled={busy !== null}
                        onClick={() => void handleImportFromDrive(f)}
                      >
                        Importă
                      </Button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {!driveSession.connected ? (
                <Button
                  size="sm"
                  variant="primary"
                  className="w-full"
                  disabled={busy !== null}
                  onClick={() => void handleConnectDrive()}
                  data-testid="connect-gdrive"
                >
                  Conectează Google Drive
                </Button>
              ) : (
                <>
                  <Button
                    size="xs"
                    variant="primary"
                    disabled={busy !== null}
                    onClick={() => void handleBackupAll({ drive: true, folder: false })}
                    data-testid="backup-all-drive"
                  >
                    Backup toate ({projects.length})
                  </Button>
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={busy !== null}
                    onClick={() => void handleLoadDriveList()}
                    data-testid="list-drive-backups"
                  >
                    Restaurează din Drive
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={busy !== null}
                    onClick={() => {
                      disconnectGoogleDrive();
                      setDriveFiles(null);
                    }}
                  >
                    Deconectează
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Varianta 2: Folder Local (File System Access API) */}
          <div
            className="flex flex-col justify-between space-y-3 rounded-2xl border border-stone-200 bg-surface-subtle p-4"
            data-testid="backup-card-folder"
          >
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-stone-900">
                    2. Folder Local (Zero-Config)
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Alege direct folderul tău Google Drive Desktop, OneDrive, Dropbox sau un folder de
                    pe PC — fără login și 100% offline.
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    folderName ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-600'
                  }`}
                >
                  {folderName ? 'Ales' : 'Neales'}
                </span>
              </div>

              {folderName ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2 text-[11px] text-emerald-950">
                  Folder activ: <strong>{folderName}</strong>
                  {prefs.lastFolderBackupAt ? (
                    <span className="block text-[10px] text-emerald-800">
                      Ultimul backup: {formatDateTime(prefs.lastFolderBackupAt)}
                    </span>
                  ) : null}
                </div>
              ) : !folderSupported ? (
                <p className="rounded-lg bg-amber-50 p-2 text-[11px] text-amber-900">
                  Acest browser nu suportă selectarea unui folder local. Folosește Chrome/Edge pe
                  desktop sau varianta Google Drive Cloud din stânga.
                </p>
              ) : null}

              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-stone-200/80 bg-surface px-2.5 py-1.5 text-[11px]">
                <span className="font-medium text-stone-700">
                  Auto-backup în folderul local la salvare
                </span>
                <input
                  type="checkbox"
                  checked={prefs.autoSyncFolder}
                  disabled={!folderSupported}
                  onChange={(e) => writeBackupSyncPrefs({ autoSyncFolder: e.target.checked })}
                  data-testid="autosync-folder-toggle"
                  className="h-3.5 w-3.5 accent-teal-700"
                />
              </label>

              {folderFiles ? (
                <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-stone-200 bg-surface p-2">
                  <p className="text-[10px] font-semibold text-stone-500 uppercase">
                    Fișiere în „{folderName}” ({folderFiles.length})
                  </p>
                  {folderFiles.map((f) => (
                    <div
                      key={f.name}
                      className="flex items-center justify-between gap-2 border-t border-stone-100 pt-1 text-[11px]"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-stone-800">{f.name}</p>
                        <p className="text-[10px] text-stone-500">
                          {formatDateTime(new Date(f.lastModified).toISOString())} ·{' '}
                          {formatKb(f.sizeBytes)}
                        </p>
                      </div>
                      <Button
                        size="xs"
                        disabled={busy !== null}
                        onClick={() => void handleImportFromFolder(f)}
                      >
                        Importă
                      </Button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {!folderName ? (
                <Button
                  size="sm"
                  variant="primary"
                  className="w-full"
                  disabled={!folderSupported || busy !== null}
                  onClick={() => void handlePickFolder()}
                  data-testid="pick-backup-folder"
                >
                  Alege folder de backup
                </Button>
              ) : (
                <>
                  <Button
                    size="xs"
                    variant="primary"
                    disabled={busy !== null}
                    onClick={() => void handleBackupAll({ drive: false, folder: true })}
                    data-testid="backup-all-folder"
                  >
                    Backup toate ({projects.length})
                  </Button>
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={busy !== null}
                    onClick={() => void handleLoadFolderList()}
                    data-testid="list-folder-backups"
                  >
                    Restaurează din Folder
                  </Button>
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={busy !== null}
                    onClick={() => void handlePickFolder()}
                  >
                    Schimbă
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={busy !== null}
                    onClick={() => {
                      void disconnectBackupFolder();
                      setFolderName(null);
                      setFolderFiles(null);
                    }}
                  >
                    Deconectează
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-stone-200 pt-2">
          <span className="text-[11px] text-stone-500">
            {busy ?? 'Fișierele sunt în format standard .roomcraft.json (100% portabile).'}
          </span>
          <Button size="sm" variant="secondary" onClick={onClose}>
            Închide
          </Button>
        </div>
      </div>
    </Modal>
  );
}
