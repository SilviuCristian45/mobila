'use client';

import { useEffect, useRef, useState } from 'react';
import { APP_VERSION } from '@/lib/app-info';
import {
  backupFileToDestinations,
  connectGoogleDrive,
  disconnectBackupFolder,
  disconnectGoogleDrive,
  getGoogleClientId,
  getGoogleDriveSession,
  getSavedFolderHandle,
  hasEnvGoogleClientId,
  isLocalFolderSupported,
  pickBackupFolder,
  readBackupSyncPrefs,
  setCustomGoogleClientId,
  subscribeBackupSyncPrefs,
  subscribeGoogleDrive,
  subscribeLocalFolder,
  writeBackupSyncPrefs,
  type BackupSyncPrefs,
  type GoogleDriveSessionState,
} from '@/lib/backup';
import { recordExport } from '@/lib/backup-reminder';
import { backupFileName } from '@/lib/download';
import type { ProjectSession, SessionState } from '@/state/session';
import { Button } from '@/ui/Button';

/**
 * Control rapid în bara editorului pentru backup în Google Drive Cloud și/sau Folder Local,
 * plus opțiunea de auto-backup sincronizat după salvările proiectului.
 */
export function CloudBackupControl({
  session,
  state,
}: {
  session: ProjectSession;
  state: SessionState;
}) {
  const [open, setOpen] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const [driveSession, setDriveSession] = useState<GoogleDriveSessionState>(() =>
    getGoogleDriveSession(),
  );
  const [folderName, setFolderName] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<BackupSyncPrefs>(() => readBackupSyncPrefs());
  const [clientIdDraft, setClientIdDraft] = useState<string>(() => getGoogleClientId());
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const folderSupported = isLocalFolderSupported();
  const envClientIdPresent = hasEnvGoogleClientId();
  const lastSyncedRev = useRef<number>(state.revision);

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

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (hostRef.current && !hostRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Auto-backup discret după ce proiectul a fost salvat cu o revizie nouă (non-interactiv)
  useEffect(() => {
    if (state.status !== 'saved' || state.revision <= lastSyncedRev.current) return;
    const wantDrive = prefs.autoSyncDrive && driveSession.connected;
    const wantFolder = prefs.autoSyncFolder && folderName !== null;
    if (!wantDrive && !wantFolder) {
      lastSyncedRev.current = state.revision;
      return;
    }
    const rev = state.revision;
    const timer = window.setTimeout(() => {
      lastSyncedRev.current = rev;
      const now = new Date().toISOString();
      const text = session.exportBackup({ exportedAt: now, appVersion: APP_VERSION });
      const fileName = backupFileName(session.getState().doc.name);
      void backupFileToDestinations(fileName, text, {
        drive: wantDrive,
        folder: wantFolder,
        interactive: false,
      }).then((res) => {
        if (res.drive?.ok || res.folder?.ok) recordExport(session.getState().doc.id);
      });
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [
    state.status,
    state.revision,
    prefs.autoSyncDrive,
    prefs.autoSyncFolder,
    driveSession.connected,
    folderName,
    session,
  ]);

  const runBackup = async (targets: { drive: boolean; folder: boolean }) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const now = new Date().toISOString();
      const text = session.exportBackup({ exportedAt: now, appVersion: APP_VERSION });
      const fileName = backupFileName(state.doc.name);
      const res = await backupFileToDestinations(fileName, text, {
        drive: targets.drive,
        folder: targets.folder,
        interactive: true,
      });
      const msgs: string[] = [];
      let allOk = true;
      if (res.drive) {
        msgs.push(res.drive.message);
        if (!res.drive.ok) allOk = false;
      }
      if (res.folder) {
        msgs.push(res.folder.message);
        if (!res.folder.ok) allOk = false;
      }
      if (res.drive?.ok || res.folder?.ok) recordExport(state.doc.id);
      setStatusMsg({ tone: allOk ? 'ok' : 'err', text: msgs.join(' · ') });
    } catch (e) {
      setStatusMsg({
        tone: 'err',
        text: e instanceof Error ? e.message : 'Backup-ul a eșuat.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConnectDrive = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const st = await connectGoogleDrive({ prompt: 'select_account' });
      setDriveSession(st);
      setStatusMsg({
        tone: 'ok',
        text: `Conectat la Google Drive${st.email ? ` (${st.email})` : ''}.`,
      });
    } catch (e) {
      setStatusMsg({
        tone: 'err',
        text: e instanceof Error ? e.message : 'Conectarea la Google Drive a eșuat.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePickFolder = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const { name } = await pickBackupFolder();
      setFolderName(name);
      setStatusMsg({ tone: 'ok', text: `Folder selectat: „${name}”.` });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Nu s-a putut alege folderul.';
      if (!/abort/i.test(msg)) setStatusMsg({ tone: 'err', text: msg });
    } finally {
      setBusy(false);
    }
  };

  const connectedCount = (driveSession.connected ? 1 : 0) + (folderName ? 1 : 0);

  return (
    <div ref={hostRef} className="relative">
      <Button
        variant="secondary"
        size="sm"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        data-testid="cloud-backup-toggle"
        title="Backup în Google Drive și/sau Folder Local"
        className="border-stone-200"
      >
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 rounded-full ${
            connectedCount > 0 ? 'bg-emerald-500' : 'bg-stone-400'
          }`}
        />
        <span className="hidden lg:inline">Cloud / Drive</span>
      </Button>

      {open ? (
        <div
          className="absolute right-0 top-full z-40 mt-1.5 w-76 space-y-2.5 rounded-2xl border border-stone-200 bg-surface p-3 text-xs shadow-xl"
          data-testid="cloud-backup-popover"
        >
          <p className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
            Backup Cloud & Folder Local
          </p>

          {statusMsg ? (
            <p
              className={`rounded-lg p-2 text-[11px] ${
                statusMsg.tone === 'ok'
                  ? 'bg-emerald-50 text-emerald-900'
                  : 'bg-red-50 text-red-900'
              }`}
              data-testid="cloud-backup-status"
            >
              {statusMsg.text}
            </p>
          ) : null}

          {driveSession.connected && folderName ? (
            <Button
              size="xs"
              variant="primary"
              className="w-full"
              disabled={busy}
              onClick={() => void runBackup({ drive: true, folder: true })}
              data-testid="editor-backup-both"
            >
              Backup acum în AMBELE (Drive + Folder)
            </Button>
          ) : null}

          {/* Google Drive */}
          <div className="space-y-1.5 rounded-xl border border-stone-200/80 bg-surface-subtle p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-stone-900">Google Drive</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                  driveSession.connected
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-stone-200 text-stone-600'
                }`}
              >
                {driveSession.connected ? (driveSession.email ?? 'Conectat') : 'Neconectat'}
              </span>
            </div>

            {!driveSession.connected && !envClientIdPresent ? (
              <div className="flex gap-1">
                <input
                  type="text"
                  value={clientIdDraft}
                  onChange={(e) => setClientIdDraft(e.target.value)}
                  placeholder="Google Client ID (opțional)"
                  className="min-w-0 flex-1 rounded-md border border-stone-200 bg-surface px-1.5 py-1 text-[10px]"
                />
                <Button
                  size="xs"
                  onClick={() => {
                    setCustomGoogleClientId(clientIdDraft);
                    setStatusMsg({ tone: 'ok', text: 'Client ID salvat local.' });
                  }}
                >
                  OK
                </Button>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-1">
              {!driveSession.connected ? (
                <Button
                  size="xs"
                  variant="primary"
                  className="w-full"
                  disabled={busy}
                  onClick={() => void handleConnectDrive()}
                  data-testid="editor-connect-gdrive"
                >
                  Conectează Google Drive
                </Button>
              ) : (
                <>
                  <Button
                    size="xs"
                    variant="primary"
                    disabled={busy}
                    onClick={() => void runBackup({ drive: true, folder: false })}
                    data-testid="editor-backup-drive"
                  >
                    Salvează în Drive
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => disconnectGoogleDrive()}
                  >
                    Deconectează
                  </Button>
                </>
              )}
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-2 pt-0.5 text-[10px] text-stone-600">
              <span>Auto-backup în Drive la salvare</span>
              <input
                type="checkbox"
                checked={prefs.autoSyncDrive}
                onChange={(e) => writeBackupSyncPrefs({ autoSyncDrive: e.target.checked })}
                className="accent-teal-700"
              />
            </label>
          </div>

          {/* Folder Local */}
          <div className="space-y-1.5 rounded-xl border border-stone-200/80 bg-surface-subtle p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-stone-900">Folder Local (PC)</span>
              <span
                className={`max-w-[9rem] truncate rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                  folderName ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-600'
                }`}
              >
                {folderName ?? 'Neales'}
              </span>
            </div>

            <div className="flex flex-wrap gap-1">
              {!folderName ? (
                <Button
                  size="xs"
                  variant="secondary"
                  className="w-full"
                  disabled={!folderSupported || busy}
                  onClick={() => void handlePickFolder()}
                  data-testid="editor-pick-folder"
                >
                  {folderSupported
                    ? 'Alege folder (Drive Desktop / OneDrive)'
                    : 'Indisponibil în acest browser'}
                </Button>
              ) : (
                <>
                  <Button
                    size="xs"
                    variant="primary"
                    disabled={busy}
                    onClick={() => void runBackup({ drive: false, folder: true })}
                    data-testid="editor-backup-folder"
                  >
                    Salvează în Folder
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      void disconnectBackupFolder();
                      setFolderName(null);
                    }}
                  >
                    Scoate
                  </Button>
                </>
              )}
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-2 pt-0.5 text-[10px] text-stone-600">
              <span>Auto-backup în Folder la salvare</span>
              <input
                type="checkbox"
                checked={prefs.autoSyncFolder}
                disabled={!folderSupported}
                onChange={(e) => writeBackupSyncPrefs({ autoSyncFolder: e.target.checked })}
                className="accent-teal-700"
              />
            </label>
          </div>
        </div>
      ) : null}
    </div>
  );
}
