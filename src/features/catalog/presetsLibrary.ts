// Bibliotecă de preseturi reutilizabile de obiecte (salvate local în browser, reutilizabile între proiecte).
import type { PlacedObject } from '@/domain';

export interface SavedPresetItem {
  catalogItemId: string;
  dx: number;
  dy: number;
  elevationMm: number;
  rotationDeg: number;
  size: { widthMm: number; depthMm: number; heightMm: number };
  params: Record<string, number | string | boolean>;
  colorHex?: string;
  name?: string;
}

export interface SavedObjectPreset {
  id: string;
  name: string;
  createdAt: string;
  items: SavedPresetItem[];
}

const STORAGE_KEY = 'rc:object-presets:v1';

export function loadSavedPresets(): SavedObjectPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is SavedObjectPreset =>
        p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.items),
    );
  } catch {
    return [];
  }
}

export function persistSavedPresets(list: readonly SavedObjectPreset[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    /* stocare indisponibilă */
  }
}

export function buildPresetFromObjects(
  name: string,
  objects: readonly PlacedObject[],
  id: string,
): SavedObjectPreset {
  const cx =
    objects.length > 0
      ? Math.round(objects.reduce((s, o) => s + o.position.x, 0) / objects.length)
      : 0;
  const cy =
    objects.length > 0
      ? Math.round(objects.reduce((s, o) => s + o.position.y, 0) / objects.length)
      : 0;

  return {
    id,
    name: name.trim() || 'Preset obiecte',
    createdAt: new Date().toISOString(),
    items: objects.map((o) => ({
      catalogItemId: o.catalogItemId,
      dx: o.position.x - cx,
      dy: o.position.y - cy,
      elevationMm: o.elevationMm,
      rotationDeg: o.rotationDeg,
      size: { ...o.size },
      params: { ...o.params },
      ...(o.colorHex ? { colorHex: o.colorHex } : {}),
      ...(o.name ? { name: o.name } : {}),
    })),
  };
}

export function savePresetToStorage(preset: SavedObjectPreset): SavedObjectPreset[] {
  const next = [preset, ...loadSavedPresets().filter((p) => p.id !== preset.id)].slice(0, 30);
  persistSavedPresets(next);
  return next;
}

export function deletePresetFromStorage(presetId: string): SavedObjectPreset[] {
  const next = loadSavedPresets().filter((p) => p.id !== presetId);
  persistSavedPresets(next);
  return next;
}
