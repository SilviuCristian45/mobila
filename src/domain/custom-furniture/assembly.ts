// Motor pur de construcție liberă tip Puzzle (placă cu placă & modul cu modul) pentru mobilă la comandă.
// 100% pur: fără React, Three, DOM sau Node. Toate coordonatele și dimensiunile sunt în milimetri întregi.
import type {
  CustomAssembly,
  CustomAssemblyDefaults,
  CustomAssemblyPart,
  CustomPartEdges,
  CustomPartKind,
  CustomPartRole,
  EdgeBandThickness,
  GrainDirection,
} from '../schema';
import type { ObjectParams, ObjectSize } from '../objects';
import {
  DEFAULT_BACK_MATERIAL_ID,
  DEFAULT_BODY_MATERIAL_ID,
  DEFAULT_FRONT_MATERIAL_ID,
  DEFAULT_HARDWARE_MATERIAL_ID,
  DEFAULT_TOP_MATERIAL_ID,
  getFurnitureMaterialSpec,
} from './materials';

export const MIN_BOARD_MM = 50;
export const MAX_BOARD_MM = 6000;
export const ASSEMBLY_SNAP_THRESHOLD_MM = 24;

export interface AssemblyBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface AssemblySnapGuide {
  axis: 'x' | 'y' | 'z';
  coordMm: number;
  kind: 'face' | 'center' | 'third' | 'bound';
  targetPartId?: string;
}

export interface AssemblySnapResult {
  part: CustomAssemblyPart;
  snappedAxes: { x?: boolean; y?: boolean; z?: boolean };
  guides: AssemblySnapGuide[];
}

export interface InteriorCell {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  widthMm: number;
  heightMm: number;
  depthMm: number;
}

export interface CollisionPair {
  idA: string;
  idB: string;
  nameA: string;
  nameB: string;
  overlapMm: { x: number; y: number; z: number };
}

export const PART_KIND_LABELS: Readonly<Record<CustomPartKind, string>> = {
  horizontal: 'Placă orizontală (Poliță / Capac / Blat)',
  vertical: 'Placă verticală (Lateral / Montant)',
  back: 'Panou spate (PFL / HDF)',
  door_left: 'Ușă batantă stânga',
  door_right: 'Ușă batantă dreapta',
  door_double: 'Ușă dublă (2 foi)',
  door_sliding: 'Ușă culisantă',
  door_glass: 'Ușă cu ramă și sticlă / oglindă',
  drawer: 'Sertar complet',
  rod: 'Bară haine',
  leg: 'Picioare reglabile / Cadru metalic',
  handle: 'Mâner / Profil Gola',
  filler: 'Fâșie compensare (Blindă / Filler)',
};

export const ROLE_LABELS: Readonly<Record<CustomPartRole, string>> = {
  body: 'Carcasă',
  front: 'Fronturi',
  top: 'Blat',
  back: 'Spate',
  hardware: 'Feronerie',
};

const clampInt = (v: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, Math.round(v)));

export function createDefaultAssemblyDefaults(
  partial: Partial<CustomAssemblyDefaults> = {},
): CustomAssemblyDefaults {
  return {
    bodyMaterialId: DEFAULT_BODY_MATERIAL_ID,
    frontMaterialId: DEFAULT_FRONT_MATERIAL_ID,
    topMaterialId: DEFAULT_TOP_MATERIAL_ID,
    backMaterialId: DEFAULT_BACK_MATERIAL_ID,
    hardwareMaterialId: DEFAULT_HARDWARE_MATERIAL_ID,
    defaultThicknessMm: 18,
    frontGapMm: 3,
    ...partial,
  };
}

/** Rezolvă materialId efectiv al unei piese (override propriu sau implicit pe categorie/rol). */
export function resolvePartMaterialId(
  assembly: CustomAssembly,
  part: Pick<CustomAssemblyPart, 'role' | 'materialId'>,
): string {
  if (part.materialId) return part.materialId;
  switch (part.role) {
    case 'body':
      return assembly.defaults.bodyMaterialId;
    case 'front':
      return assembly.defaults.frontMaterialId;
    case 'top':
      return assembly.defaults.topMaterialId;
    case 'back':
      return assembly.defaults.backMaterialId;
    case 'hardware':
      return assembly.defaults.hardwareMaterialId;
  }
}

export function isFrontPart(kind: CustomPartKind): boolean {
  return (
    kind === 'door_left' ||
    kind === 'door_right' ||
    kind === 'door_double' ||
    kind === 'door_sliding' ||
    kind === 'door_glass' ||
    kind === 'handle'
  );
}

/** Presetări automate inteligente de cant ABS per muchie în funcție de tipul piesei. */
export function defaultEdgesForKind(kind: CustomPartKind, role: CustomPartRole): CustomPartEdges {
  const none: CustomPartEdges = { front: 'none', back: 'none', left: 'none', right: 'none' };
  if (kind === 'back' || kind === 'rod' || kind === 'leg' || kind === 'handle') return none;
  if (
    kind === 'door_left' ||
    kind === 'door_right' ||
    kind === 'door_double' ||
    kind === 'door_sliding' ||
    kind === 'door_glass' ||
    kind === 'drawer'
  ) {
    return { front: '2', back: '2', left: '2', right: '2' };
  }
  if (role === 'top') {
    return { front: '2', back: '0.4', left: '2', right: '2' };
  }
  if (kind === 'vertical') {
    return { front: '2', back: 'none', left: '0.4', right: '0.4' };
  }
  if (kind === 'filler') {
    return { front: '2', back: 'none', left: '2', right: '2' };
  }
  // horizontal (poliță / capac / fund)
  return { front: '2', back: 'none', left: 'none', right: 'none' };
}

export function edgePreset(
  preset: 'none' | 'front_only' | 'front_sides' | 'all_04' | 'all_2',
): CustomPartEdges {
  switch (preset) {
    case 'none':
      return { front: 'none', back: 'none', left: 'none', right: 'none' };
    case 'front_only':
      return { front: '2', back: 'none', left: 'none', right: 'none' };
    case 'front_sides':
      return { front: '2', back: 'none', left: '2', right: '2' };
    case 'all_04':
      return { front: '0.4', back: '0.4', left: '0.4', right: '0.4' };
    case 'all_2':
      return { front: '2', back: '2', left: '2', right: '2' };
  }
}

export function edgeBandCode(edges: CustomPartEdges): string {
  const f = (t: EdgeBandThickness) => (t === 'none' ? '-' : t);
  const parts: string[] = [];
  if (edges.front !== 'none') parts.push(`F:${f(edges.front)}`);
  if (edges.back !== 'none') parts.push(`S:${f(edges.back)}`);
  if (edges.left !== 'none') parts.push(`St:${f(edges.left)}`);
  if (edges.right !== 'none') parts.push(`Dr:${f(edges.right)}`);
  return parts.length > 0 ? parts.join(' ') : 'Fără cant';
}

export function partBounds(p: CustomAssemblyPart): AssemblyBox {
  const w = p.rotationDeg === 90 ? p.depthMm : p.widthMm;
  const d = p.rotationDeg === 90 ? p.widthMm : p.depthMm;
  return {
    minX: p.x,
    maxX: p.x + w,
    minY: p.y,
    maxY: p.y + p.heightMm,
    minZ: p.z,
    maxZ: p.z + d,
  };
}

/** Axa pe care se află grosimea reală a plăcii (`thicknessMm`), păstrată la redimensionare inteligentă. */
export function partThicknessAxis(p: CustomAssemblyPart): 'x' | 'y' | 'z' | null {
  if (p.kind === 'horizontal') return 'y';
  if (p.kind === 'vertical') return p.rotationDeg === 90 ? 'z' : 'x';
  if (
    p.kind === 'back' ||
    p.kind === 'door_left' ||
    p.kind === 'door_right' ||
    p.kind === 'door_double' ||
    p.kind === 'door_sliding' ||
    p.kind === 'door_glass' ||
    p.kind === 'filler'
  ) {
    return p.rotationDeg === 90 ? 'x' : 'z';
  }
  return null;
}

/** Creează un corp liber (pânză goală de la zero). */
export function createEmptyAssembly(
  size: ObjectSize = { widthMm: 1200, depthMm: 500, heightMm: 1800 },
  defaults?: Partial<CustomAssemblyDefaults>,
): CustomAssembly {
  return {
    version: 1,
    templateId: 'empty',
    size: {
      widthMm: clampInt(size.widthMm, MIN_BOARD_MM, MAX_BOARD_MM),
      depthMm: clampInt(size.depthMm, MIN_BOARD_MM, MAX_BOARD_MM),
      heightMm: clampInt(size.heightMm, MIN_BOARD_MM, MAX_BOARD_MM),
    },
    defaults: createDefaultAssemblyDefaults(defaults),
    parts: [],
  };
}

const numP = (p: ObjectParams | undefined, k: string, def: number): number => {
  const v = p?.[k];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
};
const strP = (p: ObjectParams | undefined, k: string, def: string): string => {
  const v = p?.[k];
  return typeof v === 'string' ? v : def;
};
const boolP = (p: ObjectParams | undefined, k: string, def: boolean): boolean => {
  const v = p?.[k];
  return typeof v === 'boolean' ? v : def;
};

/**
 * Generează un ansamblu real de plăci editabile din orice șablon (4 existente + 3 noi + corp liber).
 * Fiecare placă devine o piesă independentă de puzzle care poate fi mutată, redimensionată, ștearsă sau înlocuită.
 */
