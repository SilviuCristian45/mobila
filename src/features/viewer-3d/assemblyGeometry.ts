// Conversie `CustomAssembly` → geometrii Three.js cu UV la scară reală (mm), direcția fibrei și materiale PBR.
// Strict în `src/features/viewer-3d/` (respectă regula depcruise `three-doar-in-viewer-3d`).
import * as THREE from 'three';
import {
  getFurnitureMaterialSpec,
  resolveLook,
  stableHash,
  type CustomAssembly,
  type GrainDirection,
  type SurfaceLook,
} from '@/domain';
import { assemblyToParts, type AssemblyRenderOptions, type AssemblyRenderPart } from '@/catalog';
import { getBuiltinMaterial } from '@/materials';

/** Construiește `SurfaceLook` complet (cu textură procedurală și PBR) pentru un material de mobilier. */
export function resolveAssemblyMaterialLook(
  materialId: string,
  grain: GrainDirection = 'length',
): SurfaceLook {
  const builtin = getBuiltinMaterial(materialId);
  if (builtin) {
    const base = resolveLook(builtin, {
      ...(grain === 'width' ? { textureRotationDeg: 90 } : {}),
    });
    if (grain === 'none' && base.texture?.pattern === 'plank') {
      return { ...base, texture: null, key: `${base.key}:nograin` };
    }
    return base;
  }

  const spec = getFurnitureMaterialSpec(materialId);
  const app = spec.appearance;
  const hasTex = app.pattern !== 'solid' && !(grain === 'none' && app.pattern === 'plank');
  const texture = hasTex
    ? {
        pattern: app.pattern as Exclude<typeof app.pattern, 'solid'>,
        groutColorHex: app.accentHex ?? '#6b533b',
        offsetPct: (app.pattern === 'plank' ? 33 : 0) as 0 | 33 | 50,
        toneVariation: app.toneVariation ?? 0.45,
        seed: app.seed ?? 77,
        pieceWidthMm: app.pattern === 'plank' ? 160 : 600,
        pieceHeightMm: app.pattern === 'plank' ? 1200 : 600,
        groutMm: 0,
        scale: 1,
        rotationDeg: grain === 'width' ? 90 : 0,
      }
    : null;

  const key = `cf${stableHash({
    id: spec.id,
    c: app.baseColorHex,
    r: app.roughness,
    m: app.metalness,
    o: app.opacity,
    g: grain,
    t: texture,
  })}`;

  return {
    key,
    finishId: spec.id,
    baseColorHex: app.baseColorHex,
    roughness: app.roughness,
    metalness: app.metalness,
    opacity: app.opacity,
    texture,
  };
}

/**
 * Creează o `BoxGeometry` centrată la origine cu UV-uri proporționale cu dimensiunile reale în metri,
 * orientând fibra (`grain`) de-a lungul laturii lungi (`length`) sau lățimii (`width`).
 */
export function createBoardBoxGeometry(
  size: readonly [number, number, number],
  grain: GrainDirection,
  topSlopeM = 0,
): THREE.BufferGeometry {
  const [sx, sy, sz] = size;
  const g = new THREE.BoxGeometry(sx, sy, sz);
  const uv = g.getAttribute('uv');
  const pos = g.getAttribute('position');
  const norm = g.getAttribute('normal');
  const scale = 1 / 1.2; // 1.2m per modul UV pentru fibrele de lemn/PAL
  const rot90 = grain === 'width';

  if (Math.abs(topSlopeM) > 1e-4) {
    const safeSlope = Math.max(-sy * 0.85, topSlopeM);
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 0 && pos.getX(i) > 0) {
        pos.setY(i, pos.getY(i) + safeSlope);
      }
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
  }

  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    let u = 0;
    let v = 0;
    if (nx > 0.5) {
      // Fețe laterale stânga/dreapta: Y (înălțime) × Z (adâncime)
      u = (sy >= sz ? y : z) * scale;
      v = (sy >= sz ? z : y) * scale;
    } else if (ny > 0.5) {
      // Fețe sus/jos (polițe, blaturi): X (lungime) × Z (adâncime)
      u = (sx >= sz ? x : z) * scale;
      v = (sx >= sz ? z : x) * scale;
    } else {
      // Fețe față/spate (uși, fronturi, spate): X × Y
      u = (sx >= sy ? x : y) * scale;
      v = (sx >= sy ? y : x) * scale;
    }
    if (rot90) uv.setXY(i, v, u);
    else uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return g;
}

