// Utilitare modulare comune pentru generarea procedurală a elementelor arhitecturale exterioare (uși, geamuri, acoperișuri).
// Toate funcțiile lucrează în coordonate de colț (metri): (0,0,0) = stânga-spate-jos, (w,h,d) = dreapta-față-sus.
import type { Builder, ColorRole, Params, Part, Size3 } from '../parts';

export interface ArchRecipe {
  id: string;
  version: number;
  build: (size: Size3, params: Params) => Part[];
}

export const num = (p: Params, k: string, d: number): number => {
  const v = p[k];
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
};
export const int = (p: Params, k: string, d: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, Math.round(num(p, k, d))));
export const str = (p: Params, k: string, d: string): string => {
  const v = p[k];
  return typeof v === 'string' ? v : d;
};
export const bool = (p: Params, k: string, d: boolean): boolean => {
  const v = p[k];
  return typeof v === 'boolean' ? v : d;
};
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Ramă perimetrală (stâlpi stânga/dreapta + traversă sus, opțional jos) în banda z0..z1. */
export function perimeterFrame(
  b: Builder,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  fw: number,
  color: ColorRole,
  bottom = true,
): void {
  const t = Math.min(fw, (x1 - x0) * 0.45, (y1 - y0) * 0.45);
  if (t <= 1e-4) return;
  b.box(x0, y0, z0, x0 + t, y1, z1, color);
  b.box(x1 - t, y0, z0, x1, y1, z1, color);
  b.box(x0 + t, y1 - t, z0, x1 - t, y1, z1, color);
  if (bottom) b.box(x0 + t, y0, z0, x1 - t, y0 + t, z1, color);
}

/** Mâner bară vertical lung metalic cu 2 console de prindere (pe fața din față și/sau din spate). */
export function pullBarHandle(
  b: Builder,
  xCenter: number,
  y0: number,
  y1: number,
  leafZ0: number,
  leafZ1: number,
  maxD: number,
  opts: { radius?: number; bothSides?: boolean } = {},
): void {
  const h = y1 - y0;
  if (h <= 0.12) return;
  const r = Math.min(opts.radius ?? 0.014, h * 0.05);
  const standOffFront = Math.min(0.042, Math.max(0.01, maxD - leafZ1 - r * 2));
  const standOffBack = Math.min(0.042, Math.max(0.01, leafZ0 - r * 2));
  const pinH = Math.min(0.024, h * 0.08);
  const inset = Math.min(0.1, h * 0.14);

  // fața exterioară (+Z)
  if (leafZ1 + r * 2 < maxD - 1e-4) {
    const bz0 = Math.min(maxD - r * 2, leafZ1 + standOffFront);
    const bz1 = Math.min(maxD, bz0 + r * 2);
    b.cyl(xCenter - r, y0, bz0, xCenter + r, y1, bz1, 'metal', { axis: 'y' });
    b.box(
      xCenter - r * 0.85,
      y0 + inset,
      leafZ1,
      xCenter + r * 0.85,
      y0 + inset + pinH,
      bz0,
      'metal',
    );
    b.box(
      xCenter - r * 0.85,
      y1 - inset - pinH,
      leafZ1,
      xCenter + r * 0.85,
      y1 - inset,
      bz0,
      'metal',
    );
  }

  // fața interioară (-Z)
  if (opts.bothSides !== false && leafZ0 - r * 2 > 1e-4) {
    const bz1 = Math.max(r * 2, leafZ0 - standOffBack);
    const bz0 = Math.max(0, bz1 - r * 2);
    b.cyl(xCenter - r, y0, bz0, xCenter + r, y1, bz1, 'metal', { axis: 'y' });
    b.box(
      xCenter - r * 0.85,
      y0 + inset,
      bz1,
      xCenter + r * 0.85,
      y0 + inset + pinH,
      leafZ0,
      'metal',
    );
    b.box(
      xCenter - r * 0.85,
      y1 - inset - pinH,
      bz1,
      xCenter + r * 0.85,
      y1 - inset,
      leafZ0,
      'metal',
    );
  }
}

/** Mâner mic de fereastră (rozetă + clapetă verticală metalică). */
export function windowHandle(
  b: Builder,
  x: number,
  yMid: number,
  zFace: number,
  maxD: number,
): void {
  const prot = Math.min(0.032, maxD - zFace);
  if (prot <= 0.004) return;
  b.box(x - 0.01, yMid - 0.035, zFace, x + 0.01, yMid + 0.035, zFace + prot * 0.45, 'metal');
  b.box(
    x - 0.008,
    yMid - 0.09,
    zFace + prot * 0.45,
    x + 0.008,
    yMid + 0.015,
    zFace + prot,
    'metal',
  );
}

/** Panou în relief cu ramă de umbră și oglindă centrală ieșită (pentru uși tradiționale/rustice). */
export function raisedPanel(
  b: Builder,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  zBase: number,
  zFront: number,
  mainColor: ColorRole,
  bevelColor: ColorRole,
): void {
  const pw = x1 - x0;
  const ph = y1 - y0;
  const depth = zFront - zBase;
  if (pw <= 0.06 || ph <= 0.06 || depth <= 0.002) return;
  const trim = Math.min(0.022, pw * 0.14, ph * 0.12);
  const step = Math.min(0.035, pw * 0.2, ph * 0.16);
  // chenar exterior adâncit (umbră)
  perimeterFrame(b, x0, x1, y0, y1, zBase, zBase + depth * 0.55, trim, bevelColor, true);
  // treaptă intermediară
  b.box(x0 + trim, y0 + trim, zBase, x1 - trim, y1 - trim, zBase + depth * 0.6, mainColor);
  // oglindă centrală în relief
  if (pw > step * 2.4 && ph > step * 2.4) {
    b.box(x0 + step, y0 + step, zBase + depth * 0.6, x1 - step, y1 - step, zFront, mainColor);
  }
}
