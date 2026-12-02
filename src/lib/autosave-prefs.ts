// Preferințe locale per proiect pentru salvarea automată (Autosave ON/OFF + interval).
export const AUTOSAVE_INTERVALS: ReadonlyArray<{ ms: number; label: string; short: string }> = [
  { ms: 800, label: 'Instant (0,8s)', short: '0,8s' },
  { ms: 5000, label: 'Rapid (5s)', short: '5s' },
  { ms: 30000, label: 'La 30 secunde', short: '30s' },
  { ms: 60000, label: 'La 1 minut', short: '1m' },
];

export interface AutosavePrefs {
  enabled: boolean;
  intervalMs: number;
}

export const DEFAULT_AUTOSAVE_PREFS: AutosavePrefs = {
  enabled: true,
  intervalMs: 800,
};

const VALID_INTERVALS = new Set(AUTOSAVE_INTERVALS.map((i) => i.ms));
const keyFor = (projectId: string) => `rc:autosave:${projectId}`;

export function readAutosavePrefs(projectId: string): AutosavePrefs {
  if (typeof window === 'undefined' || !projectId) return DEFAULT_AUTOSAVE_PREFS;
  try {
    const raw = window.localStorage.getItem(keyFor(projectId));
    if (!raw) return DEFAULT_AUTOSAVE_PREFS;
    const parsed = JSON.parse(raw) as Partial<AutosavePrefs>;
    const enabled = typeof parsed.enabled === 'boolean' ? parsed.enabled : true;
    const intervalMs =
      typeof parsed.intervalMs === 'number' && VALID_INTERVALS.has(parsed.intervalMs)
        ? parsed.intervalMs
        : DEFAULT_AUTOSAVE_PREFS.intervalMs;
    return { enabled, intervalMs };
  } catch {
    return DEFAULT_AUTOSAVE_PREFS;
  }
}

export function writeAutosavePrefs(projectId: string, prefs: AutosavePrefs): void {
  if (typeof window === 'undefined' || !projectId) return;
  try {
    window.localStorage.setItem(keyFor(projectId), JSON.stringify(prefs));
  } catch {
    // ignoră quota / private mode
  }
}
