// Backup direct din browser în Google Drive (API v3 + Google Identity Services OAuth Token Model).
// Zero backend: fișierele `.roomcraft.json` merg direct din browser în folderul `RoomCraft Backups` al utilizatorului.
// Scriptul GIS se încarcă LENEȘ, exclusiv la acțiunea explicită a utilizatorului (0 cereri externe implicit).

export const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DRIVE_BACKUP_FOLDER_NAME = 'RoomCraft Backups';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const CUSTOM_CLIENT_ID_KEY = 'rc:gdrive-client-id';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export interface DriveBackupFile {
  id: string;
  name: string;
  modifiedTime: string;
  sizeBytes: number;
}

export interface GoogleDriveSessionState {
  connected: boolean;
  email: string | null;
  displayName: string | null;
  expiresAt: number | null;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (opts?: { prompt?: string }) => void;
}

interface GisWindow {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (cfg: {
          client_id: string;
          scope: string;
          callback: (res: GisTokenResponse) => void;
          error_callback?: (err: { type?: string; message?: string }) => void;
        }) => GisTokenClient;
        revoke?: (token: string, done?: () => void) => void;
      };
    };
  };
}

let activeToken: string | null = null;
let tokenExpiresAt: number | null = null;
let activeEmail: string | null = null;
let activeDisplayName: string | null = null;
let cachedFolderId: string | null = null;
let gisLoadPromise: Promise<void> | null = null;

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

export function subscribeGoogleDrive(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Returnează Google OAuth Web Client ID din env (`NEXT_PUBLIC_GOOGLE_CLIENT_ID`) sau configurat local. */
export function getGoogleClientId(): string {
  const fromEnv = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '').trim();
  if (fromEnv) return fromEnv;
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(CUSTOM_CLIENT_ID_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function hasEnvGoogleClientId(): boolean {
  return (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '').trim().length > 0;
}

export function setCustomGoogleClientId(clientId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = clientId.trim();
    if (clean) window.localStorage.setItem(CUSTOM_CLIENT_ID_KEY, clean);
    else window.localStorage.removeItem(CUSTOM_CLIENT_ID_KEY);
  } catch {
    // ignoră
  }
  notify();
}

export function isGoogleDriveConfigured(): boolean {
  return getGoogleClientId().length > 0;
}

export function getGoogleDriveSession(): GoogleDriveSessionState {
  const valid = activeToken !== null && (tokenExpiresAt === null || Date.now() < tokenExpiresAt);
  if (!valid && activeToken !== null) {
    activeToken = null;
    tokenExpiresAt = null;
    cachedFolderId = null;
  }
  return {
    connected: valid,
    email: valid ? activeEmail : null,
    displayName: valid ? activeDisplayName : null,
    expiresAt: valid ? tokenExpiresAt : null,
  };
}

/** Pentru teste unitare: injectează sau golește sesiunea activă în memorie. */
export function __setGoogleDriveSessionForTest(
  token: string | null,
  opts?: { email?: string | null; expiresAt?: number | null },
): void {
  activeToken = token;
  tokenExpiresAt = token ? (opts?.expiresAt ?? Date.now() + 3_600_000) : null;
  activeEmail = token ? (opts?.email ?? 'diy@example.com') : null;
  activeDisplayName = null;
  cachedFolderId = null;
  notify();
}

function loadGisScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google Drive este disponibil doar în browser.'));
  }
  const w = window as unknown as GisWindow;
  if (w.google?.accounts?.oauth2) return Promise.resolve();
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gisLoadPromise = null;
          reject(new Error('Nu s-a putut încărca serviciul Google Sign-In. Verifică conexiunea.'));
        },
        { once: true },
      );
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(
        new Error('Nu s-a putut încărca serviciul Google Sign-In. Verifică conexiunea sau CSP.'),
      );
    };
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}

