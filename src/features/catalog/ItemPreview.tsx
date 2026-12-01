'use client';

import { useMemo } from 'react';
import type { CatalogItem, CustomAssembly } from '@/domain';
import {
  assemblyToParts,
  buildParts,
  buildPreview,
  type Params,
  type Preview,
  type SlotLooks,
} from '@/catalog';

const PREVIEW_CACHE = new Map<string, Preview>();
const PREVIEW_CACHE_MAX = 300;

function cachedPreview(
  recipe: CatalogItem['recipe'],
  widthMm: number,
  heightMm: number,
  depthMm: number,
  p: Params,
  colorHex: string,
  slots?: SlotLooks,
): Preview {
  const key = JSON.stringify([recipe, widthMm, heightMm, depthMm, p, colorHex, slots ?? null]);
  const hit = PREVIEW_CACHE.get(key);
  if (hit) return hit;
  const { parts } = buildParts(recipe, [widthMm / 1000, heightMm / 1000, depthMm / 1000], p);
  const built = buildPreview(parts, colorHex, 100, slots);
  if (PREVIEW_CACHE.size >= PREVIEW_CACHE_MAX) PREVIEW_CACHE.clear();
  PREVIEW_CACHE.set(key, built);
  return built;
}

/**
 * Miniatură izometrică (SVG) a unui obiect, generată din aceeași rețetă ca scena 3D. Nu folosește WebGL, deci o listă cu
 * zeci de miniaturi nu consumă contexte grafice.
 */
export function ItemPreview({
  item,
  size,
  params,
  colorHex,
  slots,
  customAssembly,
  px = 72,
}: {
  item: Pick<CatalogItem, 'recipe' | 'defaultSize' | 'defaultColorHex' | 'paramSpecs' | 'name'>;
  size?: { widthMm: number; depthMm: number; heightMm: number };
  params?: Params;
  colorHex?: string;
  /** Finisajele zonelor (din materialele aplicate), ca previzualizarea să le arate. */
  slots?: SlotLooks;
  customAssembly?: CustomAssembly;
  px?: number;
}) {
  const s = size ?? item.defaultSize;
  const preview = useMemo(() => {
    if (customAssembly && customAssembly.parts.length > 0) {
      const parts = assemblyToParts(customAssembly);
      return buildPreview(parts, colorHex ?? item.defaultColorHex ?? '#bbbbbb', 100, slots);
    }
    const p: Params =
      params ?? Object.fromEntries(Object.entries(item.paramSpecs).map(([k, v]) => [k, v.default]));
    return cachedPreview(
      item.recipe,
      s.widthMm,
      s.heightMm,
      s.depthMm,
      p,
      colorHex ?? item.defaultColorHex ?? '#bbbbbb',
      slots,
    );
  }, [item, s.widthMm, s.heightMm, s.depthMm, params, colorHex, slots, customAssembly]);
  return (
    <svg
      viewBox={preview.viewBox}
      width={px}
      height={px}
      role="img"
      aria-label={`Previzualizare: ${item.name.ro}`}
      data-testid="item-preview"
      data-polygons={preview.polygons.length}
    >
      {preview.polygons.map((p, i) => (
        <polygon
          key={i}
          points={p.points}
          fill={p.fill}
          fillOpacity={p.opacity}
          stroke={p.fill}
          strokeOpacity={p.opacity}
          strokeWidth={0.4}
        />
      ))}
    </svg>
  );
}