/** Creează geometria locală (centrată în originea părții) pentru o primitivă dintr-un `CustomAssembly`. */
export function createAssemblyPartGeometry(part: AssemblyRenderPart): THREE.BufferGeometry {
  if (part.shape === 'cylinder') {
    const axis = part.axis ?? 'y';
    const r =
      axis === 'x'
        ? Math.max(part.size[1], part.size[2]) / 2
        : axis === 'z'
          ? Math.max(part.size[0], part.size[1]) / 2
          : Math.max(part.size[0], part.size[2]) / 2;
    const len = axis === 'x' ? part.size[0] : axis === 'z' ? part.size[2] : part.size[1];
    const g = new THREE.CylinderGeometry(r, r, len, 16);
    if (axis === 'x') g.rotateZ(Math.PI / 2);
    else if (axis === 'z') g.rotateX(Math.PI / 2);
    return g;
  }
  const g = createBoardBoxGeometry(part.size, part.grain, part.topSlopeM ?? 0);
  if (part.rotYRad) g.rotateY(part.rotYRad);
  return g;
}

export interface MergedAssemblyGeometry {
  geometry: THREE.BufferGeometry;
  looks: SurfaceLook[];
}

/**
 * Construiește o singură `BufferGeometry` cu grupe de materiale (cu UV și PBR real per placă)
 * pentru afișarea unui `CustomAssembly` în Scena 3D principală (`Viewer3D`) și la Export 3D.
 */
export function buildMergedAssemblyGeometry(
  assembly: CustomAssembly,
  opts: AssemblyRenderOptions = {},
): MergedAssemblyGeometry {
  const parts = assemblyToParts(assembly, opts);
  if (parts.length === 0) {
    const fallback = new THREE.BoxGeometry(
      assembly.size.widthMm / 1000,
      assembly.size.heightMm / 1000,
      assembly.size.depthMm / 1000,
    );
    fallback.translate(0, assembly.size.heightMm / 2000, 0);
    const look = resolveAssemblyMaterialLook(assembly.defaults.bodyMaterialId, 'none');
    fallback.addGroup(
      0,
      fallback.index ? fallback.index.count : (fallback.attributes.position?.count ?? 0),
      0,
    );
    return { geometry: fallback, looks: [look] };
  }

  // Grupăm părțile după cheia de SurfaceLook (minim de draw calls + materiale PBR identice partajate)
  const buckets = new Map<
    string,
    { look: SurfaceLook; pos: number[]; norm: number[]; uv: number[] }
  >();

  for (const part of parts) {
    const look = resolveAssemblyMaterialLook(part.materialId, part.grain);
    let bucket = buckets.get(look.key);
    if (!bucket) {
      bucket = { look, pos: [], norm: [], uv: [] };
      buckets.set(look.key, bucket);
    }

    const rawGeo = createAssemblyPartGeometry(part);
    const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
    geo.translate(part.center[0], part.center[1], part.center[2]);

    const pAttr = geo.getAttribute('position');
    const nAttr = geo.getAttribute('normal');
    const uAttr = geo.getAttribute('uv');
    for (let i = 0; i < pAttr.count; i++) {
      bucket.pos.push(pAttr.getX(i), pAttr.getY(i), pAttr.getZ(i));
      bucket.norm.push(nAttr.getX(i), nAttr.getY(i), nAttr.getZ(i));
      if (uAttr) bucket.uv.push(uAttr.getX(i), uAttr.getY(i));
      else bucket.uv.push(0, 0);
    }

    if (geo !== rawGeo) geo.dispose();
    rawGeo.dispose();
  }

  const allPos: number[] = [];
  const allNorm: number[] = [];
  const allUv: number[] = [];
  const looks: SurfaceLook[] = [];
  const groups: Array<{ start: number; count: number; materialIndex: number }> = [];

  let offset = 0;
  for (const bucket of buckets.values()) {
    const count = bucket.pos.length / 3;
    const matIdx = looks.length;
    looks.push(bucket.look);
    for (let i = 0; i < bucket.pos.length; i++) allPos.push(bucket.pos[i]!);
    for (let i = 0; i < bucket.norm.length; i++) allNorm.push(bucket.norm[i]!);
    for (let i = 0; i < bucket.uv.length; i++) allUv.push(bucket.uv[i]!);
    groups.push({ start: offset, count, materialIndex: matIdx });
    offset += count;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(allPos, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(allNorm, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(allUv, 2));
  for (const g of groups) merged.addGroup(g.start, g.count, g.materialIndex);
  merged.computeBoundingSphere();

  return { geometry: merged, looks };
}