export function templateToAssembly(
  templateId: string,
  size?: ObjectSize,
  params?: ObjectParams,
  defaults?: Partial<CustomAssemblyDefaults>,
): CustomAssembly {
  const t = strP(params, 'boardMm', '18') === '36' ? 36 : (defaults?.defaultThicknessMm ?? 18);
  const defs = createDefaultAssemblyDefaults({ defaultThicknessMm: t, ...defaults });
  const parts: CustomAssemblyPart[] = [];
  let seq = 0;
  const nextId = (prefix: string) => `${prefix}${++seq}`;

  const push = (
    prefix: string,
    name: string,
    kind: CustomPartKind,
    role: CustomPartRole,
    x: number,
    y: number,
    z: number,
    widthMm: number,
    heightMm: number,
    depthMm: number,
    thicknessMm: number,
    extra: Partial<
      Pick<
        CustomAssemblyPart,
        | 'materialId'
        | 'grain'
        | 'edges'
        | 'backMount'
        | 'handleStyle'
        | 'glassMaterialId'
        | 'frontGapMm'
        | 'doorOverlay'
        | 'hingeAngleDeg'
        | 'drawerSystem'
        | 'grainGroup'
        | 'topSlopeMm'
      >
    > = {},
  ) => {
    const w = Math.max(2, Math.round(widthMm));
    const h = Math.max(2, Math.round(heightMm));
    const d = Math.max(2, Math.round(depthMm));
    if (w <= 0 || h <= 0 || d <= 0) return;
    const matSpec = getFurnitureMaterialSpec(
      extra.materialId ??
        (role === 'body'
          ? defs.bodyMaterialId
          : role === 'front'
            ? defs.frontMaterialId
            : role === 'top'
              ? defs.topMaterialId
              : role === 'back'
                ? defs.backMaterialId
                : defs.hardwareMaterialId),
    );
    const grain: GrainDirection = extra.grain ?? (matSpec.hasGrain ? 'length' : 'none');
    parts.push({
      id: nextId(prefix),
      name,
      kind,
      role,
      x: Math.round(x),
      y: Math.round(y),
      z: Math.round(z),
      widthMm: w,
      heightMm: h,
      depthMm: d,
      thicknessMm: Math.max(2, Math.round(thicknessMm)),
      rotationDeg: 0,
      ...(extra.materialId ? { materialId: extra.materialId } : {}),
      grain,
      edges: extra.edges ?? defaultEdgesForKind(kind, role),
      ...(extra.backMount ? { backMount: extra.backMount } : {}),
      ...(extra.handleStyle ? { handleStyle: extra.handleStyle } : {}),
      ...(extra.glassMaterialId ? { glassMaterialId: extra.glassMaterialId } : {}),
      ...(extra.frontGapMm !== undefined ? { frontGapMm: extra.frontGapMm } : {}),
      ...(extra.doorOverlay ? { doorOverlay: extra.doorOverlay } : {}),
      ...(extra.hingeAngleDeg ? { hingeAngleDeg: extra.hingeAngleDeg } : {}),
      ...(extra.drawerSystem ? { drawerSystem: extra.drawerSystem } : {}),
      ...(extra.grainGroup ? { grainGroup: extra.grainGroup } : {}),
      ...(extra.topSlopeMm !== undefined ? { topSlopeMm: extra.topSlopeMm } : {}),
    });
  };

  if (templateId === 'empty' || templateId === 'custom-assembly') {
    return createEmptyAssembly(size ?? { widthMm: 1200, depthMm: 500, heightMm: 1800 }, defs);
  }

  if (templateId === 'custom-wardrobe') {
    const W = clampInt(size?.widthMm ?? 1800, MIN_BOARD_MM, MAX_BOARD_MM);
    const D = clampInt(size?.depthMm ?? 600, MIN_BOARD_MM, MAX_BOARD_MM);
    const H = clampInt(size?.heightMm ?? 2400, MIN_BOARD_MM, MAX_BOARD_MM);
    const cols = clampInt(numP(params, 'columns', 3), 1, 6);
    const doorStyle = strP(params, 'doorStyle', 'hinged');
    const shelves = clampInt(numP(params, 'shelves', 4), 0, 10);
    const drawers = clampInt(numP(params, 'drawers', 3), 0, 8);
    const hangingRod = boolP(params, 'hangingRod', true);
    const base = strP(params, 'base', 'plinth');
    const baseH = base === 'none' ? 0 : base === 'legs' ? 120 : 100;
    const frontT = doorStyle === 'open' ? 0 : doorStyle === 'sliding' ? 60 : 18;
    const carcassD = Math.max(120, D - frontT);
    const backT = 4;
    const innerW = Math.max(60, W - 2 * t);
    const innerY0 = baseH + t;
    const innerY1 = H - t;
    const innerH = Math.max(80, innerY1 - innerY0);
    const colW = Math.max(60, Math.floor((innerW - (cols - 1) * t) / cols));

    // Bază
    if (base === 'plinth') {
      push(
        'soc',
        'Soclu față',
        'horizontal',
        'body',
        t,
        0,
        carcassD - t - 20,
        innerW,
        baseH,
        t,
        t,
        {
          edges: edgePreset('front_only'),
        },
      );
      push('soc', 'Soclu spate', 'horizontal', 'body', t, 0, 20, innerW, baseH, t, t, {
        edges: edgePreset('none'),
      });
    } else if (base === 'legs') {
      push(
        'leg',
        'Set picioare reglabile',
        'leg',
        'hardware',
        20,
        0,
        20,
        W - 40,
        baseH,
        carcassD - 40,
        40,
      );
    }

    // Laterale exterioare, fund, capac, spate PFL
    push('lat', 'Lateral exterior', 'vertical', 'body', 0, baseH, 0, t, H - baseH, carcassD, t, {
      edges: { front: '2', back: 'none', left: '0.4', right: '0.4' },
    });
    push(
      'lat',
      'Lateral exterior',
      'vertical',
      'body',
      W - t,
      baseH,
      0,
      t,
      H - baseH,
      carcassD,
      t,
      { edges: { front: '2', back: 'none', left: '0.4', right: '0.4' } },
    );
    push('fnd', 'Fund carcasă', 'horizontal', 'body', t, baseH, 0, innerW, t, carcassD, t);
    push('cap', 'Capac superior', 'horizontal', 'body', t, H - t, 0, innerW, t, carcassD, t);
    push(
      'spt',
      'Spate PFL / HDF',
      'back',
      'back',
      3,
      baseH + 3,
      0,
      W - 6,
      H - baseH - 6,
      backT,
      backT,
      {
        backMount: 'applied',
      },
    );

    // Despărțitoare verticale
    for (let c = 1; c < cols; c++) {
      const dx = t + c * colW + (c - 1) * t;
      push(
        'div',
        `Despărțitor vertical ${c}`,
        'vertical',
        'body',
        dx,
        innerY0,
        backT,
        t,
        innerH,
        carcassD - backT - 10,
        t,
        { edges: edgePreset('front_only') },
      );
    }

    // Sertare în prima coloană
    const drawerStackH = drawers > 0 ? Math.min(drawers * 185, Math.round(innerH * 0.5)) : 0;
    if (drawers > 0) {
      const dh = Math.floor(drawerStackH / drawers);
      for (let i = 0; i < drawers; i++) {
        push(
          'drw',
          `Sertar interior ${i + 1}`,
          'drawer',
          'front',
          t + 3,
          innerY0 + i * dh + 2,
          backT + 15,
          colW - 6,
          Math.max(90, dh - 4),
          Math.max(150, carcassD - backT - 35),
          18,
          { handleStyle: 'bar', frontGapMm: 3 },
        );
      }
    }

    // Polițe & Bară haine pe coloane
    for (let c = 0; c < cols; c++) {
      const cx0 = t + c * (colW + t);
      const cw = c === cols - 1 ? W - t - cx0 : colW;
      const isHanging = hangingRod && (cols === 1 || c === Math.min(1, cols - 1));
      if (isHanging) {
        const topShelfY = innerY1 - Math.min(380, Math.round(innerH * 0.22));
        push(
          'pol',
          'Poliță superioară umerașe',
          'horizontal',
          'body',
          cx0,
          topShelfY,
          backT,
          cw,
          18,
          carcassD - backT - 20,
          18,
        );
        push(
          'rod',
          'Bară haine',
          'rod',
          'hardware',
          cx0 + 4,
          topShelfY - 75,
          Math.round(carcassD / 2) - 14,
          cw - 8,
          28,
          28,
          28,
        );
      } else {
        const startY = c === 0 ? innerY0 + drawerStackH : innerY0;
        const avail = Math.max(0, innerY1 - startY);
        const nShelves = Math.min(shelves, Math.max(0, Math.floor(avail / 220)));
        for (let s = 1; s <= nShelves; s++) {
          const sy = Math.round(startY + (avail * s) / (nShelves + 1)) - 9;
          push(
            'pol',
            `Poliță ${c + 1}.${s}`,
            'horizontal',
            'body',
            cx0,
            sy,
            backT,
            cw,
            18,
            carcassD - backT - 20,
            18,
          );
        }
      }
    }

    // Uși
    const gap = defs.frontGapMm;
    if (doorStyle === 'hinged') {
      const doorW = Math.floor((W - (cols + 1) * gap) / cols);
      for (let i = 0; i < cols; i++) {
        const dx = gap + i * (doorW + gap);
        push(
          'usa',
          `Ușă ${i + 1}`,
          i % 2 === 0 ? 'door_left' : 'door_right',
          'front',
          dx,
          baseH + gap,
          carcassD,
          doorW,
          H - baseH - 2 * gap,
          18,
          18,
          { handleStyle: 'bar', frontGapMm: gap },
        );
      }
    } else if (doorStyle === 'sliding') {
      const doorCount = Math.max(2, Math.min(4, cols));
      const dw = Math.round(W / doorCount) + 20;
      for (let i = 0; i < doorCount; i++) {
        const dx = Math.max(
          0,
          Math.min(W - dw, Math.round((i * (W - dw)) / Math.max(1, doorCount - 1))),
        );
        const dz = i % 2 === 0 ? carcassD + 6 : D - 24;
        push(
          'cul',
          `Ușă culisantă ${i + 1}`,
          'door_sliding',
          'front',
          dx,
          baseH + 18,
          dz,
          dw,
          H - baseH - 36,
          18,
          18,
          { handleStyle: 'gola', frontGapMm: 0 },
        );
      }
    }

    return {
      version: 1,
      templateId: 'custom-wardrobe',
      size: { widthMm: W, depthMm: D, heightMm: H },
      defaults: defs,
      parts,
    };
  }

  if (templateId === 'custom-kitchen') {
    const W = clampInt(size?.widthMm ?? 800, MIN_BOARD_MM, MAX_BOARD_MM);
    const D = clampInt(size?.depthMm ?? 600, MIN_BOARD_MM, MAX_BOARD_MM);
    const H = clampInt(size?.heightMm ?? 900, MIN_BOARD_MM, MAX_BOARD_MM);
    const unitType = strP(params, 'unitType', 'base');
    const frontStyle = strP(params, 'frontStyle', 'combo');
    const fronts = clampInt(numP(params, 'fronts', 2), 1, 4);
    const handles = strP(params, 'handles', 'classic');
    const worktop = unitType === 'base' && boolP(params, 'worktop', true);
    const baseH = unitType === 'wall' ? 0 : 100;
    const topT = worktop ? 38 : 0;
    const carcassTop = Math.max(baseH + 120, H - topT);
    const frontT = frontStyle === 'open' ? 0 : 18;
    const carcassD = Math.max(150, D - frontT);
    const innerW = Math.max(60, W - 2 * t);
    const backT = 4;
    const handleStyle = handles === 'push' ? 'push' : 'bar';
    const gap = defs.frontGapMm;

    if (baseH > 0) {
      push('soc', 'Soclu bucătărie', 'horizontal', 'body', 0, 0, carcassD - 48, W, baseH, 18, 18, {
        edges: edgePreset('front_only'),
      });
      push(
        'leg',
        'Picioare reglabile bucătărie',
        'leg',
        'hardware',
        30,
        0,
        30,
        W - 60,
        baseH,
        carcassD - 60,
        35,
      );
    }

    push(
      'lat',
      'Lateral stânga',
      'vertical',
      'body',
      0,
      baseH,
      0,
      t,
      carcassTop - baseH,
      carcassD,
      t,
    );
    push(
      'lat',
      'Lateral dreapta',
      'vertical',
      'body',
      W - t,
      baseH,
      0,
      t,
      carcassTop - baseH,
      carcassD,
      t,
    );
    push('fnd', 'Fund corp', 'horizontal', 'body', t, baseH, 0, innerW, t, carcassD, t);
    push(
      'leg',
      'Legătură superioară față',
      'horizontal',
      'body',
      t,
      carcassTop - t,
      carcassD - 100,
      innerW,
      t,
      100,
      t,
    );
    push(
      'leg',
      'Legătură superioară spate',
      'horizontal',
      'body',
      t,
      carcassTop - t,
      backT,
      innerW,
      t,
      100,
      t,
    );
    push(
      'spt',
      'Spate PFL / HDF',
      'back',
      'back',
      3,
      baseH + 3,
      0,
      W - 6,
      carcassTop - baseH - 6,
      backT,
      backT,
      {
        backMount: 'applied',
      },
    );

    const shelfCount = unitType === 'tall' ? 4 : unitType === 'wall' ? 2 : 1;
    const innerH = carcassTop - t - (baseH + t);
    for (let i = 1; i <= shelfCount; i++) {
      const sy = Math.round(baseH + t + (innerH * i) / (shelfCount + 1)) - 9;
      push(
        'pol',
        `Poliță reglabilă ${i}`,
        'horizontal',
        'body',
        t + 1,
        sy,
        backT,
        innerW - 2,
        18,
        carcassD - backT - 25,
        18,
      );
    }

    if (worktop) {
      push('blt', 'Blat termorezistent', 'horizontal', 'top', 0, carcassTop, 0, W, topT, D, topT, {
        edges: edgePreset('front_sides'),
      });
    }

    const bodyH = carcassTop - baseH;
    if (frontStyle === 'drawers') {
      const dh = Math.floor((bodyH - (fronts + 1) * gap) / fronts);
      for (let i = 0; i < fronts; i++) {
        push(
          'drw',
          `Sertar bucătărie ${i + 1}`,
          'drawer',
          'front',
          gap,
          baseH + gap + i * (dh + gap),
          backT + 20,
          W - 2 * gap,
          dh,
          D - backT - 20,
          18,
          { handleStyle, frontGapMm: gap },
        );
      }
    } else if (frontStyle === 'combo') {
      const topDrH = Math.min(180, Math.round(bodyH * 0.27));
      const lowerH = bodyH - topDrH - 3 * gap;
      push(
        'drw',
        'Sertar superior tacâmuri',
        'drawer',
        'front',
        gap,
        carcassTop - gap - topDrH,
        backT + 20,
        W - 2 * gap,
        topDrH,
        D - backT - 20,
        18,
        { handleStyle, frontGapMm: gap },
      );
      const dw = Math.floor((W - (fronts + 1) * gap) / fronts);
      for (let i = 0; i < fronts; i++) {
        push(
          'usa',
          `Ușă inferioară ${i + 1}`,
          i % 2 === 0 ? 'door_left' : 'door_right',
          'front',
          gap + i * (dw + gap),
          baseH + gap,
          carcassD,
          dw,
          lowerH,
          18,
          18,
          { handleStyle, frontGapMm: gap },
        );
      }
    } else if (frontStyle === 'doors') {
      const dw = Math.floor((W - (fronts + 1) * gap) / fronts);
      for (let i = 0; i < fronts; i++) {
        push(
          'usa',
          `Ușă bucătărie ${i + 1}`,
          i % 2 === 0 ? 'door_left' : 'door_right',
          'front',
          gap + i * (dw + gap),
          baseH + gap,
          carcassD,
          dw,
          bodyH - 2 * gap,
          18,
          18,
          { handleStyle, frontGapMm: gap },
        );
      }
    }

    return {
      version: 1,
      templateId: 'custom-kitchen',
      size: { widthMm: W, depthMm: D, heightMm: H },
      defaults: defs,
      parts,
    };
  }

  if (templateId === 'custom-bookcase') {
    const W = clampInt(size?.widthMm ?? 2400, MIN_BOARD_MM, MAX_BOARD_MM);
    const D = clampInt(size?.depthMm ?? 400, MIN_BOARD_MM, MAX_BOARD_MM);
    const H = clampInt(size?.heightMm ?? 2200, MIN_BOARD_MM, MAX_BOARD_MM);
    const cols = clampInt(numP(params, 'columns', 3), 1, 6);
    const rows = clampInt(numP(params, 'rows', 5), 2, 8);
    const tvNiche = boolP(params, 'tvNiche', true) && cols >= 3 && rows >= 3;
    const lowerStorage = strP(params, 'lowerStorage', 'doors');
    const back = boolP(params, 'back', true);
    const frontT = lowerStorage === 'none' ? 0 : 18;
    const carcassD = Math.max(120, D - frontT);
    const backT = back ? 4 : 0;
    const innerW = Math.max(60, W - 2 * t);
    const colW = Math.max(60, Math.floor((innerW - (cols - 1) * t) / cols));
    const innerH = Math.max(80, H - 2 * t);
    const rowH = Math.floor(innerH / rows);
    const gap = defs.frontGapMm;

    push('lat', 'Lateral stânga', 'vertical', 'body', 0, 0, 0, t, H, carcassD, t);
    push('lat', 'Lateral dreapta', 'vertical', 'body', W - t, 0, 0, t, H, carcassD, t);
    push('fnd', 'Fund bibliotecă', 'horizontal', 'body', t, 0, 0, innerW, t, carcassD, t);
    push('cap', 'Capac bibliotecă', 'horizontal', 'body', t, H - t, 0, innerW, t, carcassD, t);
    if (back) {
      push('spt', 'Spate PFL / HDF', 'back', 'back', 3, 3, 0, W - 6, H - 6, backT, backT, {
        backMount: 'applied',
      });
    }

    for (let c = 1; c < cols; c++) {
      const dx = t + c * colW + (c - 1) * t;
      const inNiche = tvNiche && c > 1 && c < cols - 1;
      if (inNiche) {
        push(
          'div',
          `Montant inferior ${c}`,
          'vertical',
          'body',
          dx,
          t,
          backT,
          t,
          rowH,
          carcassD - backT,
          t,
        );
        push(
          'div',
          `Montant superior ${c}`,
          'vertical',
          'body',
          dx,
          H - t - rowH,
          backT,
          t,
          rowH,
          carcassD - backT,
          t,
        );
      } else {
        push(
          'div',
          `Montant vertical ${c}`,
          'vertical',
          'body',
          dx,
          t,
          backT,
          t,
          innerH,
          carcassD - backT,
          t,
        );
      }
    }

    for (let r = 1; r < rows; r++) {
      const sy = t + r * rowH - Math.floor(t / 2);
      if (tvNiche && r > 1 && r < rows - 1) {
        push(
          'pol',
          `Poliță stânga R${r}`,
          'horizontal',
          'body',
          t,
          sy,
          backT,
          colW,
          t,
          carcassD - backT - 6,
          t,
        );
        push(
          'pol',
          `Poliță dreapta R${r}`,
          'horizontal',
          'body',
          W - t - colW,
          sy,
          backT,
          colW,
          t,
          carcassD - backT - 6,
          t,
        );
      } else {
        for (let c = 0; c < cols; c++) {
          const cx0 = t + c * (colW + t);
          const cw = c === cols - 1 ? W - t - cx0 : colW;
          push(
            'pol',
            `Poliță C${c + 1}·R${r}`,
            'horizontal',
            'body',
            cx0,
            sy,
            backT,
            cw,
            t,
            carcassD - backT - 6,
            t,
          );
        }
      }
    }

    if (lowerStorage !== 'none') {
      const frontH = Math.max(120, rowH - gap);
      for (let c = 0; c < cols; c++) {
        const cx0 = t + c * (colW + t);
        const cw = (c === cols - 1 ? W - t - cx0 : colW) - gap;
        if (lowerStorage === 'drawers') {
          push(
            'drw',
            `Sertar inferior ${c + 1}`,
            'drawer',
            'front',
            cx0 + Math.floor(gap / 2),
            t + gap,
            backT + 15,
            cw,
            frontH,
            D - backT - 15,
            18,
            {
              handleStyle: 'bar',
              frontGapMm: gap,
            },
          );
        } else {
          push(
            'usa',
            `Ușă inferioară ${c + 1}`,
            c % 2 === 0 ? 'door_left' : 'door_right',
            'front',
            cx0 + Math.floor(gap / 2),
            t + gap,
            carcassD,
            cw,
            frontH,
            18,
            18,
            { handleStyle: 'bar', frontGapMm: gap },
          );
        }
      }
    }

    return {
      version: 1,
      templateId: 'custom-bookcase',
      size: { widthMm: W, depthMm: D, heightMm: H },
      defaults: defs,
      parts,
    };
  }

  if (templateId === 'custom-desk') {
    const W = clampInt(size?.widthMm ?? 1600, MIN_BOARD_MM, MAX_BOARD_MM);
    const D = clampInt(size?.depthMm ?? 700, MIN_BOARD_MM, MAX_BOARD_MM);
    const H = clampInt(size?.heightMm ?? 760, MIN_BOARD_MM, MAX_BOARD_MM);
    const drawersSide = strP(params, 'drawersSide', 'right');
    const drawersCount = clampInt(numP(params, 'drawersCount', 3), 1, 5);
    const frameStyle = strP(params, 'frameStyle', 'panels');
    const thickTop = boolP(params, 'thickTop', true);
    const topT = thickTop ? 36 : t;
    const legH = Math.max(200, H - topT);
    const pedW = Math.min(460, Math.round(W * 0.3));
    const hasLeft = drawersSide === 'left' || drawersSide === 'both';
    const hasRight = drawersSide === 'right' || drawersSide === 'both';
    const pedD = Math.max(200, D - 24);
    const gap = defs.frontGapMm;

    push('blt', 'Blat birou', 'horizontal', 'top', 0, legH, 0, W, topT, D, topT, {
      edges: edgePreset('all_2'),
    });

    const addPedestal = (x0: number, sideLabel: string) => {
      push(
        'lat',
        `Lateral exterior sertare (${sideLabel})`,
        'vertical',
        'body',
        x0,
        0,
        0,
        t,
        legH,
        pedD,
        t,
      );
      push(
        'lat',
        `Lateral interior sertare (${sideLabel})`,
        'vertical',
        'body',
        x0 + pedW - t,
        0,
        0,
        t,
        legH,
        pedD,
        t,
      );
      push(
        'fnd',
        `Fund corp sertare (${sideLabel})`,
        'horizontal',
        'body',
        x0 + t,
        0,
        0,
        pedW - 2 * t,
        t,
        pedD,
        t,
      );
      push(
        'spt',
        `Spate corp sertare (${sideLabel})`,
        'back',
        'back',
        x0 + 3,
        3,
        0,
        pedW - 6,
        legH - 6,
        4,
        4,
        {
          backMount: 'applied',
        },
      );
      const innerH = legH - t;
      const dh = Math.floor((innerH - (drawersCount + 1) * gap) / drawersCount);
      for (let i = 0; i < drawersCount; i++) {
        push(
          'drw',
          `Sertar ${sideLabel} ${i + 1}`,
          'drawer',
          'front',
          x0 + gap,
          t + gap + i * (dh + gap),
          20,
          pedW - 2 * gap,
          Math.max(80, dh),
          D - 20,
          18,
          { handleStyle: 'bar', frontGapMm: gap },
        );
      }
    };

    if (hasLeft) addPedestal(0, 'stânga');
    else if (frameStyle === 'metal') {
      push('leg', 'Cadru metalic stânga', 'leg', 'hardware', 10, 0, 20, 40, legH, D - 40, 40);
    } else {
      push('lat', 'Panou picior stânga', 'vertical', 'body', 0, 0, 20, t, legH, D - 40, t, {
        edges: edgePreset('all_2'),
      });
    }

    if (hasRight) addPedestal(W - pedW, 'dreapta');
    else if (frameStyle === 'metal') {
      push('leg', 'Cadru metalic dreapta', 'leg', 'hardware', W - 50, 0, 20, 40, legH, D - 40, 40);
    } else {
      push('lat', 'Panou picior dreapta', 'vertical', 'body', W - t, 0, 20, t, legH, D - 40, t, {
        edges: edgePreset('all_2'),
      });
    }

    const spanX0 = hasLeft ? pedW : frameStyle === 'metal' ? 50 : t;
    const spanX1 = hasRight ? W - pedW : frameStyle === 'metal' ? W - 50 : W - t;
    if (spanX1 - spanX0 >= 120) {
      push(
        'leg',
        'Panou legătură spate',
        'vertical',
        'body',
        spanX0,
        Math.round(legH * 0.45),
        30,
        spanX1 - spanX0,
        Math.round(legH * 0.55),
        18,
        18,
        { edges: edgePreset('front_only') },
      );
    }

    return {
      version: 1,
      templateId: 'custom-desk',
      size: { widthMm: W, depthMm: D, heightMm: H },
      defaults: defs,
      parts,
    };
  }

  if (templateId === 'custom-tv-console') {
    const W = clampInt(size?.widthMm ?? 1800, MIN_BOARD_MM, MAX_BOARD_MM);
    const D = clampInt(size?.depthMm ?? 420, MIN_BOARD_MM, MAX_BOARD_MM);
    const H = clampInt(size?.heightMm ?? 520, MIN_BOARD_MM, MAX_BOARD_MM);
    const legH = 140;
    const topT = 25;
    const carcassTop = H - topT;
    const carcassH = Math.max(180, carcassTop - legH);
    const frontT = 18;
    const carcassD = Math.max(150, D - frontT);
    const innerW = W - 2 * t;
    const colW = Math.floor((innerW - 2 * t) / 3);
    const gap = defs.frontGapMm;

    push(
      'leg',
      'Cadru picioare metalice TV',
      'leg',
      'hardware',
      30,
      0,
      25,
      W - 60,
      legH,
      carcassD - 50,
      30,
    );
    push('lat', 'Lateral stânga', 'vertical', 'body', 0, legH, 0, t, carcassH, carcassD, t);
    push('lat', 'Lateral dreapta', 'vertical', 'body', W - t, legH, 0, t, carcassH, carcassD, t);
    push('fnd', 'Fund comodă TV', 'horizontal', 'body', t, legH, 0, innerW, t, carcassD, t);
    push(
      'blt',
      'Blat superior comodă TV',
      'horizontal',
      'top',
      0,
      carcassTop,
      0,
      W,
      topT,
      D,
      topT,
      {
        edges: edgePreset('all_2'),
      },
    );
    push('spt', 'Spate PFL / HDF', 'back', 'back', 3, legH + 3, 0, W - 6, carcassH - 6, 4, 4, {
      backMount: 'applied',
    });

    const d1x = t + colW;
    const d2x = t + 2 * colW + t;
    push(
      'div',
      'Montant stânga',
      'vertical',
      'body',
      d1x,
      legH + t,
      4,
      t,
      carcassH - t,
      carcassD - 4,
      t,
    );
    push(
      'div',
      'Montant dreapta',
      'vertical',
      'body',
      d2x,
      legH + t,
      4,
      t,
      carcassH - t,
      carcassD - 4,
      t,
    );
    // Poliță media centrală
    push(
      'pol',
      'Poliță centrală media',
      'horizontal',
      'body',
      d1x + t,
      legH + Math.round(carcassH * 0.5),
      4,
      d2x - (d1x + t),
      18,
      carcassD - 24,
      18,
    );
    // Uși laterale + sertar central jos
    push(
      'usa',
      'Ușă stânga',
      'door_left',
      'front',
      gap,
      legH + gap,
      carcassD,
      colW + t - 2 * gap,
      carcassH - 2 * gap,
      18,
      18,
      {
        handleStyle: 'push',
        frontGapMm: gap,
      },
    );
    push(
      'usa',
      'Ușă dreapta',
      'door_right',
      'front',
      d2x + gap,
      legH + gap,
      carcassD,
      W - d2x - 2 * gap,
      carcassH - 2 * gap,
      18,
      18,
      { handleStyle: 'push', frontGapMm: gap },
    );
    push(
      'drw',
      'Sertar central media',
      'drawer',
      'front',
      d1x + t + gap,
      legH + t + gap,
      20,
      d2x - (d1x + t) - 2 * gap,
      Math.round(carcassH * 0.45),
      D - 20,
      18,
      { handleStyle: 'push', frontGapMm: gap },
    );

    return {
      version: 1,
      templateId: 'custom-tv-console',
      size: { widthMm: W, depthMm: D, heightMm: H },
      defaults: defs,
      parts,
    };
  }

  if (templateId === 'custom-corner') {
    const W = clampInt(size?.widthMm ?? 1100, MIN_BOARD_MM, MAX_BOARD_MM);
    const D = clampInt(size?.depthMm ?? 1100, MIN_BOARD_MM, MAX_BOARD_MM);
    const H = clampInt(size?.heightMm ?? 900, MIN_BOARD_MM, MAX_BOARD_MM);
    const baseH = 100;
    const topT = 38;
    const carcassTop = H - topT;
    const carcassH = Math.max(200, carcassTop - baseH);
    const armD = Math.min(580, Math.round(D * 0.55));
    const armW = Math.min(580, Math.round(W * 0.55));
    const gap = defs.frontGapMm;

    // Aripă spate (0..W, 0..armD) + Aripă stânga în L (0..armW, armD..D)
    push('blt', 'Blat colț principal', 'horizontal', 'top', 0, carcassTop, 0, W, topT, armD, topT, {
      edges: edgePreset('front_sides'),
    });
    push(
      'blt',
      'Blat colț retur L',
      'horizontal',
      'top',
      0,
      carcassTop,
      armD,
      armW,
      topT,
      D - armD,
      topT,
      {
        edges: edgePreset('front_sides'),
      },
    );
    push(
      'lat',
      'Lateral spate-dreapta',
      'vertical',
      'body',
      W - t,
      baseH,
      0,
      t,
      carcassH,
      armD - 18,
      t,
    );
    push('lat', 'Lateral față-stânga', 'vertical', 'body', 0, baseH, 0, t, carcassH, D - 18, t);
    push(
      'fnd',
      'Fund colț principal',
      'horizontal',
      'body',
      t,
      baseH,
      0,
      W - 2 * t,
      t,
      armD - 18,
      t,
    );
    push(
      'fnd',
      'Fund retur L',
      'horizontal',
      'body',
      t,
      baseH,
      armD - 18,
      armW - t - 18,
      t,
      D - armD,
      t,
    );
    push(
      'pol',
      'Poliță colț interioară',
      'horizontal',
      'body',
      t,
      baseH + Math.round(carcassH * 0.5),
      4,
      W - 2 * t,
      18,
      armD - 36,
      18,
    );
    push('spt', 'Spate colț PFL', 'back', 'back', 3, baseH + 3, 0, W - 6, carcassH - 6, 4, 4, {
      backMount: 'applied',
    });
    push('soc', 'Soclu colț', 'horizontal', 'body', 20, 0, armD - 45, W - 40, baseH, 18, 18);
    // 2 uși acces colț
    const frontX = armW;
    if (W - frontX > 120) {
      push(
        'usa',
        'Ușă colț față',
        'door_right',
        'front',
        frontX + gap,
        baseH + gap,
        armD - 18,
        W - frontX - 2 * gap,
        carcassH - 2 * gap,
        18,
        18,
        {
          handleStyle: 'bar',
          frontGapMm: gap,
        },
      );
    }
    if (D - armD > 120) {
      push(
        'usa',
        'Ușă colț retur',
        'door_left',
        'front',
        gap,
        baseH + gap,
        D - 18,
        armW - 2 * gap,
        carcassH - 2 * gap,
        18,
        18,
        {
          handleStyle: 'bar',
          frontGapMm: gap,
        },
      );
    }

    return {
      version: 1,
      templateId: 'custom-corner',
      size: { widthMm: W, depthMm: D, heightMm: H },
      defaults: defs,
      parts,
    };
  }

  if (templateId === 'custom-appliance-tower') {
    const W = clampInt(size?.widthMm ?? 600, MIN_BOARD_MM, MAX_BOARD_MM);
    const D = clampInt(size?.depthMm ?? 600, MIN_BOARD_MM, MAX_BOARD_MM);
    const H = clampInt(size?.heightMm ?? 2200, MIN_BOARD_MM, MAX_BOARD_MM);
    const baseH = 100;
    const carcassD = Math.max(200, D - 18);
    const innerW = Math.max(100, W - 2 * t);
    const gap = defs.frontGapMm;

    push(
      'soc',
      'Soclu cu grilă ventilație',
      'horizontal',
      'body',
      0,
      0,
      carcassD - 48,
      W,
      baseH,
      18,
      18,
      {
        edges: edgePreset('front_only'),
      },
    );
    push(
      'lat',
      'Lateral stânga coloană',
      'vertical',
      'body',
      0,
      baseH,
      0,
      t,
      H - baseH,
      carcassD,
      t,
    );
    push(
      'lat',
      'Lateral dreapta coloană',
      'vertical',
      'body',
      W - t,
      baseH,
      0,
      t,
      H - baseH,
      carcassD,
      t,
    );
    // Fund + poliță cuptor (H=720 mm) + poliță deasupra cuptor (H=1320 mm) + capac cu retragere 50 mm spate pt aerisire
    push('fnd', 'Fund carcasă', 'horizontal', 'body', t, baseH, 0, innerW, t, carcassD - 50, t);
    push(
      'pol',
      'Poliță suport cuptor',
      'horizontal',
      'body',
      t,
      baseH + 620,
      50,
      innerW,
      t,
      carcassD - 50,
      t,
    );
    push(
      'pol',
      'Poliță deasupra cuptor',
      'horizontal',
      'body',
      t,
      baseH + 1220,
      50,
      innerW,
      t,
      carcassD - 50,
      t,
    );
    push('cap', 'Capac superior', 'horizontal', 'body', t, H - t, 50, innerW, t, carcassD - 50, t);
    // Sertare inferioare Metalbox sub cuptor + ușă superioară
    push(
      'drw',
      'Sertar oale inferior',
      'drawer',
      'front',
      gap,
      baseH + gap,
      50,
      W - 2 * gap,
      300,
      D - 50,
      18,
      {
        drawerSystem: 'metalbox_16',
        grainGroup: 'G1',
        handleStyle: 'gola',
        frontGapMm: gap,
      },
    );
    push(
      'drw',
      'Sertar tăvi cuptor',
      'drawer',
      'front',
      gap,
      baseH + 300 + 2 * gap,
      50,
      W - 2 * gap,
      300,
      D - 50,
      18,
      {
        drawerSystem: 'metalbox_16',
        grainGroup: 'G1',
        handleStyle: 'gola',
        frontGapMm: gap,
      },
    );
    const topDoorH = Math.max(200, H - (baseH + 1220 + t) - 2 * gap);
    push(
      'usa',
      'Ușă superioară depozitare',
      'door_left',
      'front',
      gap,
      baseH + 1220 + t + gap,
      carcassD,
      W - 2 * gap,
      topDoorH,
      18,
      18,
      {
        doorOverlay: 'full',
        hingeAngleDeg: 110,
        handleStyle: 'push',
        frontGapMm: gap,
      },
    );

    return {
      version: 1,
      templateId: 'custom-appliance-tower',
      size: { widthMm: W, depthMm: D, heightMm: H },
      defaults: defs,
      parts,
    };
  }

  if (templateId === 'custom-understairs') {
    const W = clampInt(size?.widthMm ?? 2200, MIN_BOARD_MM, MAX_BOARD_MM);
    const D = clampInt(size?.depthMm ?? 600, MIN_BOARD_MM, MAX_BOARD_MM);
    const H = clampInt(size?.heightMm ?? 2100, MIN_BOARD_MM, MAX_BOARD_MM);
    const baseH = 80;
    const carcassD = Math.max(200, D - 18);
    const cols = 3;
    const innerW = W - 2 * t;
    const colW = Math.floor((innerW - (cols - 1) * t) / cols);
    const gap = defs.frontGapMm;

    push('fnd', 'Fund dulap sub scară', 'horizontal', 'body', t, baseH, 0, innerW, t, carcassD, t);
    // Laterale în trepte de înălțime + tăiere oblică pe uși
    for (let c = 0; c <= cols; c++) {
      const frac = 0.42 + (0.58 * c) / cols;
      const colH = Math.max(500, Math.round((H - baseH) * frac));
      const x = c === 0 ? 0 : c === cols ? W - t : t + c * colW + (c - 1) * t;
      push(
        'lat',
        c === 0 ? 'Lateral jos (sub scară)' : c === cols ? 'Lateral înalt' : `Despărțitor ${c}`,
        'vertical',
        'body',
        x,
        baseH,
        0,
        t,
        colH,
        carcassD,
        t,
      );
    }
    for (let c = 0; c < cols; c++) {
      const f0 = 0.42 + (0.58 * c) / cols;
      const f1 = 0.42 + (0.58 * (c + 1)) / cols;
      const hLeft = Math.max(450, Math.round((H - baseH) * f0));
      const hRight = Math.max(450, Math.round((H - baseH) * f1));
      const dx = gap + c * (colW + t);
      push(
        'usa',
        `Ușă oblică ${c + 1}`,
        'door_left',
        'front',
        dx,
        baseH + gap,
        carcassD,
        colW + t - 2 * gap,
        hLeft - 2 * gap,
        18,
        18,
        {
          doorOverlay: 'full',
          hingeAngleDeg: 110,
          handleStyle: 'push',
          grainGroup: 'G1',
          topSlopeMm: hRight - hLeft,
          frontGapMm: gap,
        },
      );
    }

    return {
      version: 1,
      templateId: 'custom-understairs',
      size: { widthMm: W, depthMm: D, heightMm: H },
      defaults: defs,
      parts,
    };
  }

  // custom-island (Etajeră / Insulă multifuncțională)
  const W = clampInt(size?.widthMm ?? 1600, MIN_BOARD_MM, MAX_BOARD_MM);
  const D = clampInt(size?.depthMm ?? 850, MIN_BOARD_MM, MAX_BOARD_MM);
  const H = clampInt(size?.heightMm ?? 900, MIN_BOARD_MM, MAX_BOARD_MM);
  const baseH = 100;
  const topT = 38;
  const carcassTop = H - topT;
  const carcassH = carcassTop - baseH;
  const overhang = Math.min(250, Math.round(D * 0.28));
  const carcassD = Math.max(200, D - overhang - 18);
  const innerW = W - 2 * t;
  const colW = Math.floor((innerW - t) / 2);
  const gap = defs.frontGapMm;

  push('blt', 'Blat insulă 38 mm', 'horizontal', 'top', 0, carcassTop, 0, W, topT, D, topT, {
    edges: edgePreset('all_2'),
  });
  push('soc', 'Soclu insulă', 'horizontal', 'body', t, 0, 20, innerW, baseH, carcassD - 40, 18);
  push('lat', 'Lateral stânga', 'vertical', 'body', 0, baseH, 0, t, carcassH, carcassD, t);
  push('lat', 'Lateral dreapta', 'vertical', 'body', W - t, baseH, 0, t, carcassH, carcassD, t);
  push('fnd', 'Fund insulă', 'horizontal', 'body', t, baseH, 0, innerW, t, carcassD, t);
  push(
    'div',
    'Despărțitor central',
    'vertical',
    'body',
    t + colW,
    baseH + t,
    4,
    t,
    carcassH - t,
    carcassD - 4,
    t,
  );
  push('spt', 'Panou spate insulă (decor)', 'back', 'body', 0, baseH, 0, W, carcassH, 18, 18, {
    backMount: 'applied',
  });
  // Zona stânga: 3 sertare
  const dh = Math.floor((carcassH - 4 * gap) / 3);
  for (let i = 0; i < 3; i++) {
    push(
      'drw',
      `Sertar insulă ${i + 1}`,
      'drawer',
      'front',
      gap,
      baseH + gap + i * (dh + gap),
      22,
      colW + t - 2 * gap,
      dh,
      carcassD - 4,
      18,
      {
        handleStyle: 'bar',
        frontGapMm: gap,
      },
    );
  }
  // Zona dreapta: 2 polițe deschise
  const rightX = t + colW + t;
  const rightW = W - t - rightX;
  for (let s = 1; s <= 2; s++) {
    const sy = baseH + t + Math.round(((carcassH - t) * s) / 3);
    push(
      'pol',
      `Poliță insulă ${s}`,
      'horizontal',
      'body',
      rightX,
      sy,
      20,
      rightW,
      18,
      carcassD - 25,
      18,
    );
  }

  return {
    version: 1,
    templateId: 'custom-island',
    size: { widthMm: W, depthMm: D, heightMm: H },
    defaults: defs,
    parts,
  };
}

