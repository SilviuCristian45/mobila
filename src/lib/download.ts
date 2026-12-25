// Descărcare de fișiere în browser (Blob + <a download>) sau dialog nativ în varianta desktop Tauri. Doar pe client.
import {
  isTauriDesktop,
  notifyDesktopSaved,
  tauriSaveBinaryFile,
  tauriSaveTextFile,
} from './desktop-bridge';

/** Nume de fișier sigur: fără diacritice, litere/cifre/cratime, cu fallback. */
export function safeFileStem(name: string, fallback = 'proiect'): string {
  const stem = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return stem || fallback;
}

export const backupFileName = (projectName: string): string =>
  `${safeFileStem(projectName)}.roomcraft.json`;

/** Backup brut (date din IndexedDB, nevalidate): nume distinct, ca să nu fie confundat cu un `.roomcraft.json`. */
export const rawBackupFileName = (projectName: string): string =>
  `${safeFileStem(projectName)}-backup-raw.json`;

export function downloadTextFile(fileName: string, text: string, mime = 'application/json'): void {
  if (isTauriDesktop()) {
    void tauriSaveTextFile(fileName, text)
      .then((savedPath) => {
        if (savedPath) notifyDesktopSaved(fileName, savedPath);
      })
      .catch(() => {
        // fallback tăcut în WebView dacă comanda nativă e indisponibilă
      });
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer().then((buf) => new Uint8Array(buf));
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('Nu s-a putut citi fișierul.'));
    reader.readAsArrayBuffer(blob);
  });
}

export function downloadBlob(fileName: string, blob: Blob): void {
  if (isTauriDesktop()) {
    void blobToUint8Array(blob)
      .then((bytes) => tauriSaveBinaryFile(fileName, bytes))
      .then((savedPath) => {
        if (savedPath) notifyDesktopSaved(fileName, savedPath);
      })
      .catch(() => {
        // fallback tăcut în WebView dacă comanda nativă e indisponibilă
      });
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Export CSV al bugetului. */
export const budgetFileName = (projectName: string): string =>
  `${safeFileStem(projectName)}-buget.csv`;

/** Export XLSX al bugetului. */
export const budgetXlsxFileName = (projectName: string): string =>
  `${safeFileStem(projectName)}-buget.xlsx`;

/** Export CSV al fișei de debitare pentru mobilă la comandă. */
export const cutListFileName = (pieceName: string): string =>
  `${safeFileStem(pieceName, 'mobila')}-debitare.csv`;

/** Export XLSX (Excel) al fișei de debitare pentru mobilă la comandă. */
export const cutListXlsxFileName = (pieceName: string): string =>
  `${safeFileStem(pieceName, 'mobila')}-debitare.xlsx`;

/** Export 3D (GLB pentru Blender/3D, OBJ pentru CAD, STL pentru printare 3D/CNC). */
export const export3dFileName = (name: string, format: 'glb' | 'obj' | 'stl'): string =>
  `${safeFileStem(name, 'proiect')}-3d.${format}`;

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