async function fetchDriveUserInfo(
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ email: string | null; displayName: string | null }> {
  try {
    const res = await fetchImpl(`${DRIVE_API_BASE}/about?fields=user(emailAddress,displayName)`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return { email: null, displayName: null };
    const data = (await res.json()) as {
      user?: { emailAddress?: string; displayName?: string };
    };
    return {
      email: data.user?.emailAddress ?? null,
      displayName: data.user?.displayName ?? null,
    };
  } catch {
    return { email: null, displayName: null };
  }
}

/** Pornește autentificarea OAuth în popup Google (doar cu permisiunea `drive.file`). */
export async function connectGoogleDrive(opts?: {
  prompt?: '' | 'consent' | 'select_account';
  fetchImpl?: typeof fetch;
}): Promise<GoogleDriveSessionState> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error(
      'Lipsește Google OAuth Client ID. Configurează NEXT_PUBLIC_GOOGLE_CLIENT_ID (vezi docs/GOOGLE_DRIVE_SETUP.md).',
    );
  }
  await loadGisScript();
  const w = window as unknown as GisWindow;
  const oauth2 = w.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google Identity Services nu s-a inițializat corect în browser.');
  }

  const tokenRes = await new Promise<GisTokenResponse>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_DRIVE_SCOPE,
      callback: (res) => {
        if (res.error) {
          reject(new Error(res.error_description || `Eroare autentificare Google: ${res.error}`));
        } else if (!res.access_token) {
          reject(new Error('Google nu a returnat un token de acces.'));
        } else {
          resolve(res);
        }
      },
      error_callback: (err) => {
        reject(
          new Error(
            err.type === 'popup_closed'
              ? 'Fereastra de conectare Google a fost închisă înainte de finalizare.'
              : err.message || 'Conectarea la Google Drive a eșuat sau a fost blocată de browser.',
          ),
        );
      },
    });
    client.requestAccessToken({ prompt: opts?.prompt ?? 'select_account' });
  });

  activeToken = tokenRes.access_token!;
  const ttlSec = Math.max(300, Number(tokenRes.expires_in ?? 3500) - 60);
  tokenExpiresAt = Date.now() + ttlSec * 1000;
  cachedFolderId = null;

  const info = await fetchDriveUserInfo(activeToken, opts?.fetchImpl ?? fetch);
  activeEmail = info.email;
  activeDisplayName = info.displayName;
  notify();
  return getGoogleDriveSession();
}

export function disconnectGoogleDrive(): void {
  const token = activeToken;
  activeToken = null;
  tokenExpiresAt = null;
  activeEmail = null;
  activeDisplayName = null;
  cachedFolderId = null;
  if (token && typeof window !== 'undefined') {
    const w = window as unknown as GisWindow;
    try {
      w.google?.accounts?.oauth2?.revoke?.(token);
    } catch {
      // ignoră
    }
  }
  notify();
}

function requireToken(): string {
  const st = getGoogleDriveSession();
  if (!st.connected || !activeToken) {
    throw new Error('Sesiunea Google Drive nu este activă sau a expirat. Conectează-te din nou.');
  }
  return activeToken;
}

const escapeQuery = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