// ───────────── Operații CRUD pe ansamblu ─────────────

export function addAssemblyPart(
  assembly: CustomAssembly,
  part: CustomAssemblyPart,
): CustomAssembly {
  return {
    ...assembly,
    parts: [...assembly.parts, part],
  };
}

export function updateAssemblyPart(
  assembly: CustomAssembly,
  partId: string,
  patch: Partial<Omit<CustomAssemblyPart, 'id'>>,
): CustomAssembly {
  return {
    ...assembly,
    parts: assembly.parts.map((p) => {
      if (p.id !== partId) return p;
      const next: CustomAssemblyPart = { ...p, ...patch };
      // Când se schimbă grosimea nominală, actualizăm și dimensiunea de pe axa grosimii
      if (patch.thicknessMm !== undefined && patch.thicknessMm !== p.thicknessMm) {
        const axis = partThicknessAxis(next);
        if (axis === 'x') next.widthMm = patch.thicknessMm;
        else if (axis === 'y') next.heightMm = patch.thicknessMm;
        else if (axis === 'z') next.depthMm = patch.thicknessMm;
      }
      return next;
    }),
  };
}

export function removeAssemblyPart(assembly: CustomAssembly, partId: string): CustomAssembly {
  return {
    ...assembly,
    parts: assembly.parts.filter((p) => p.id !== partId),
  };
}

