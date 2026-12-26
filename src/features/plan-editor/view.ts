// Matematica vizualizării planului (pură): spațiul lume (mm, Y în jos) ↔ spațiul ecran (px) — ARCHITECTURE §5.2.
//   ecran = lume × zoom + pan        lume = (ecran − pan) / zoom
import type { Pt } from '@/domain';

export interface View {
  /** px per mm. */
  zoom: number;
  panX: number;
  panY: number;
}
export interface Size {
  w: number;
  h: number;
}

export const MIN_ZOOM = 0.004;
export const MAX_ZOOM = 2;
export const ZOOM_STEP = 1.25;

export const clampZoom = (z: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

export const toWorld = (v: View, sx: number, sy: number): Pt => ({
  x: (sx - v.panX) / v.zoom,
  y: (sy - v.panY) / v.zoom,
});
export const toScreen = (v: View, p: Pt): Pt => ({
  x: p.x * v.zoom + v.panX,
  y: p.y * v.zoom + v.panY,
});

/** Zoom în jurul unui punct de pe ecran (punctul rămâne sub cursor). */
export function zoomAt(v: View, factor: number, sx: number, sy: number): View {
  const zoom = clampZoom(v.zoom * factor);
  const k = zoom / v.zoom;
  return { zoom, panX: sx - (sx - v.panX) * k, panY: sy - (sy - v.panY) * k };
}

/** Vizualizarea care cuprinde toate punctele, centrată; fără puncte: origine lângă colțul stânga-sus, 0,1 px/mm (primul perete/prima cameră apar în câmp fără salt). */
export function fitView(points: readonly Pt[], size: Size, marginPx = 56): View {
  if (points.length === 0) return { zoom: 0.1, panX: marginPx, panY: marginPx };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(maxX - minX, 1000);
  const spanY = Math.max(maxY - minY, 1000);
  const zoom = clampZoom(
    Math.min((size.w - 2 * marginPx) / spanX, (size.h - 2 * marginPx) / spanY),
  );
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return { zoom, panX: size.w / 2 - cx * zoom, panY: size.h / 2 - cy * zoom };
}

export const snapToGrid = (p: Pt, gridMm: number): Pt => ({
  x: Math.round(p.x / gridMm) * gridMm,
  y: Math.round(p.y / gridMm) * gridMm,
});

/**
 * Constrânge un punct pe orizontală (0°) sau verticală (90°) față de `from`:
 * - `strict = true`: blochează întotdeauna pe axa dominantă (Mod Orto / Shift).
 * - `strict = false`: snap magnetic discret dacă unghiul față de 0°/90° este ≤ `magnetDeg`.
 */
export function constrainOrtho(
  from: Pt,
  to: Pt,
  strict: boolean,
  magnetDeg = 6,
): { pt: Pt; axis: 'h' | 'v' | null } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return { pt: to, axis: null };
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  if (strict) {
    return adx >= ady
      ? { pt: { x: to.x, y: from.y }, axis: 'h' }
      : { pt: { x: from.x, y: to.y }, axis: 'v' };
  }
  if (magnetDeg <= 0) return { pt: to, axis: null };
  const rad = (magnetDeg * Math.PI) / 180;
  const angleToAxis = Math.atan2(Math.min(adx, ady), Math.max(adx, ady));
  if (angleToAxis <= rad) {
    return adx >= ady
      ? { pt: { x: to.x, y: from.y }, axis: 'h' }
      : { pt: { x: from.x, y: to.y }, axis: 'v' };
  }
  return { pt: to, axis: null };
}

export interface NodeSnapGuide {
  from: Pt;
  to: Pt;
  kind: 'wall' | 'align';
}