/** Găsește sau creează folderul `RoomCraft Backups` în rădăcina Google Drive. */
export async function ensureDriveBackupFolder(
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  if (cachedFolderId) return cachedFolderId;
  const q = encodeURIComponent(
    `name='${escapeQuery(DRIVE_BACKUP_FOLDER_NAME)}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
  );
  const searchRes = await fetchImpl(
    `${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name)&spaces=drive&pageSize=5`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!searchRes.ok) {
    throw new Error(`Google Drive nu a răspuns la căutarea folderului (HTTP ${searchRes.status}).`);
  }
  const searchJson = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (searchJson.files && searchJson.files.length > 0) {
    cachedFolderId = searchJson.files[0]!.id;
    return cachedFolderId;
  }

  const createRes = await fetchImpl(`${DRIVE_API_BASE}/files?fields=id`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_BACKUP_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error(
      `Nu s-a putut crea folderul „${DRIVE_BACKUP_FOLDER_NAME}” (HTTP ${createRes.status}).`,
    );
  }
  const created = (await createRes.json()) as { id: string };
  cachedFolderId = created.id;
  return cachedFolderId;
}

/** Încarcă sau actualizează un fișier `.roomcraft.json` în folderul `RoomCraft Backups`. */
export async function uploadBackupToDrive(
  fileName: string,
  content: string,
  opts?: { fetchImpl?: typeof fetch },
): Promise<{ id: string; name: string; updated: boolean }> {
  const token = requireToken();
  const fetchImpl = opts?.fetchImpl ?? fetch;
  const folderId = await ensureDriveBackupFolder(token, fetchImpl);

  // Caută dacă există deja un backup cu același nume în folder (pentru actualizare curată, fără duplicate)
  const q = encodeURIComponent(
    `name='${escapeQuery(fileName)}' and '${escapeQuery(folderId)}' in parents and trashed=false`,
  );
  const findRes = await fetchImpl(
    `${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name)&pageSize=1`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  let existingId: string | null = null;
  if (findRes.ok) {
    const found = (await findRes.json()) as { files?: Array<{ id: string }> };
    existingId = found.files?.[0]?.id ?? null;
  }

  const boundary = 'roomcraft_drive_boundary_7f9a';
  const metadata = existingId
    ? { name: fileName, mimeType: 'application/json' }
    : { name: fileName, mimeType: 'application/json', parents: [folderId] };

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  const url = existingId
    ? `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(existingId)}?uploadType=multipart&fields=id,name`
    : `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name`;

  const res = await fetchImpl(url, {
    method: existingId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (!res.ok) {
    if (res.status === 401) disconnectGoogleDrive();
    throw new Error(`Încărcarea în Google Drive a eșuat (HTTP ${res.status}).`);
  }
  const saved = (await res.json()) as { id: string; name: string };
  return { id: saved.id, name: saved.name, updated: existingId !== null };
}

/** Listează fișierele de backup din folderul `RoomCraft Backups` (cele mai noi primele). */
export async function listDriveBackups(opts?: {
  fetchImpl?: typeof fetch;
}): Promise<DriveBackupFile[]> {
  const token = requireToken();
  const fetchImpl = opts?.fetchImpl ?? fetch;
  const folderId = await ensureDriveBackupFolder(token, fetchImpl);

  const q = encodeURIComponent(`'${escapeQuery(folderId)}' in parents and trashed=false`);
  const res = await fetchImpl(
    `${DRIVE_API_BASE}/files?q=${q}&orderBy=modifiedTime desc&fields=files(id,name,modifiedTime,size)&pageSize=100`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!res.ok) {
    if (res.status === 401) disconnectGoogleDrive();
    throw new Error(`Nu s-au putut lista backup-urile din Google Drive (HTTP ${res.status}).`);
  }
  const json = (await res.json()) as {
    files?: Array<{ id: string; name: string; modifiedTime?: string; size?: string }>;
  };
  return (json.files ?? [])
    .filter((f) => f.name.endsWith('.json'))
    .map((f) => ({
      id: f.id,
      name: f.name,
      modifiedTime: f.modifiedTime ?? '',
      sizeBytes: Number(f.size ?? 0) || 0,
    }));
}

/** Descarcă textul unui fișier `.roomcraft.json` din Google Drive. */
export async function downloadDriveBackup(
  fileId: string,
  opts?: { fetchImpl?: typeof fetch },
): Promise<string> {
  const token = requireToken();
  const fetchImpl = opts?.fetchImpl ?? fetch;
  const res = await fetchImpl(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    if (res.status === 401) disconnectGoogleDrive();
    throw new Error(`Descărcarea fișierului din Google Drive a eșuat (HTTP ${res.status}).`);
  }
  return res.text();
}