export function duplicateAssemblyPart(
  assembly: CustomAssembly,
  partId: string,
  newId: string,
): { assembly: CustomAssembly; partId: string } | null {
  const src = assembly.parts.find((p) => p.id === partId);
  if (!src) return null;
  const axis = partThicknessAxis(src);
  const dx = axis === 'x' ? Math.min(200, Math.max(src.thicknessMm + 120, 200)) : 0;
  const dy = axis === 'y' ? Math.min(300, Math.max(src.thicknessMm + 180, 250)) : 0;
  const dz = axis === 'z' ? 0 : 0;
  const copy: CustomAssemblyPart = {
    ...JSON.parse(JSON.stringify(src)),
    id: newId,
    name: `${src.name} (copie)`,
    x: Math.min(Math.max(0, assembly.size.widthMm - src.widthMm), src.x + dx),
    y: Math.min(Math.max(0, assembly.size.heightMm - src.heightMm), src.y + dy),
    z: Math.min(Math.max(0, assembly.size.depthMm - src.depthMm), src.z + dz),
  };
  return {
    assembly: addAssemblyPart(assembly, copy),
    partId: newId,
  };
}

export function rotateAssemblyPart(assembly: CustomAssembly, partId: string): CustomAssembly {
  return updateAssemblyPart(assembly, partId, {
    rotationDeg: assembly.parts.find((p) => p.id === partId)?.rotationDeg === 90 ? 0 : 90,
  });
}

