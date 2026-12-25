'use client';

import { useSyncExternalStore } from 'react';

export interface CraftsmanProfile {
  companyName: string;
  craftsmanName: string;
  cui: string;
  phone: string;
  email: string;
  city: string;
  vatPayer: boolean;
  vatPercent: number;
  offerValidityDays: number;
  executionTerms: string;
  footerNote: string;
  /** Logo opțional în format data URL (PNG/JPEG/SVG/WebP, max ~250 KB). */
  logoDataUrl: string;
}

export const DEFAULT_CRAFTSMAN_PROFILE: CraftsmanProfile = {
  companyName: 'RoomCraft Atelier',
  craftsmanName: '',
  cui: '',
  phone: '',
  email: '',
  city: '',
  vatPayer: false,
  vatPercent: 19,
  offerValidityDays: 15,
  executionTerms: '15–25 zile lucrătoare de la confirmarea comenzii și avans',
  footerNote: 'Dimensiunile finale se confirmă după măsurătoarea de releveu la fața locului.',
  logoDataUrl: '',
};

const STORAGE_KEY = 'rc:craftsman-profile-v1';
const EVENT = 'rc:craftsman-profile-changed';
export const MAX_LOGO_BYTES = 250 * 1024;

export function readCraftsmanProfile(): CraftsmanProfile {
  if (typeof window === 'undefined') return DEFAULT_CRAFTSMAN_PROFILE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CRAFTSMAN_PROFILE;
    const p = JSON.parse(raw) as Partial<CraftsmanProfile>;
    return {
      companyName:
        typeof p.companyName === 'string' && p.companyName.trim().length > 0
          ? p.companyName
          : DEFAULT_CRAFTSMAN_PROFILE.companyName,
      craftsmanName: typeof p.craftsmanName === 'string' ? p.craftsmanName : '',
      cui: typeof p.cui === 'string' ? p.cui : '',
      phone: typeof p.phone === 'string' ? p.phone : '',
      email: typeof p.email === 'string' ? p.email : '',
      city: typeof p.city === 'string' ? p.city : '',
      vatPayer: p.vatPayer === true,
      vatPercent:
        typeof p.vatPercent === 'number' && Number.isFinite(p.vatPercent)
          ? Math.max(0, Math.min(30, Math.round(p.vatPercent)))
          : 19,
      offerValidityDays:
        typeof p.offerValidityDays === 'number' && Number.isFinite(p.offerValidityDays)
          ? Math.max(1, Math.min(180, Math.round(p.offerValidityDays)))
          : 15,
      executionTerms:
        typeof p.executionTerms === 'string' && p.executionTerms.trim().length > 0
          ? p.executionTerms
          : DEFAULT_CRAFTSMAN_PROFILE.executionTerms,
      footerNote:
        typeof p.footerNote === 'string' ? p.footerNote : DEFAULT_CRAFTSMAN_PROFILE.footerNote,
      logoDataUrl:
        typeof p.logoDataUrl === 'string' && p.logoDataUrl.startsWith('data:image/')
          ? p.logoDataUrl
          : '',
    };
  } catch {
    return DEFAULT_CRAFTSMAN_PROFILE;
  }
}

export function writeCraftsmanProfile(next: CraftsmanProfile): CraftsmanProfile {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignoră quota / private mode
    }
    window.dispatchEvent(new Event(EVENT));
  }
  return next;
}

let cachedRaw: string | null = null;
let cachedProfile: CraftsmanProfile = DEFAULT_CRAFTSMAN_PROFILE;

function getClientProfileSnapshot(): CraftsmanProfile {
  if (typeof window === 'undefined') return DEFAULT_CRAFTSMAN_PROFILE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedProfile;
    cachedRaw = raw;
    cachedProfile = readCraftsmanProfile();
    return cachedProfile;
  } catch {
    return DEFAULT_CRAFTSMAN_PROFILE;
  }
}

function subscribeCraftsmanProfile(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

export function useCraftsmanProfile(): CraftsmanProfile {
  return useSyncExternalStore(
    subscribeCraftsmanProfile,
    getClientProfileSnapshot,
    () => DEFAULT_CRAFTSMAN_PROFILE,
  );
}
