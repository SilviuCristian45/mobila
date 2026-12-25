// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isTauriDesktop,
  subscribeDesktopSaved,
  tauriListFolderBackups,
  tauriPickBackupFolder,
  tauriReadFolderBackup,
  tauriReadProjectFile,
  tauriRevealInFolder,
  tauriSaveBinaryFile,
  tauriSaveTextFile,
  tauriTakePendingOpenFiles,
  tauriWriteFolderBackup,
} from '@/lib/desktop-bridge';
import { downloadBlob, downloadTextFile } from '@/lib/download';
import {
  disconnectBackupFolder,
  getSavedFolderHandle,
  isLocalFolderSupported,
  listLocalFolderBackups,
  pickBackupFolder,
  readLocalFolderBackup,
  writeBackupToLocalFolder,
} from '@/lib/backup/local-folder';

type InvokeMock = ReturnType<typeof vi.fn>;

function installTauriMock(invoke: InvokeMock): void {
  (window as unknown as { __TAURI_INTERNALS__?: { invoke: InvokeMock } }).__TAURI_INTERNALS__ = {
    invoke,
  };
}

function removeTauriMock(): void {
  delete (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
}

describe('desktop-bridge (Tauri v2)', () => {
  beforeEach(() => {
    removeTauriMock();
    window.localStorage.clear();
  });

  afterEach(() => {
    removeTauriMock();
    window.localStorage.clear();
  });

  it('detectează corect mediul web vs desktop Tauri', () => {
    expect(isTauriDesktop()).toBe(false);
    const invoke = vi.fn();
    installTauriMock(invoke);
    expect(isTauriDesktop()).toBe(true);
  });

  it('rutează downloadTextFile și downloadBlob către comenzile Rust în desktop', async () => {
    const invoke = vi.fn().mockResolvedValue('C:\\Users\\demo\\proiect.roomcraft.json');
    installTauriMock(invoke);
    const onSaved = vi.fn();
    const unsub = subscribeDesktopSaved(onSaved);

    downloadTextFile('proiect.roomcraft.json', '{"hello":1}');
    expect(invoke).toHaveBeenCalledWith('save_text_file', {
      suggestedName: 'proiect.roomcraft.json',
      content: '{"hello":1}',
    });
    await vi.waitFor(() => {
      expect(onSaved).toHaveBeenCalledWith({
        fileName: 'proiect.roomcraft.json',
        path: 'C:\\Users\\demo\\proiect.roomcraft.json',
      });
    });

    const blob = new Blob([new Uint8Array([1, 2, 3, 4])]);
    downloadBlob('model-3d.glb', blob);
    await vi.waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('save_binary_file', {
        suggestedName: 'model-3d.glb',
        bytes: [1, 2, 3, 4],
      });
    });
    unsub();
  });

  it('expune direct wrapper-ele Tauri pentru salvare și folder backup', async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce('/tmp/a.json')
      .mockResolvedValueOnce('/tmp/b.bin')
      .mockResolvedValueOnce({ path: '/backups', name: 'backups' })
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce([{ name: 'p.roomcraft.json', lastModified: 100, sizeBytes: 42 }])
      .mockResolvedValueOnce('{"ok":true}');
    installTauriMock(invoke);

    expect(await tauriSaveTextFile('a.json', '{}')).toBe('/tmp/a.json');
    expect(await tauriSaveBinaryFile('b.bin', new Uint8Array([9, 8]))).toBe('/tmp/b.bin');
    expect(await tauriPickBackupFolder()).toEqual({ path: '/backups', name: 'backups' });
    await tauriWriteFolderBackup('/backups', 'p.roomcraft.json', '{}');
    expect(await tauriListFolderBackups('/backups')).toEqual([
      { name: 'p.roomcraft.json', lastModified: 100, sizeBytes: 42 },
    ]);
    expect(await tauriReadFolderBackup('/backups', 'p.roomcraft.json')).toBe('{"ok":true}');
  });

  it('integrează local-folder.ts cu dialogul nativ și fs-ul Rust în desktop', async () => {
    const invoke = vi.fn(async (cmd: string) => {
      if (cmd === 'pick_backup_folder') return { path: 'D:\\Backups\\RC', name: 'RC' };
      if (cmd === 'write_folder_backup') return undefined;
      if (cmd === 'list_folder_backups')
        return [{ name: 'casa.roomcraft.json', lastModified: 2000, sizeBytes: 128 }];
      if (cmd === 'read_folder_backup') return '{"schemaVersion":1}';
      return null;
    });
    installTauriMock(invoke);

    expect(isLocalFolderSupported()).toBe(true);
    const picked = await pickBackupFolder();
    expect(picked.name).toBe('RC');
    expect(picked.handle.desktopPath).toBe('D:\\Backups\\RC');

    const saved = await getSavedFolderHandle();
    expect(saved?.desktopPath).toBe('D:\\Backups\\RC');

    const writeRes = await writeBackupToLocalFolder('casa.roomcraft.json', '{"schemaVersion":1}');
    expect(writeRes).toEqual({ folderName: 'RC', fileName: 'casa.roomcraft.json' });
    expect(invoke).toHaveBeenCalledWith('write_folder_backup', {
      folderPath: 'D:\\Backups\\RC',
      fileName: 'casa.roomcraft.json',
      content: '{"schemaVersion":1}',
    });

    const list = await listLocalFolderBackups();
    expect(list).toHaveLength(1);
    expect(list[0]?.name).toBe('casa.roomcraft.json');

    const content = await readLocalFolderBackup('casa.roomcraft.json');
    expect(content).toBe('{"schemaVersion":1}');

    await disconnectBackupFolder();
    expect(await getSavedFolderHandle()).toBeNull();
  });

  it('suportă reveal_in_folder, pending open files și citirea fișierelor asociate', async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(['D:\\Proiecte\\bucatarie.roomcraft.json'])
      .mockResolvedValueOnce({
        path: 'D:\\Proiecte\\bucatarie.roomcraft.json',
        fileName: 'bucatarie.roomcraft.json',
        content: '{"schemaVersion":1}',
      });
    installTauriMock(invoke);

    await tauriRevealInFolder('D:\\Proiecte\\bucatarie.roomcraft.json');
    expect(invoke).toHaveBeenCalledWith('reveal_in_folder', {
      path: 'D:\\Proiecte\\bucatarie.roomcraft.json',
    });

    expect(await tauriTakePendingOpenFiles()).toEqual(['D:\\Proiecte\\bucatarie.roomcraft.json']);
    expect(await tauriReadProjectFile('D:\\Proiecte\\bucatarie.roomcraft.json')).toEqual({
      path: 'D:\\Proiecte\\bucatarie.roomcraft.json',
      fileName: 'bucatarie.roomcraft.json',
      content: '{"schemaVersion":1}',
    });
  });
});