// ───────────── Snapping magnetic & Auto-Fit ─────────────

/**
 * Snapping magnetic inteligent: lipește piesa de fețele vecine (0 mm rost sau `frontGapMm` pentru fronturi),
 * limitele corpului (0..W/H/D) și centre/jumătăți/treimi ale spațiului dintre plăci.
 */
export function snapAssemblyPart(
  assembly: CustomAssembly,
  part: CustomAssemblyPart,
  thresholdMm = ASSEMBLY_SNAP_THRESHOLD_MM,
): AssemblySnapResult {
  const others = assembly.parts.filter((o) => o.id !== part.id);
  const b = partBounds(part);
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  const d = b.maxZ - b.minZ;
  const gap =
    isFrontPart(part.kind) || part.kind === 'drawer'
      ? (part.frontGapMm ?? assembly.defaults.frontGapMm)
      : 0;

  type Cand = { pos: number; dist: number; guide: AssemblySnapGuide };
  const bestAxis = (
    curMin: number,
    span: number,
    maxBound: number,
    axis: 'x' | 'y' | 'z',
    neighborRanges: Array<{ id: string; min: number; max: number }>,
  ): Cand | null => {
    let best: Cand | null = null;
    const consider = (pos: number, guide: AssemblySnapGuide) => {
      const dist = Math.abs(pos - curMin);
      if (dist <= thresholdMm && (!best || dist < best.dist)) {
        best = { pos: Math.round(pos), dist, guide };
      }
    };

    // Limite externe (0, maxBound, centru, treimi)
    consider(0, { axis, coordMm: 0, kind: 'bound' });
    consider(maxBound - span, { axis, coordMm: maxBound, kind: 'bound' });
    consider(Math.round((maxBound - span) / 2), {
      axis,
      coordMm: Math.round(maxBound / 2),
      kind: 'center',
    });
    consider(Math.round(maxBound / 3 - span / 2), {
      axis,
      coordMm: Math.round(maxBound / 3),
      kind: 'third',
    });
    consider(Math.round((2 * maxBound) / 3 - span / 2), {
      axis,
      coordMm: Math.round((2 * maxBound) / 3),
      kind: 'third',
    });

    // Fețe vecine (0 mm contact sau rost front)
    for (const n of neighborRanges) {
      consider(n.max + gap, { axis, coordMm: n.max, kind: 'face', targetPartId: n.id });
      consider(n.min - span - gap, { axis, coordMm: n.min, kind: 'face', targetPartId: n.id });
      consider(n.min, { axis, coordMm: n.min, kind: 'face', targetPartId: n.id });
      consider(n.max - span, { axis, coordMm: n.max, kind: 'face', targetPartId: n.id });
    }

    // Centre / treimi între perechi de vecini adiacenți
    const sorted = [...neighborRanges].sort((a, c) => a.min - c.min);
    for (let i = 0; i + 1 < sorted.length; i++) {
      const left = sorted[i]!;
      const right = sorted[i + 1]!;
      const clear = right.min - left.max;
      if (clear < span + 20) continue;
      consider(left.max + (clear - span) / 2, {
        axis,
        coordMm: Math.round(left.max + clear / 2),
        kind: 'center',
      });
      consider(left.max + clear / 3 - span / 2, {
        axis,
        coordMm: Math.round(left.max + clear / 3),
        kind: 'third',
      });
      consider(left.max + (2 * clear) / 3 - span / 2, {
        axis,
        coordMm: Math.round(left.max + (2 * clear) / 3),
        kind: 'third',
      });
    }

    return best;
  };

  const xNeighbors = others
    .filter((o) => {
      const ob = partBounds(o);
      return (
        ob.minY < b.maxY + 40 &&
        ob.maxY > b.minY - 40 &&
        ob.minZ < b.maxZ + 40 &&
        ob.maxZ > b.minZ - 40
      );
    })
    .map((o) => {
      const ob = partBounds(o);
      return { id: o.id, min: ob.minX, max: ob.maxX };
    });

  const yNeighbors = others
    .filter((o) => {
      const ob = partBounds(o);
      return (
        ob.minX < b.maxX + 40 &&
        ob.maxX > b.minX - 40 &&
        ob.minZ < b.maxZ + 40 &&
        ob.maxZ > b.minZ - 40
      );
    })
    .map((o) => {
      const ob = partBounds(o);
      return { id: o.id, min: ob.minY, max: ob.maxY };
    });

  const zNeighbors = others
    .filter((o) => {
      const ob = partBounds(o);
      return (
        ob.minX < b.maxX + 40 &&
        ob.maxX > b.minX - 40 &&
        ob.minY < b.maxY + 40 &&
        ob.maxY > b.minY - 40
      );
    })
    .map((o) => {
      const ob = partBounds(o);
      return { id: o.id, min: ob.minZ, max: ob.maxZ };
    });

  const cx = bestAxis(part.x, w, assembly.size.widthMm, 'x', xNeighbors);
  const cy = bestAxis(part.y, h, assembly.size.heightMm, 'y', yNeighbors);
  const cz = bestAxis(part.z, d, assembly.size.depthMm, 'z', zNeighbors);

  const guides: AssemblySnapGuide[] = [];
  if (cx) guides.push(cx.guide);
  if (cy) guides.push(cy.guide);
  if (cz) guides.push(cz.guide);

  return {
    part: {
      ...part,
      x: cx ? cx.pos : part.x,
      y: cy ? cy.pos : part.y,
      z: cz ? cz.pos : part.z,
    },
    snappedAxes: {
      ...(cx ? { x: true } : {}),
      ...(cy ? { y: true } : {}),
      ...(cz ? { z: true } : {}),
    },
    guides,
  };
}

/**
 * Auto-Fit inteligent între plăci vecine:
 * - Placă orizontală (poliță): găsește cele mai apropiate 2 verticale la stânga/dreapta și se încadrează exact la mm între fețele lor!
 * - Placă verticală (despărțitor): găsește cele mai apropiate 2 orizontale jos/sus și se încadrează exact la mm între fețele lor!
 * - Ușă / Sertar / Bară / Spate: se încadrează în celula detectată (cu rost configurabil la fronturi).
 */
export function autoFitPart(
  assembly: CustomAssembly,
  part: CustomAssemblyPart,
): CustomAssemblyPart {
  const others = assembly.parts.filter((o) => o.id !== part.id);
  const b = partBounds(part);
  const midX = (b.minX + b.maxX) / 2;
  const midY = (b.minY + b.maxY) / 2;
  const { widthMm: W, depthMm: D, heightMm: H } = assembly.size;

  const verticals = others.filter((o) => o.kind === 'vertical');
  const horizontals = others.filter((o) => o.kind === 'horizontal');
  const backs = others.filter((o) => o.kind === 'back');
  const backMaxZ = backs.length > 0 ? Math.max(...backs.map((bk) => partBounds(bk).maxZ)) : 0;

  if (part.kind === 'horizontal' || part.kind === 'rod') {
    let leftX = 0;
    let rightX = W;
    let carcassMaxZ = D;
    for (const v of verticals) {
      const vb = partBounds(v);
      if (vb.minY <= midY && vb.maxY >= midY) {
        if (vb.maxX <= midX && vb.maxX > leftX) leftX = vb.maxX;
        if (vb.minX >= midX && vb.minX < rightX) rightX = vb.minX;
        carcassMaxZ = Math.min(carcassMaxZ, vb.maxZ);
      }
    }
    const clearW = Math.max(MIN_BOARD_MM, rightX - leftX);
    if (part.kind === 'rod') {
      return {
        ...part,
        x: Math.round(leftX + 4),
        widthMm: Math.max(40, Math.round(clearW - 8)),
        z: Math.round((backMaxZ + carcassMaxZ) / 2 - part.depthMm / 2),
      };
    }
    const targetZ = backMaxZ;
    const targetD = Math.max(
      MIN_BOARD_MM,
      Math.round(carcassMaxZ - targetZ - (part.role === 'top' ? 0 : 10)),
    );
    return {
      ...part,
      x: Math.round(leftX),
      widthMm: Math.round(clearW),
      z: part.role === 'top' ? 0 : Math.round(targetZ),
      depthMm: part.role === 'top' ? D : targetD,
    };
  }

  if (part.kind === 'vertical') {
    let bottomY = 0;
    let topY = H;
    let carcassMaxZ = D;
    for (const h of horizontals) {
      const hb = partBounds(h);
      if (hb.minX <= midX && hb.maxX >= midX) {
        if (hb.maxY <= midY && hb.maxY > bottomY) bottomY = hb.maxY;
        if (hb.minY >= midY && hb.minY < topY) topY = hb.minY;
        carcassMaxZ = Math.min(carcassMaxZ, hb.maxZ);
      }
    }
    const clearH = Math.max(MIN_BOARD_MM, topY - bottomY);
    return {
      ...part,
      y: Math.round(bottomY),
      heightMm: Math.round(clearH),
      z: Math.round(backMaxZ),
      depthMm: Math.max(MIN_BOARD_MM, Math.round(carcassMaxZ - backMaxZ)),
    };
  }

  if (part.kind === 'back') {
    const margin = part.backMount === 'grooved' ? 12 : 3;
    return {
      ...part,
      x: margin,
      y: margin,
      z: part.backMount === 'grooved' ? 10 : 0,
      widthMm: Math.max(MIN_BOARD_MM, W - 2 * margin),
      heightMm: Math.max(MIN_BOARD_MM, H - 2 * margin),
      depthMm: part.thicknessMm,
    };
  }

  // Fronturi (uși / sertare): încadrează în celula curentă sau pe toată fața
  const gap = part.frontGapMm ?? assembly.defaults.frontGapMm;
  let leftX = 0;
  let rightX = W;
  let bottomY = 0;
  let topY = H;
  for (const v of verticals) {
    const vb = partBounds(v);
    if (vb.minY <= midY && vb.maxY >= midY) {
      if (vb.maxX <= midX && vb.maxX > leftX) leftX = vb.maxX;
      if (vb.minX >= midX && vb.minX < rightX) rightX = vb.minX;
    }
  }
  for (const h of horizontals) {
    const hb = partBounds(h);
    if (hb.minX <= midX && hb.maxX >= midX) {
      if (hb.maxY <= midY && hb.maxY > bottomY) bottomY = hb.maxY;
      if (hb.minY >= midY && hb.minY < topY) topY = hb.minY;
    }
  }
  const cw = Math.max(MIN_BOARD_MM, rightX - leftX - 2 * gap);
  const ch = Math.max(MIN_BOARD_MM, topY - bottomY - 2 * gap);
  if (part.kind === 'drawer') {
    return {
      ...part,
      x: Math.round(leftX + gap),
      y: Math.round(bottomY + gap),
      z: Math.round(backMaxZ + 15),
      widthMm: Math.round(cw),
      heightMm: Math.min(260, Math.round(ch)),
      depthMm: Math.max(150, Math.round(D - backMaxZ - 20)),
    };
  }
  return {
    ...part,
    x: Math.round(leftX + gap),
    y: Math.round(bottomY + gap),
    z: Math.max(0, D - part.thicknessMm),
    widthMm: Math.round(cw),
    heightMm: Math.round(ch),
    depthMm: part.thicknessMm,
  };
}