export interface SnapNodeOptions {
  /** Poziția brută a cursorului în lume (mm). */
  raw: Pt;
  /** Poziția rotunjită la grilă (mm). */
  gridPt: Pt;
  /** Poziția inițială a nodului tras (mm). */
  orig?: Pt | null;
  /** Nodurile legate direct prin pereți de nodul tras (prioritate maximă: aliniază pereții la 0°/90°). */
  connected: readonly Pt[];
  /** Celelalte noduri de pe același nivel, nelegate direct (pentru lipire nod-la-nod și aliniere secundară). */
  others: readonly Pt[];
  /** Raza de lipire directă pe un alt nod existent (mm). */
  nodeSnapRadiusMm: number;
  /** Toleranța de aliniere pe axele X/Y ale nodurilor conectate (mm). */
  axisSnapTolMm: number;
  /** Toleranța de aliniere pe axele X/Y ale celorlalte noduri de pe nivel (mm). */
  otherAxisSnapTolMm: number;
  /** Shift apăsat: constrânge strict la 0°/90°. */
  strictOrtho: boolean;
  /** Alt apăsat: dezactivează orice aliniere/lipire (poziționare liberă la mm). */
  freehand: boolean;
}

/**
 * Calculează poziția propusă a unui nod în timpul tragerii și ghidajele vizuale de aliniere:
 * - cu Alt (`freehand`): mișcare liberă la mm, fără snap;
 * - lângă un alt nod neconectat: lipire directă (weld / închidere colț);
 * - aliniere magnetică independentă pe X și Y cu nodurile conectate (pereți perfect drepți la 0°/90°)
 *   și, secundar, cu alte noduri de pe același nivel;
 * - cu Shift (`strictOrtho`): blochează strict pe orizontală/verticală (față de nodul conectat sau poziția inițială).
 */
