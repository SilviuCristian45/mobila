'use client';

import { useSyncExternalStore } from 'react';

export interface CraftsmanRates {
  /** Manoperă glet + amorsă + lavabilă (RON / m²) */
  paintAndPuttyPerM2: number;
  /** Manoperă montaj parchet + plintă (RON / m²) */
  parquetInstallPerM2: number;
  /** Manoperă montaj gresie + faianță (RON / m²) */
  tileInstallPerM2: number;
  /** Manoperă instalație electrică (RON / punct) */
  electricalPerPoint: number;
  /** Manoperă instalație sanitară / termică (RON / punct) */
  plumbingPerPoint: number;
  /** Manoperă montaj corp mobilă la comandă (RON / corp) */
  furniturePerCabinet: number;
  /** Transport materiale & manipulare pe proiect (RON / lot) */
  transportFlat: number;
}

export const DEFAULT_CRAFTSMAN_RATES: CraftsmanRates = {
  paintAndPuttyPerM2: 45,
  parquetInstallPerM2: 35,
  tileInstallPerM2: 90,
  electricalPerPoint: 120,
  plumbingPerPoint: 180,
  furniturePerCabinet: 350,
  transportFlat: 400,
};

const STORAGE_KEY = 'rc:craftsman-rates-v1';
const EVENT = 'rc:craftsman-rates-changed';

const posNum = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100_000 ? v : fallback;

export function readCraftsmanRates(): CraftsmanRates {
  if (typeof window === 'undefined') return DEFAULT_CRAFTSMAN_RATES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CRAFTSMAN_RATES;
    const p = JSON.parse(raw) as Partial<CraftsmanRates>;
    return {
      paintAndPuttyPerM2: posNum(p.paintAndPuttyPerM2, DEFAULT_CRAFTSMAN_RATES.paintAndPuttyPerM2),
      parquetInstallPerM2: posNum(
        p.parquetInstallPerM2,
        DEFAULT_CRAFTSMAN_RATES.parquetInstallPerM2,
      ),
      tileInstallPerM2: posNum(p.tileInstallPerM2, DEFAULT_CRAFTSMAN_RATES.tileInstallPerM2),
      electricalPerPoint: posNum(p.electricalPerPoint, DEFAULT_CRAFTSMAN_RATES.electricalPerPoint),
      plumbingPerPoint: posNum(p.plumbingPerPoint, DEFAULT_CRAFTSMAN_RATES.plumbingPerPoint),
      furniturePerCabinet: posNum(
        p.furniturePerCabinet,
        DEFAULT_CRAFTSMAN_RATES.furniturePerCabinet,
      ),
      transportFlat: posNum(p.transportFlat, DEFAULT_CRAFTSMAN_RATES.transportFlat),
    };
  } catch {
    return DEFAULT_CRAFTSMAN_RATES;
  }
}

export function writeCraftsmanRates(next: CraftsmanRates): CraftsmanRates {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignoră
    }
    window.dispatchEvent(new Event(EVENT));
  }
  return next;
}

let cachedRaw: string | null = null;
let cachedRates: CraftsmanRates = DEFAULT_CRAFTSMAN_RATES;

function getClientRatesSnapshot(): CraftsmanRates {
  if (typeof window === 'undefined') return DEFAULT_CRAFTSMAN_RATES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedRates;
    cachedRaw = raw;
    cachedRates = readCraftsmanRates();
    return cachedRates;
  } catch {
    return DEFAULT_CRAFTSMAN_RATES;
  }
}

function subscribeRates(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

export function useCraftsmanRates(): CraftsmanRates {
  return useSyncExternalStore(
    subscribeRates,
    getClientRatesSnapshot,
    () => DEFAULT_CRAFTSMAN_RATES,
  );
}