/** Creează o piesă de puzzle nouă cu dimensiuni inteligente, materiale reale și auto-fit / snap automat. */
export function createPartPreset(
  assembly: CustomAssembly,
  kind: CustomPartKind,
  id: string,
  options?: { cell?: InteriorCell; role?: CustomPartRole; name?: string },
): CustomAssemblyPart {
  const { widthMm: W, depthMm: D, heightMm: H } = assembly.size;
  const t = assembly.defaults.defaultThicknessMm;
  const gap = assembly.defaults.frontGapMm;
  const cell = options?.cell;

  const role: CustomPartRole =
    options?.role ??
    (kind === 'back'
      ? 'back'
      : isFrontPart(kind) || kind === 'drawer'
        ? kind === 'handle'
          ? 'hardware'
          : 'front'
        : kind === 'rod' || kind === 'leg'
          ? 'hardware'
          : 'body');

  const matSpec = getFurnitureMaterialSpec(resolvePartMaterialId(assembly, { role }));
  const thick =
    kind === 'back'
      ? 4
      : kind === 'door_glass'
        ? 20
        : kind === 'rod'
          ? 28
          : kind === 'leg'
            ? 40
            : kind === 'handle'
              ? 18
              : role === 'top'
                ? matSpec.defaultThicknessMm
                : t;
  const grain: GrainDirection = matSpec.hasGrain ? 'length' : 'none';
  const edges = defaultEdgesForKind(kind, role);
  const countOfKind = assembly.parts.filter((p) => p.kind === kind).length + 1;

  const mk = (
    defaultName: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    extra: Partial<CustomAssemblyPart> = {},
  ): CustomAssemblyPart => ({
    id,
    name: options?.name ?? `${defaultName} ${countOfKind}`,
    kind,
    role,
    x: Math.round(x),
    y: Math.round(y),
    z: Math.round(z),
    widthMm: Math.max(10, Math.round(w)),
    heightMm: Math.max(10, Math.round(h)),
    depthMm: Math.max(4, Math.round(d)),
    thicknessMm: thick,
    rotationDeg: 0,
    grain,
    edges,
    ...extra,
  });

  if (kind === 'horizontal') {
    const base = cell
      ? mk(
          'Poliță',
          cell.minX,
          Math.round((cell.minY + cell.maxY - thick) / 2),
          cell.minZ,
          cell.widthMm,
          thick,
          Math.max(MIN_BOARD_MM, cell.depthMm - 10),
        )
      : mk(
          role === 'top' ? 'Blat' : 'Poliță',
          0,
          role === 'top' ? Math.max(0, H - thick) : Math.round(H / 2 - thick / 2),
          0,
          W,
          thick,
          D,
        );
    return cell || role === 'top' ? base : autoFitPart(assembly, base);
  }

  if (kind === 'vertical') {
    if (assembly.parts.length === 0) {
      return mk('Lateral stânga', 0, 0, 0, thick, H, D);
    }
    const base = cell
      ? mk(
          'Montant vertical',
          Math.round((cell.minX + cell.maxX - thick) / 2),
          cell.minY,
          cell.minZ,
          thick,
          cell.heightMm,
          cell.depthMm,
        )
      : mk(
          'Montant vertical',
          Math.round(W / 2 - thick / 2),
          t,
          4,
          thick,
          Math.max(MIN_BOARD_MM, H - 2 * t),
          Math.max(MIN_BOARD_MM, D - 22),
        );
    return cell ? base : autoFitPart(assembly, base);
  }

  if (kind === 'back') {
    return autoFitPart(
      assembly,
      mk(
        'Panou spate PFL',
        3,
        3,
        0,
        Math.max(MIN_BOARD_MM, W - 6),
        Math.max(MIN_BOARD_MM, H - 6),
        4,
        {
          backMount: 'applied',
        },
      ),
    );
  }

  if (kind === 'drawer') {
    const base = cell
      ? mk(
          'Sertar',
          cell.minX + gap,
          cell.minY + gap,
          cell.minZ + 12,
          Math.max(MIN_BOARD_MM, cell.widthMm - 2 * gap),
          Math.min(200, Math.max(90, cell.heightMm - 2 * gap)),
          Math.max(150, cell.depthMm - 12),
          {
            handleStyle: 'bar',
            frontGapMm: gap,
          },
        )
      : mk(
          'Sertar',
          t + gap,
          t + gap,
          20,
          Math.max(MIN_BOARD_MM, W - 2 * t - 2 * gap),
          180,
          Math.max(180, D - 25),
          {
            handleStyle: 'bar',
            frontGapMm: gap,
          },
        );
    return base;
  }

  if (
    kind === 'door_left' ||
    kind === 'door_right' ||
    kind === 'door_double' ||
    kind === 'door_sliding' ||
    kind === 'door_glass'
  ) {
    const label =
      kind === 'door_left'
        ? 'Ușă stânga'
        : kind === 'door_right'
          ? 'Ușă dreapta'
          : kind === 'door_double'
            ? 'Ușă dublă'
            : kind === 'door_sliding'
              ? 'Ușă culisantă'
              : 'Ușă cu sticlă';
    const x = cell ? cell.minX + gap : gap;
    const y = cell ? cell.minY + gap : gap;
    const w = cell
      ? Math.max(MIN_BOARD_MM, cell.widthMm - 2 * gap)
      : Math.max(MIN_BOARD_MM, W - 2 * gap);
    const h = cell
      ? Math.max(MIN_BOARD_MM, cell.heightMm - 2 * gap)
      : Math.max(MIN_BOARD_MM, H - 2 * gap);
    return mk(label, x, y, Math.max(0, D - thick), w, h, thick, {
      handleStyle: kind === 'door_sliding' ? 'gola' : 'bar',
      frontGapMm: gap,
      ...(kind === 'door_glass' ? { glassMaterialId: 'mat.furn.glass-clear' } : {}),
    });
  }

  if (kind === 'rod') {
    const base = cell
      ? mk(
          'Bară haine',
          cell.minX + 4,
          cell.maxY - 80,
          Math.round((cell.minZ + cell.maxZ) / 2 - 14),
          Math.max(80, cell.widthMm - 8),
          28,
          28,
        )
      : mk(
          'Bară haine',
          t + 4,
          Math.max(100, H - 260),
          Math.round(D / 2 - 14),
          Math.max(100, W - 2 * t - 8),
          28,
          28,
        );
    return cell ? base : autoFitPart(assembly, base);
  }

  if (kind === 'leg') {
    return mk(
      'Picioare / Cadru metalic',
      25,
      0,
      25,
      Math.max(80, W - 50),
      120,
      Math.max(80, D - 50),
    );
  }

  if (kind === 'filler') {
    return mk('Blindă compensare', 0, 0, Math.max(0, D - thick), 50, H, thick);
  }

  // handle
  return mk(
    'Mâner profil',
    Math.round(W / 2 - 80),
    Math.round(H / 2 - 10),
    Math.max(0, D - 18),
    160,
    20,
    18,
    {
      handleStyle: 'bar',
    },
  );
}

// ───────────── Detectare celule interioare & Împărțire rapidă (Quick Split) ─────────────

/** Detectează golurile / celulele interioare delimitate de plăcile verticale și orizontale. */
export function detectInteriorCells(assembly: CustomAssembly): InteriorCell[] {
  const { widthMm: W, depthMm: D, heightMm: H } = assembly.size;
  const xCuts = new Set<number>([0, W]);
  const yCuts = new Set<number>([0, H]);

  const verticals = assembly.parts.filter((p) => p.kind === 'vertical');
  const horizontals = assembly.parts.filter((p) => p.kind === 'horizontal');
  const backs = assembly.parts.filter((p) => p.kind === 'back');
  const minZ = backs.length > 0 ? Math.max(...backs.map((b) => partBounds(b).maxZ)) : 0;
  const carcassMaxZ =
    verticals.length > 0
      ? Math.max(...verticals.map((v) => partBounds(v).maxZ))
      : horizontals.length > 0
        ? Math.max(...horizontals.map((h) => partBounds(h).maxZ))
        : D;

  for (const v of verticals) {
    const vb = partBounds(v);
    if (vb.minX > 0 && vb.minX < W) xCuts.add(vb.minX);
    if (vb.maxX > 0 && vb.maxX < W) xCuts.add(vb.maxX);
  }
  for (const h of horizontals) {
    const hb = partBounds(h);
    if (hb.minY > 0 && hb.minY < H) yCuts.add(hb.minY);
    if (hb.maxY > 0 && hb.maxY < H) yCuts.add(hb.maxY);
  }

  const xs = [...xCuts].sort((a, b) => a - b);
  const ys = [...yCuts].sort((a, b) => a - b);
  const cells: InteriorCell[] = [];
  let idx = 0;

  for (let xi = 0; xi + 1 < xs.length; xi++) {
    const x0 = xs[xi]!;
    const x1 = xs[xi + 1]!;
    const cw = x1 - x0;
    if (cw < 80) continue;
    for (let yi = 0; yi + 1 < ys.length; yi++) {
      const y0 = ys[yi]!;
      const y1 = ys[yi + 1]!;
      const ch = y1 - y0;
      if (ch < 80) continue;

      // Verifică să nu fie ocupată chiar de o placă structurală (verticală/orizontală)
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      const occupiedByBoard = assembly.parts.some((p) => {
        if (p.kind !== 'vertical' && p.kind !== 'horizontal') return false;
        const pb = partBounds(p);
        return cx > pb.minX + 1 && cx < pb.maxX - 1 && cy > pb.minY + 1 && cy < pb.maxY - 1;
      });
      if (occupiedByBoard) continue;

      idx++;
      cells.push({
        id: `cell-${idx}`,
        label: `Zona ${idx} (${cw}×${ch} mm)`,
        minX: x0,
        maxX: x1,
        minY: y0,
        maxY: y1,
        minZ,
        maxZ: carcassMaxZ,
        widthMm: cw,
        heightMm: ch,
        depthMm: Math.max(MIN_BOARD_MM, carcassMaxZ - minZ),
      });
    }
  }
  return cells;
}

export type CellSplitAction = 'vertical_zones' | 'horizontal_shelves' | 'drawers' | 'doors';

