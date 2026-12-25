'use client';

import { useEffect, useSyncExternalStore } from 'react';

const STORAGE_KEY = 'rc:site-mode';
const EVENT = 'rc:site-mode-changed';

export function readSiteMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}

export function applySiteMode(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  if (enabled) {
    document.documentElement.setAttribute('data-site-mode', 'on');
  } else {
    document.documentElement.removeAttribute('data-site-mode');
  }
}

export function setSiteMode(enabled: boolean): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
    } catch {
      // ignoră
    }
    applySiteMode(enabled);
    window.dispatchEvent(new Event(EVENT));
  }
}

function subscribeSiteMode(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

/** Hook React pentru „Mod Șantier” (contrast ridicat + butoane mari pentru lumină puternică / touchscreen). */
export function useSiteMode(): boolean {
  const enabled = useSyncExternalStore(subscribeSiteMode, readSiteMode, () => false);
  useEffect(() => {
    applySiteMode(enabled);
  }, [enabled]);
  return enabled;
}