export function snapNodePosition(opts: SnapNodeOptions): {
  pt: Pt;
  guides: NodeSnapGuide[];
} {
  const {
    raw,
    gridPt,
    orig,
    connected,
    others,
    nodeSnapRadiusMm,
    axisSnapTolMm,
    otherAxisSnapTolMm,
    strictOrtho,
    freehand,
  } = opts;

  if (freehand) {
    return { pt: { x: Math.round(raw.x), y: Math.round(raw.y) }, guides: [] };
  }

  // 1. Lipire magnetică directă pe un alt nod neconectat de pe același nivel (unire / închidere colțuri)
  const near = nearestNode(others, raw, nodeSnapRadiusMm);
  if (near) {
    return { pt: { x: near.x, y: near.y }, guides: [] };
  }

  const findAxisSnap = (
    coord: number,
    axis: 'x' | 'y',
    allowConnected: boolean,
  ): { value: number; ref: Pt; kind: 'wall' | 'align' } | null => {
    if (allowConnected && axisSnapTolMm > 0) {
      let bestDist = axisSnapTolMm;
      let bestRef: Pt | null = null;
      for (const c of connected) {
        const d = Math.abs(coord - c[axis]);
        if (d <= bestDist) {
          bestDist = d;
          bestRef = c;
        }
      }
      if (bestRef) return { value: bestRef[axis], ref: bestRef, kind: 'wall' };
    }
    if (otherAxisSnapTolMm > 0) {
      let bestDist = otherAxisSnapTolMm;
      let bestRef: Pt | null = null;
      for (const o of others) {
        const d = Math.abs(coord - o[axis]);
        if (d <= bestDist) {
          bestDist = d;
          bestRef = o;
        }
      }
      if (bestRef) return { value: bestRef[axis], ref: bestRef, kind: 'align' };
    }
    return null;
  };

  let pt: Pt = { x: gridPt.x, y: gridPt.y };
  let xSnap: { ref: Pt; kind: 'wall' | 'align' } | null = null;
  let ySnap: { ref: Pt; kind: 'wall' | 'align' } | null = null;

  if (strictOrtho && connected.length === 1) {
    // Un singur perete legat + Shift: blochează strict peretele la 0° sau 90° și permite alinierea capătului pe axa liberă
    const c = connected[0]!;
    const res = constrainOrtho(c, pt, true);
    pt = res.pt;
    if (res.axis === 'h') {
      ySnap = { ref: c, kind: 'wall' };
      const xs = findAxisSnap(raw.x, 'x', false);
      if (xs) {
        pt = { x: xs.value, y: pt.y };
        xSnap = { ref: xs.ref, kind: xs.kind };
      }
    } else if (res.axis === 'v') {
      xSnap = { ref: c, kind: 'wall' };
      const ys = findAxisSnap(raw.y, 'y', false);
      if (ys) {
        pt = { x: pt.x, y: ys.value };
        ySnap = { ref: ys.ref, kind: ys.kind };
      }
    }
  } else {
    // Aliniere magnetică independentă pe X și Y cu nodurile conectate (0°/90°) și alte noduri
    const xs = findAxisSnap(raw.x, 'x', true);
    if (xs) {
      pt = { x: xs.value, y: pt.y };
      xSnap = { ref: xs.ref, kind: xs.kind };
    }
    const ys = findAxisSnap(raw.y, 'y', true);
    if (ys) {
      pt = { x: pt.x, y: ys.value };
      ySnap = { ref: ys.ref, kind: ys.kind };
    }

    // Cu Shift pe un colț cu ≥2 pereți, dacă niciuna dintre axe nu s-a lipit de un perete conectat,
    // constrângem mișcarea strict ortogonal față de poziția inițială
    if (strictOrtho && orig && !xSnap && !ySnap) {
      const res = constrainOrtho(orig, pt, true);
      pt = res.pt;
    }
  }

  // Dacă poziția finală (ex. după snap la grilă sau Shift) aliniază exact un perete conectat, afișăm ghidajul
  if (!xSnap) {
    const exactX = connected.find((c) => c.x === pt.x && c.y !== pt.y);
    if (exactX) xSnap = { ref: exactX, kind: 'wall' };
  }
  if (!ySnap) {
    const exactY = connected.find((c) => c.y === pt.y && c.x !== pt.x);
    if (exactY) ySnap = { ref: exactY, kind: 'wall' };
  }

  const guides: NodeSnapGuide[] = [];
  const pad = 200;
  if (xSnap) {
    guides.push({
      from: { x: pt.x, y: Math.min(pt.y, xSnap.ref.y) - pad },
      to: { x: pt.x, y: Math.max(pt.y, xSnap.ref.y) + pad },
      kind: xSnap.kind,
    });
  }
  if (ySnap) {
    guides.push({
      from: { x: Math.min(pt.x, ySnap.ref.x) - pad, y: pt.y },
      to: { x: Math.max(pt.x, ySnap.ref.x) + pad, y: pt.y },
      kind: ySnap.kind,
    });
  }
  return { pt, guides };
}

/** Cel mai apropiat nod aflat la cel mult `radiusMm` de `p`. */
export function nearestNode<T extends Pt>(nodes: readonly T[], p: Pt, radiusMm: number): T | null {
  let best: T | null = null;
  let bestD = radiusMm;
  for (const n of nodes) {
    const d = Math.hypot(n.x - p.x, n.y - p.y);
    if (d <= bestD) {
      best = n;
      bestD = d;
    }
  }
  return best;
}

/** Unghiul unui text de-a lungul unui segment, mereu citibil (fără text cu capul în jos), în grade. */
export function readableAngleDeg(a: Pt, b: Pt): number {
  let deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  if (deg > 90) deg -= 180;
  else if (deg <= -90) deg += 180;
  return deg;
}

/** Centrul de greutate al unui poligon simplu (pentru etichete); media vârfurilor dacă aria e 0. */
export function polygonCentroid(poly: readonly Pt[]): Pt {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const f = p.x * q.y - q.x * p.y;
    a += f;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  if (Math.abs(a) < 1e-9) {
    const n = Math.max(poly.length, 1);
    return {
      x: poly.reduce((s, p) => s + p.x, 0) / n,
      y: poly.reduce((s, p) => s + p.y, 0) / n,
    };
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}
