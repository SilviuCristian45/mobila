// Matematică pură pentru gizmo-ul 3D de translație (stil Unity: axe X/Y/Z și plan XZ).
// Fără DOM, fără WebGL: testabilă direct în Node cu Vitest.

export type GizmoHandle = 'x' | 'y' | 'z' | 'xz';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Ray3 {
  origin: Vec3;
  direction: Vec3;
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