/** Împarte rapid o celulă interioară: N zone verticale, N polițe egal distanțate, N sertare sau uși. */
export function splitCell(
  assembly: CustomAssembly,
  cell: InteriorCell,
  action: CellSplitAction,
  count: number,
  genId: () => string,
): CustomAssembly {
  const n = clampInt(count, 1, 10);
  const t = assembly.defaults.defaultThicknessMm;
  const gap = assembly.defaults.frontGapMm;
  let next = assembly;

  if (action === 'vertical_zones' && n >= 2) {
    const zoneW = (cell.widthMm - (n - 1) * t) / n;
    if (zoneW < 40) return assembly;
    for (let i = 1; i < n; i++) {
      const x = Math.round(cell.minX + i * zoneW + (i - 1) * t);
      const part = createPartPreset(next, 'vertical', genId(), {
        cell,
        name: `Despărțitor ${i}`,
      });
      part.x = x;
      part.widthMm = t;
      part.thicknessMm = t;
      part.y = cell.minY;
      part.heightMm = cell.heightMm;
      part.z = cell.minZ;
      part.depthMm = Math.max(MIN_BOARD_MM, cell.depthMm - 6);
      next = addAssemblyPart(next, part);
    }
    return next;
  }

  if (action === 'horizontal_shelves') {
    const step = (cell.heightMm - n * t) / (n + 1);
    if (step < 40) return assembly;
    for (let i = 1; i <= n; i++) {
      const y = Math.round(cell.minY + i * step + (i - 1) * t);
      const part = createPartPreset(next, 'horizontal', genId(), {
        cell,
        name: `Poliță ${i}`,
      });
      part.x = cell.minX;
      part.widthMm = cell.widthMm;
      part.y = y;
      part.heightMm = t;
      part.thicknessMm = t;
      part.z = cell.minZ;
      part.depthMm = Math.max(MIN_BOARD_MM, cell.depthMm - 15);
      next = addAssemblyPart(next, part);
    }
    return next;
  }

  if (action === 'drawers') {
    const dh = Math.floor((cell.heightMm - (n + 1) * gap) / n);
    if (dh < 60) return assembly;
    for (let i = 0; i < n; i++) {
      const part = createPartPreset(next, 'drawer', genId(), {
        cell,
        name: `Sertar ${i + 1}`,
      });
      part.x = cell.minX + gap;
      part.widthMm = Math.max(MIN_BOARD_MM, cell.widthMm - 2 * gap);
      part.y = cell.minY + gap + i * (dh + gap);
      part.heightMm = dh;
      part.z = cell.minZ + 12;
      part.depthMm = Math.max(120, assembly.size.depthMm - cell.minZ - 12);
      next = addAssemblyPart(next, part);
    }
    return next;
  }

  // doors (1 = door_left, 2 = door_double sau n uși)
  if (n === 1) {
    const part = createPartPreset(next, 'door_left', genId(), { cell, name: 'Ușă' });
    return addAssemblyPart(next, part);
  }
  const dw = Math.floor((cell.widthMm - (n + 1) * gap) / n);
  if (dw < 60) return assembly;
  for (let i = 0; i < n; i++) {
    const kind: CustomPartKind = i % 2 === 0 ? 'door_left' : 'door_right';
    const part = createPartPreset(next, kind, genId(), { cell, name: `Ușă ${i + 1}` });
    part.x = cell.minX + gap + i * (dw + gap);
    part.widthMm = dw;
    part.y = cell.minY + gap;
    part.heightMm = Math.max(MIN_BOARD_MM, cell.heightMm - 2 * gap);
    next = addAssemblyPart(next, part);
  }
  return next;
}

// ───────────── Detectare coliziuni & Auto-Trim ─────────────

function ignoresCollision(a: CustomAssemblyPart, b: CustomAssemblyPart): boolean {
  if (a.kind === 'handle' || b.kind === 'handle') return true;
  if (a.kind === 'leg' || b.kind === 'leg') return true;
  if (a.kind === 'door_sliding' && b.kind === 'door_sliding') return true;
  // Un spate aplicat poate atinge/depăși ușor lateralele dacă e în canal
  if (
    (a.kind === 'back' && a.backMount === 'grooved') ||
    (b.kind === 'back' && b.backMount === 'grooved')
  ) {
    return true;
  }
  return false;
}

/** Detectează perechile de plăci care se intersectează neintenționat (suprapunere strictă > 1 mm pe toate 3 axele). */
export function detectCollisions(assembly: CustomAssembly): CollisionPair[] {
  const collisions: CollisionPair[] = [];
  const list = assembly.parts;
  for (let i = 0; i < list.length; i++) {
    const a = list[i]!;
    const ba = partBounds(a);
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j]!;
      if (ignoresCollision(a, b)) continue;
      const bb = partBounds(b);
      const ox = Math.min(ba.maxX, bb.maxX) - Math.max(ba.minX, bb.minX);
      const oy = Math.min(ba.maxY, bb.maxY) - Math.max(ba.minY, bb.minY);
      const oz = Math.min(ba.maxZ, bb.maxZ) - Math.max(ba.minZ, bb.minZ);
      if (ox > 1 && oy > 1 && oz > 1) {
        collisions.push({
          idA: a.id,
          idB: b.id,
          nameA: a.name,
          nameB: b.name,
          overlapMm: { x: Math.round(ox), y: Math.round(oy), z: Math.round(oz) },
        });
      }
    }
  }
  return collisions;
}

/** Ajustează automat (trim) o piesă sau toate piesele cu coliziuni la fața vecină, eliminând suprapunerile. */
export function autoTrimCollisions(
  assembly: CustomAssembly,
  targetPartId?: string,
): CustomAssembly {
  const parts = assembly.parts.map((p) => ({ ...p }));
  const findPart = (id: string) => parts.find((p) => p.id === id);

  const trimOne = (mover: CustomAssemblyPart, fixed: CustomAssemblyPart) => {
    const bm = partBounds(mover);
    const bf = partBounds(fixed);
    const ox = Math.min(bm.maxX, bf.maxX) - Math.max(bm.minX, bf.minX);
    const oy = Math.min(bm.maxY, bf.maxY) - Math.max(bm.minY, bf.minY);
    const oz = Math.min(bm.maxZ, bf.maxZ) - Math.max(bm.minZ, bf.minZ);
    if (ox <= 1 || oy <= 1 || oz <= 1) return;

    const thickAxis = partThicknessAxis(mover);
    // Preferă scurtarea pe o axă care NU e grosimea reală a plăcii!
    const candidates: Array<{ axis: 'x' | 'y' | 'z'; overlap: number }> = [
      { axis: 'x' as const, overlap: ox },
      { axis: 'y' as const, overlap: oy },
      { axis: 'z' as const, overlap: oz },
    ].sort((a, b) => {
      const aIsThick = a.axis === thickAxis ? 1 : 0;
      const bIsThick = b.axis === thickAxis ? 1 : 0;
      if (aIsThick !== bIsThick) return aIsThick - bIsThick;
      return a.overlap - b.overlap;
    });

    const pick = candidates[0]!.axis;
    if (pick === 'x') {
      const centerM = (bm.minX + bm.maxX) / 2;
      const centerF = (bf.minX + bf.maxX) / 2;
      if (mover.rotationDeg === 0 && thickAxis !== 'x') {
        if (centerM < centerF) {
          mover.widthMm = Math.max(MIN_BOARD_MM, bf.minX - bm.minX);
        } else {
          const newX = bf.maxX;
          mover.widthMm = Math.max(MIN_BOARD_MM, bm.maxX - newX);
          mover.x = newX;
        }
      } else {
        mover.x = centerM < centerF ? bf.minX - (bm.maxX - bm.minX) : bf.maxX;
      }
    } else if (pick === 'y') {
      const centerM = (bm.minY + bm.maxY) / 2;
      const centerF = (bf.minY + bf.maxY) / 2;
      if (thickAxis !== 'y') {
        if (centerM < centerF) {
          mover.heightMm = Math.max(MIN_BOARD_MM, bf.minY - bm.minY);
        } else {
          const newY = bf.maxY;
          mover.heightMm = Math.max(MIN_BOARD_MM, bm.maxY - newY);
          mover.y = newY;
        }
      } else {
        mover.y = centerM < centerF ? Math.max(0, bf.minY - mover.heightMm) : bf.maxY;
      }
    } else {
      const centerM = (bm.minZ + bm.maxZ) / 2;
      const centerF = (bf.minZ + bf.maxZ) / 2;
      if (mover.rotationDeg === 0 && thickAxis !== 'z') {
        if (centerM < centerF) {
          mover.depthMm = Math.max(MIN_BOARD_MM, bf.minZ - bm.minZ);
        } else {
          const newZ = bf.maxZ;
          mover.depthMm = Math.max(MIN_BOARD_MM, bm.maxZ - newZ);
          mover.z = newZ;
        }
      } else {
        mover.z = centerM < centerF ? Math.max(0, bf.minZ - (bm.maxZ - bm.minZ)) : bf.maxZ;
      }
    }
  };

  for (let pass = 0; pass < 3; pass++) {
    const cols = detectCollisions({ ...assembly, parts });
    if (cols.length === 0) break;
    let changed = false;
    for (const c of cols) {
      if (targetPartId && c.idA !== targetPartId && c.idB !== targetPartId) continue;
      const a = findPart(c.idA);
      const b = findPart(c.idB);
      if (!a || !b) continue;
      const mover = targetPartId === a.id ? a : targetPartId === b.id ? b : b;
      const fixed = mover === a ? b : a;
      trimOne(mover, fixed);
      changed = true;
    }
    if (!changed) break;
  }

  return { ...assembly, parts };
}

// ───────────── Redimensionare globală inteligentă (Parametric Resize) ─────────────

/**
 * Redimensionează întreaga mobilă la dimensiunile noi `(widthMm, depthMm, heightMm)`
 * păstrând EXACT grosimea reală (`thicknessMm`) a fiecărei plăci!
 * (ex. o placă de 18 mm rămâne 18 mm, nu se deformează la 23,4 mm).
 */
export function resizeAssemblySmart(
  assembly: CustomAssembly,
  nextSize: Partial<ObjectSize>,
): CustomAssembly {
  const oldW = assembly.size.widthMm;
  const oldD = assembly.size.depthMm;
  const oldH = assembly.size.heightMm;

  const newW = clampInt(nextSize.widthMm ?? oldW, MIN_BOARD_MM, MAX_BOARD_MM);
  const newD = clampInt(nextSize.depthMm ?? oldD, MIN_BOARD_MM, MAX_BOARD_MM);
  const newH = clampInt(nextSize.heightMm ?? oldH, MIN_BOARD_MM, MAX_BOARD_MM);

  if (newW === oldW && newD === oldD && newH === oldH) return assembly;

  /**
   * Mapează o coordonată pe o axă păstrând distanțele de la capete (margini de grosime placă / rost)
   * și scalând interiorul proporțional.
   */
  const scaleSpan = (
    pos: number,
    span: number,
    oldTotal: number,
    newTotal: number,
    preserveThickness: boolean,
    fixedThickness: number,
  ): { pos: number; span: number } => {
    const delta = newTotal - oldTotal;
    if (delta === 0) return { pos, span };

    if (preserveThickness) {
      const t = fixedThickness;
      // Ancorat la marginea inferioară (ex. lateral stânga, fund, spate)
      if (pos <= t + 25) {
        return { pos, span: t };
      }
      // Ancorat la marginea superioară (ex. lateral dreapta, capac, ușă față)
      const distFromEnd = oldTotal - (pos + span);
      if (distFromEnd <= t + 35) {
        return { pos: Math.max(0, Math.round(newTotal - distFromEnd - t)), span: t };
      }
      // Element interior (ex. despărțitor sau poliță intermediară): repoziționare proporțională, grosime păstrată exact!
      const centerRatio = (pos + span / 2) / Math.max(1, oldTotal);
      const nextPos = Math.round(centerRatio * newTotal - t / 2);
      return {
        pos: clampInt(nextPos, 0, Math.max(0, newTotal - t)),
        span: t,
      };
    }

    // Axa nu este grosime: păstrăm decalajele fixe față de margini dacă piesa acoperă aproape tot capătul,
    // altfel scalăm proporțional punctele de capăt!
    const distFromEnd = oldTotal - (pos + span);
    const anchoredStart = pos <= 45;
    const anchoredEnd = distFromEnd <= 45;
    if (anchoredStart && anchoredEnd) {
      return {
        pos,
        span: Math.max(10, Math.round(newTotal - pos - distFromEnd)),
      };
    }
    const scale = newTotal / Math.max(1, oldTotal);
    const nextStart = anchoredStart ? pos : Math.round(pos * scale);
    const nextEnd = anchoredEnd ? newTotal - distFromEnd : Math.round((pos + span) * scale);
    return {
      pos: Math.max(0, nextStart),
      span: Math.max(10, nextEnd - nextStart),
    };
  };

  const parts = assembly.parts.map((p) => {
    const thickAxis = partThicknessAxis(p);
    const isRot = p.rotationDeg === 90;
    const effW = isRot ? p.depthMm : p.widthMm;
    const effD = isRot ? p.widthMm : p.depthMm;

    const sx = scaleSpan(p.x, effW, oldW, newW, thickAxis === 'x', p.thicknessMm);
    const sy = scaleSpan(p.y, p.heightMm, oldH, newH, thickAxis === 'y', p.thicknessMm);
    const sz = scaleSpan(p.z, effD, oldD, newD, thickAxis === 'z', p.thicknessMm);

    return {
      ...p,
      x: sx.pos,
      y: sy.pos,
      z: sz.pos,
      widthMm: isRot ? sz.span : sx.span,
      heightMm: sy.span,
      depthMm: isRot ? sx.span : sz.span,
    };
  });

  return {
    ...assembly,
    size: { widthMm: newW, depthMm: newD, heightMm: newH },
    parts,
  };
}

