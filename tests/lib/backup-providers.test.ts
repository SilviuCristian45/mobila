import { beforeEach, describe, expect, it } from 'vitest';
import {
  __setGoogleDriveSessionForTest,
  backupFileToDestinations,
  downloadDriveBackup,
  listDriveBackups,
  listLocalFolderBackups,
  readLocalFolderBackup,
  uploadBackupToDrive,
  writeBackupToLocalFolder,
  type FsDirectoryHandle,
} from '@/lib/backup';

function mockFetchSequence(responses: Array<{ status?: number; json?: unknown; text?: string }>): {
  calls: Array<{ url: string; method: string; body?: string }>;
  fetchImpl: typeof fetch;
} {
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  let idx = 0;
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    calls.push({
      url,
      method: init?.method ?? 'GET',
      ...(typeof init?.body === 'string' ? { body: init.body } : {}),
    });
    const spec = responses[idx++] ?? { status: 200, json: {} };
    const status = spec.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => spec.json,
      text: async () => spec.text ?? JSON.stringify(spec.json ?? {}),
    } as Response;
  };
  return { calls, fetchImpl };
}

function mockDirectoryHandle(name = 'Google Drive'): {
  handle: FsDirectoryHandle;
  files: Map<string, string>;
} {
  const files = new Map<string, string>();
  const handle: FsDirectoryHandle = {
    kind: 'directory',
    name,
    queryPermission: async () => 'granted',
    requestPermission: async () => 'granted',
    getFileHandle: async (fileName, opts) => {
      if (!opts?.create && !files.has(fileName)) throw new Error(`Not found: ${fileName}`);
      return {
        kind: 'file',
        name: fileName,
        getFile: async () =>
          ({
            name: fileName,
            size: (files.get(fileName) ?? '').length,
            lastModified: 1_700_000_000_000,
            text: async () => files.get(fileName) ?? '',
          }) as unknown as File,
        createWritable: async () => {
          let buf = '';
          return {
            write: async (data: string) => {
              buf += data;
            },
            close: async () => {
              files.set(fileName, buf);
            },
          };
        },
      };
    },
    values: async function* () {
      for (const fileName of files.keys()) {
        yield await handle.getFileHandle(fileName);
      }
    },
  };
  return { handle, files };
}

describe('Backup Providers (Google Drive Cloud + Folder Local)', () => {
  beforeEach(() => {
    __setGoogleDriveSessionForTest(null);
  });

  it('Google Drive: creează folderul RoomCraft Backups, încarcă fișier nou și actualizează fișier existent fără duplicate', async () => {
    __setGoogleDriveSessionForTest('test-token-123', { email: 'diy@example.com' });

    // 1) Folder nu există → îl creează; fișier nu există → POST multipart
    const seq1 = mockFetchSequence([
      { json: { files: [] } }, // search folder
      { json: { id: 'folder-1' } }, // create folder
      { json: { files: [] } }, // search file
      { json: { id: 'file-1', name: 'casa.roomcraft.json' } }, // POST upload
    ]);
    const r1 = await uploadBackupToDrive('casa.roomcraft.json', '{"format":"roomcraft"}', {
      fetchImpl: seq1.fetchImpl,
    });
    expect(r1).toEqual({ id: 'file-1', name: 'casa.roomcraft.json', updated: false });
    expect(seq1.calls[3]!.method).toBe('POST');

    // 2) Folder e deja în cache; fișierul există → PATCH multipart (fără duplicate)
    const seq2 = mockFetchSequence([
      { json: { files: [{ id: 'file-1', name: 'casa.roomcraft.json' }] } }, // search file
      { json: { id: 'file-1', name: 'casa.roomcraft.json' } }, // PATCH upload
    ]);
    const r2 = await uploadBackupToDrive('casa.roomcraft.json', '{"format":"roomcraft","v":2}', {
      fetchImpl: seq2.fetchImpl,
    });
    expect(r2).toEqual({ id: 'file-1', name: 'casa.roomcraft.json', updated: true });
    expect(seq2.calls[1]!.method).toBe('PATCH');
  });

  it('Google Drive: listează doar fișierele .json și descarcă conținutul unui backup', async () => {
    __setGoogleDriveSessionForTest('test-token-456');
    const seq = mockFetchSequence([
      { json: { files: [{ id: 'folder-9' }] } }, // search folder
      {
        json: {
          files: [
            {
              id: 'f1',
              name: 'garsoniera.roomcraft.json',
              modifiedTime: '2026-12-01T10:00:00Z',
              size: '4096',
            },
            { id: 'f2', name: 'note.txt', modifiedTime: '2026-12-01T09:00:00Z', size: '120' },
          ],
        },
      },
      { text: '{"format":"roomcraft","name":"Garsonieră"}' },
    ]);

    const list = await listDriveBackups({ fetchImpl: seq.fetchImpl });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'f1', name: 'garsoniera.roomcraft.json', sizeBytes: 4096 });

    const text = await downloadDriveBackup('f1', { fetchImpl: seq.fetchImpl });
    expect(text).toContain('"Garsonieră"');
  });

  it('Folder Local: scrie, listează și citește fișiere .roomcraft.json', async () => {
    const { handle, files } = mockDirectoryHandle('OneDrive-RoomCraft');
    const res = await writeBackupToLocalFolder('living.roomcraft.json', '{"hello":"diy"}', {
      handle,
      interactive: false,
    });
    expect(res).toEqual({ folderName: 'OneDrive-RoomCraft', fileName: 'living.roomcraft.json' });
    expect(files.get('living.roomcraft.json')).toBe('{"hello":"diy"}');

    const listed = await listLocalFolderBackups({ handle, interactive: false });
    expect(listed).toHaveLength(1);
    expect(listed[0]!.name).toBe('living.roomcraft.json');

    const content = await readLocalFolderBackup('living.roomcraft.json', {
      handle,
      interactive: false,
    });
    expect(content).toBe('{"hello":"diy"}');
  });

  it('Backup simultan în AMBELE destinații (Google Drive + Folder Local)', async () => {
    __setGoogleDriveSessionForTest('token-both');
    const { handle, files } = mockDirectoryHandle('Drive-Sync');
    const seq = mockFetchSequence([
      { json: { files: [{ id: 'folder-both' }] } },
      { json: { files: [] } },
      { json: { id: 'file-both', name: 'proiect.roomcraft.json' } },
    ]);

    const out = await backupFileToDestinations('proiect.roomcraft.json', '{"ok":true}', {
      drive: true,
      folder: true,
      interactive: false,
      fetchImpl: seq.fetchImpl,
      folderHandle: handle,
    });

    expect(out.drive?.ok).toBe(true);
    expect(out.folder?.ok).toBe(true);
    expect(files.get('proiect.roomcraft.json')).toBe('{"ok":true}');
  });
});
