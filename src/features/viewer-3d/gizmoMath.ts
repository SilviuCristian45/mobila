// Matematică pură pentru gizmo-ul 3D de translație și scalare (stil Unity: axe X/Y/Z, plan XZ, scalare uniformă).
// Fără DOM, fără WebGL: testabilă direct în Node cu Vitest.

export type GizmoMode = 'move' | 'scale';
export type GizmoHandle = 'x' | 'y' | 'z' | 'xz' | 'uniform';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Ray3 {
  origin: Vec3;
  direction: Vec3;
}

export interface SizeMm {
  widthMm: number;
  depthMm: number;
  heightMm: number;
}

export interface SizeLimitsMm {
  widthMm: { min: number; max: number };
  depthMm: { min: number; max: number };
  heightMm: { min: number; max: number };
}

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};

export function axisVector(axis: 'x' | 'y' | 'z'): Vec3 {
  if (axis === 'x') return { x: 1, y: 0, z: 0 };
  if (axis === 'y') return { x: 0, y: 1, z: 0 };
  return { x: 0, y: 0, z: 1 };
}

/** Versorul axei locale a unui obiect rotit în jurul axei Y cu `rotationY` (radiani, convenția Three.js). */
export function rotatedAxisVector(axis: 'x' | 'y' | 'z', rotationY: number): Vec3 {
  if (axis === 'y' || Math.abs(rotationY) < 1e-6) return axisVector(axis);
  const c = Math.cos(rotationY);
  const s = Math.sin(rotationY);
  if (axis === 'x') return { x: c, y: 0, z: -s };
  return { x: s, y: 0, z: c };
}

/**
 * Calculează parametrul scalar `t` (metri) al celui mai apropiat punct de pe dreapta `anchor + t * axisDir`
 * față de raza camerei `ray`. Funcționează stabil indiferent de unghiul de privire (cu gardă la raze aproape paralele).
 */
export function projectRayToAxis(ray: Ray3, anchor: Vec3, axisDir: Vec3): number | null {
  const u = norm(axisDir);
  const v = norm(ray.direction);
  const w0 = sub(anchor, ray.origin);
  const b = dot(u, v);
  const denom = 1 - b * b;
  if (denom < 1e-4) return null; // raza e aproape paralelă cu axa
  const d = dot(u, w0);
  const e = dot(v, w0);
  const t = (b * e - d) / denom;
  return Number.isFinite(t) ? t : null;
}

/** Intersectează raza camerei cu planul orizontal `Y = planeY` (pentru mutarea liberă în plan XZ). */
export function projectRayToHorizontalPlane(
  ray: Ray3,
  planeY: number,
): { x: number; z: number } | null {
  if (Math.abs(ray.direction.y) < 1e-4) return null;
  const s = (planeY - ray.origin.y) / ray.direction.y;
  if (!Number.isFinite(s) || s < 0) return null;
  return {
    x: ray.origin.x + ray.direction.x * s,
    z: ray.origin.z + ray.direction.z * s,
  };
}

/** Rotunjește o deplasare (mm) la pasul dat (ex. 10 mm, 50 mm sau 1 mm cu Shift). */
export function snapDeltaMm(rawMm: number, stepMm: number): number {
  const step = Math.max(1, Math.round(stepMm));
  return Math.round(rawMm / step) * step;
}

/**
 * Calculează deplasarea în milimetri întregi (X, Y, Z) din delta în metri, aplicând pasul de snap
 * și opțional restricția `allowY` (pentru obiecte montate pe podea).
 */
export function quantizeGizmoDeltaMm(
  deltaMeters: Vec3,
  opts: { snapStepMm: number; allowY: boolean; minYDeltaMm?: number },
): { dx: number; dy: number; dz: number } {
  const dx = snapDeltaMm(deltaMeters.x * 1000, opts.snapStepMm);
  const dz = snapDeltaMm(deltaMeters.z * 1000, opts.snapStepMm);
  let dy = opts.allowY ? snapDeltaMm(deltaMeters.y * 1000, opts.snapStepMm) : 0;
  if (opts.allowY && opts.minYDeltaMm !== undefined && dy < opts.minYDeltaMm) {
    dy = opts.minYDeltaMm;
  }
  return { dx, dy, dz };
}

const clampInt = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, Math.round(v)));

export interface QuantizedScaleResult {
  size: SizeMm;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

/**
 * Calculează noile dimensiuni întregi (mm) și factorii vizuali de scalare 3D din tragerea unui mâner de Scale:
 * - `x` (Roșu) → lățime (`widthMm`), simetric din centru (`× 2`)
 * - `z` (Albastru) → adâncime (`depthMm`), simetric din centru (`× 2`)
 * - `y` (Verde) → înălțime (`heightMm`), crește în sus de la bază (`× 1`)
 * - `uniform` (Cub central) → scalare proporțională pe toate 3 axele
 */
export function quantizeGizmoScaleMm(
  startSize: SizeMm,
  deltaMeters: Vec3,
  handle: GizmoHandle,
  opts: { snapStepMm: number; limits?: SizeLimitsMm },
): QuantizedScaleResult {
  const step = Math.max(1, Math.round(opts.snapStepMm));
  const lim = opts.limits ?? {
    widthMm: { min: 50, max: 30_000 },
    depthMm: { min: 50, max: 30_000 },
    heightMm: { min: 50, max: 15_000 },
  };

  let widthMm = startSize.widthMm;
  let depthMm = startSize.depthMm;
  let heightMm = startSize.heightMm;

  if (handle === 'uniform') {
    // `deltaMeters.x` poartă factorul relativ de scalare (ex. +0.25 => +25%, -0.2 => -20%)
    const factor = Math.max(0.1, Math.min(5, 1 + deltaMeters.x));
    widthMm = clampInt(
      snapDeltaMm(startSize.widthMm * factor, step),
      lim.widthMm.min,
      lim.widthMm.max,
    );
    depthMm = clampInt(
      snapDeltaMm(startSize.depthMm * factor, step),
      lim.depthMm.min,
      lim.depthMm.max,
    );
    heightMm = clampInt(
      snapDeltaMm(startSize.heightMm * factor, step),
      lim.heightMm.min,
      lim.heightMm.max,
    );
  } else if (handle === 'x') {
    widthMm = clampInt(
      startSize.widthMm + snapDeltaMm(deltaMeters.x * 2000, step),
      lim.widthMm.min,
      lim.widthMm.max,
    );
  } else if (handle === 'z') {
    depthMm = clampInt(
      startSize.depthMm + snapDeltaMm(deltaMeters.z * 2000, step),
      lim.depthMm.min,
      lim.depthMm.max,
    );
  } else if (handle === 'y') {
    heightMm = clampInt(
      startSize.heightMm + snapDeltaMm(deltaMeters.y * 1000, step),
      lim.heightMm.min,
      lim.heightMm.max,
    );
  }

  return {
    size: { widthMm, depthMm, heightMm },
    scaleX: widthMm / Math.max(1, startSize.widthMm),
    scaleY: heightMm / Math.max(1, startSize.heightMm),
    scaleZ: depthMm / Math.max(1, startSize.depthMm),
  };
}