/**
 * Generează o linie completă de bucătărie „perete-perete” (Wall-to-Wall Kitchen Designer):
 * - Blat continuu comun (38 mm) + soclu continuu (100 mm)
 * - Corpuri inferioare modulare (600–800 mm: sertare Metalbox, chiuvetă cu decupaj, plită)
 * - Corpuri suspendate superioare (H=720 mm) cu canal bandă LED încastrat
 * - Coloană electrocasnice (600 mm) la capăt dacă peretele >= 2400 mm + fâșii de compensare (blinde)
 */
export function buildWallToWallKitchen(
  wallLengthMm: number,
  heightMm = 2300,
  defaults?: Partial<CustomAssemblyDefaults>,
): CustomAssembly {
  const W = clampInt(wallLengthMm, 1200, MAX_BOARD_MM);
  const D = 600;
  const H = clampInt(heightMm, 2100, 3000);
  const defs = createDefaultAssemblyDefaults(defaults);
  const t = defs.defaultThicknessMm;
  const gap = defs.frontGapMm;
  const baseH = 100;
  const worktopH = 38;
  const baseTop = 900 - worktopH;
  const baseCarcassH = baseTop - baseH;
  const baseCarcassD = D - 18;
  const wallCabY = 1480;
  const wallCabH = Math.min(820, Math.max(600, H - wallCabY));
  const wallCabD = 340;
  const hasTower = W >= 2400;
  const towerW = hasTower ? 600 : 0;
  const fillerW = 40;
  const runW = Math.max(600, W - towerW - fillerW);
  const modCount = Math.max(1, Math.min(6, Math.round(runW / 650)));
  const modW = Math.floor(runW / modCount);
  const parts: CustomAssemblyPart[] = [];
  let seq = 0;
  const id = (p: string) => `${p}${++seq}`;

  const add = (part: Omit<CustomAssemblyPart, 'id'> & { prefix: string }) => {
    const { prefix, ...rest } = part;
    parts.push({ id: id(prefix), ...rest });
  };

  // Blindă compensare perete stânga (40 mm)
  add({
    prefix: 'fil',
    name: 'Blindă compensare perete stânga',
    kind: 'filler',
    role: 'front',
    x: 0,
    y: baseH,
    z: baseCarcassD,
    widthMm: fillerW,
    heightMm: baseCarcassH,
    depthMm: 18,
    thicknessMm: 18,
    rotationDeg: 0,
    grain: 'length',
    edges: edgePreset('all_2'),
  });

  // Soclu continuu comun & Blat continuu comun 38 mm (cu decupaj chiuvetă + plită)
  add({
    prefix: 'soc',
    name: 'Soclu continuu bucătărie',
    kind: 'horizontal',
    role: 'body',
    x: fillerW,
    y: 0,
    z: baseCarcassD - 48,
    widthMm: runW,
    heightMm: baseH,
    depthMm: 18,
    thicknessMm: 18,
    rotationDeg: 0,
    grain: 'length',
    edges: edgePreset('front_only'),
  });
  add({
    prefix: 'blt',
    name: 'Blat continuu bucătărie 38 mm',
    kind: 'horizontal',
    role: 'top',
    x: fillerW,
    y: baseTop,
    z: 0,
    widthMm: runW,
    heightMm: worktopH,
    depthMm: D,
    thicknessMm: worktopH,
    rotationDeg: 0,
    grain: 'length',
    edges: edgePreset('front_sides'),
    cutouts:
      runW >= 1400
        ? [
            { id: id('cut'), kind: 'sink', xMm: 80, yMm: 60, widthMm: 520, heightMm: 460 },
            {
              id: id('cut'),
              kind: 'hob',
              xMm: Math.max(660, runW - 640),
              yMm: 60,
              widthMm: 560,
              heightMm: 490,
            },
          ]
        : [
            {
              id: id('cut'),
              kind: 'sink',
              xMm: 60,
              yMm: 60,
              widthMm: Math.min(480, runW - 120),
              heightMm: 440,
            },
          ],
  });

  // Module inferioare + suspendate aliniate pe aceeași grilă
  for (let i = 0; i < modCount; i++) {
    const mx = fillerW + i * modW;
    const mw = i === modCount - 1 ? fillerW + runW - mx : modW;
    const innerW = Math.max(100, mw - 2 * t);

    // Corp bază
    add({
      prefix: 'blat',
      name: `Lateral bază ${i + 1} St`,
      kind: 'vertical',
      role: 'body',
      x: mx,
      y: baseH,
      z: 0,
      widthMm: t,
      heightMm: baseCarcassH,
      depthMm: baseCarcassD,
      thicknessMm: t,
      rotationDeg: 0,
      grain: 'length',
      edges: defaultEdgesForKind('vertical', 'body'),
    });
    add({
      prefix: 'blat',
      name: `Lateral bază ${i + 1} Dr`,
      kind: 'vertical',
      role: 'body',
      x: mx + mw - t,
      y: baseH,
      z: 0,
      widthMm: t,
      heightMm: baseCarcassH,
      depthMm: baseCarcassD,
      thicknessMm: t,
      rotationDeg: 0,
      grain: 'length',
      edges: defaultEdgesForKind('vertical', 'body'),
    });
    add({
      prefix: 'bfnd',
      name: `Fund bază ${i + 1}`,
      kind: 'horizontal',
      role: 'body',
      x: mx + t,
      y: baseH,
      z: 0,
      widthMm: innerW,
      heightMm: t,
      depthMm: baseCarcassD,
      thicknessMm: t,
      rotationDeg: 0,
      grain: 'length',
      edges: edgePreset('front_only'),
    });
    if (i === 0) {
      // Modul chiuvetă cu 2 uși
      add({
        prefix: 'busa',
        name: `Uși mască chiuvetă`,
        kind: 'door_double',
        role: 'front',
        x: mx + gap,
        y: baseH + gap,
        z: baseCarcassD,
        widthMm: mw - 2 * gap,
        heightMm: baseCarcassH - 2 * gap,
        depthMm: 18,
        thicknessMm: 18,
        rotationDeg: 0,
        grain: 'length',
        edges: edgePreset('all_2'),
        handleStyle: 'gola',
        doorOverlay: 'full',
        hingeAngleDeg: 110,
      });
    } else {
      // Modul 3 sertare Metalbox cu continuitate de fibră
      const dh = Math.floor((baseCarcassH - 4 * gap) / 3);
      for (let dIdx = 0; dIdx < 3; dIdx++) {
        add({
          prefix: 'bdrw',
          name: `Sertar M${i + 1}.${dIdx + 1}`,
          kind: 'drawer',
          role: 'front',
          x: mx + gap,
          y: baseH + gap + dIdx * (dh + gap),
          z: 24,
          widthMm: mw - 2 * gap,
          heightMm: dh,
          depthMm: D - 24,
          thicknessMm: 18,
          rotationDeg: 0,
          grain: 'length',
          grainGroup: `G${i + 1}`,
          drawerSystem: 'metalbox_16',
          edges: edgePreset('all_2'),
          handleStyle: 'gola',
        });
      }
    }

    // Corp suspendat superior + canal bandă LED încastrat în fund
    add({
      prefix: 'slat',
      name: `Lateral suspendat ${i + 1} St`,
      kind: 'vertical',
      role: 'body',
      x: mx,
      y: wallCabY,
      z: 0,
      widthMm: t,
      heightMm: wallCabH,
      depthMm: wallCabD - 18,
      thicknessMm: t,
      rotationDeg: 0,
      grain: 'length',
      edges: defaultEdgesForKind('vertical', 'body'),
    });
    add({
      prefix: 'slat',
      name: `Lateral suspendat ${i + 1} Dr`,
      kind: 'vertical',
      role: 'body',
      x: mx + mw - t,
      y: wallCabY,
      z: 0,
      widthMm: t,
      heightMm: wallCabH,
      depthMm: wallCabD - 18,
      thicknessMm: t,
      rotationDeg: 0,
      grain: 'length',
      edges: defaultEdgesForKind('vertical', 'body'),
    });
    add({
      prefix: 'sfnd',
      name: `Fund suspendat ${i + 1} (cu canal LED)`,
      kind: 'horizontal',
      role: 'body',
      x: mx + t,
      y: wallCabY,
      z: 0,
      widthMm: innerW,
      heightMm: t,
      depthMm: wallCabD - 18,
      thicknessMm: t,
      rotationDeg: 0,
      grain: 'length',
      edges: edgePreset('front_only'),
      cutouts: [
        {
          id: id('led'),
          kind: 'led_channel',
          xMm: 20,
          yMm: 20,
          widthMm: Math.max(100, innerW - 40),
          heightMm: 17,
          depthMm: 8,
        },
      ],
    });
    add({
      prefix: 'scap',
      name: `Capac suspendat ${i + 1}`,
      kind: 'horizontal',
      role: 'body',
      x: mx + t,
      y: wallCabY + wallCabH - t,
      z: 0,
      widthMm: innerW,
      heightMm: t,
      depthMm: wallCabD - 18,
      thicknessMm: t,
      rotationDeg: 0,
      grain: 'length',
      edges: edgePreset('front_only'),
    });
    add({
      prefix: 'susa',
      name: `Ușă suspendat ${i + 1}`,
      kind: i % 2 === 0 ? 'door_left' : 'door_right',
      role: 'front',
      x: mx + gap,
      y: wallCabY + gap,
      z: wallCabD - 18,
      widthMm: mw - 2 * gap,
      heightMm: wallCabH - 2 * gap,
      depthMm: 18,
      thicknessMm: 18,
      rotationDeg: 0,
      grain: 'length',
      edges: edgePreset('all_2'),
      handleStyle: 'push',
      doorOverlay: 'full',
      hingeAngleDeg: 110,
    });
  }

  // Coloană electrocasnice în capătul drept (dacă peretele >= 2400 mm)
  if (hasTower) {
    const tx = fillerW + runW;
    const tw = W - tx;
    const tInnerW = Math.max(100, tw - 2 * t);
    add({
      prefix: 'tlat',
      name: 'Lateral coloană St',
      kind: 'vertical',
      role: 'body',
      x: tx,
      y: baseH,
      z: 0,
      widthMm: t,
      heightMm: H - baseH,
      depthMm: baseCarcassD,
      thicknessMm: t,
      rotationDeg: 0,
      grain: 'length',
      edges: defaultEdgesForKind('vertical', 'body'),
    });
    add({
      prefix: 'tlat',
      name: 'Lateral coloană Dr',
      kind: 'vertical',
      role: 'body',
      x: W - t,
      y: baseH,
      z: 0,
      widthMm: t,
      heightMm: H - baseH,
      depthMm: baseCarcassD,
      thicknessMm: t,
      rotationDeg: 0,
      grain: 'length',
      edges: defaultEdgesForKind('vertical', 'body'),
    });
    add({
      prefix: 'tcap',
      name: 'Capac coloană cuptor',
      kind: 'horizontal',
      role: 'body',
      x: tx + t,
      y: H - t,
      z: 50,
      widthMm: tInnerW,
      heightMm: t,
      depthMm: baseCarcassD - 50,
      thicknessMm: t,
      rotationDeg: 0,
      grain: 'length',
      edges: edgePreset('front_only'),
    });
    add({
      prefix: 'tusa',
      name: 'Ușă coloană frigider/cuptor',
      kind: 'door_right',
      role: 'front',
      x: tx + gap,
      y: baseH + gap,
      z: baseCarcassD,
      widthMm: tw - 2 * gap,
      heightMm: H - baseH - 2 * gap,
      depthMm: 18,
      thicknessMm: 18,
      rotationDeg: 0,
      grain: 'length',
      edges: edgePreset('all_2'),
      handleStyle: 'gola',
      doorOverlay: 'full',
      hingeAngleDeg: 110,
    });
  }

  return {
    version: 1,
    templateId: 'custom-wall-kitchen',
    size: { widthMm: W, depthMm: D, heightMm: H },
    defaults: defs,
    parts,
  };
}
