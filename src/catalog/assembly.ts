// Conversie pură a unui `CustomAssembly` (placă cu placă) în primitive `Part` pentru:
// - Previzualizarea 3D interactivă (Puzzle Viewer, cu selecție per placă și mod explodat)
// - Scena 3D principală (Viewer3D)
// - Miniaturi SVG izometrice (`buildPreview` / `ItemPreview`)
// - Export 3D (GLB / OBJ / STL)
// Pur: fără React, Three, DOM sau Node.
import {
  isFrontPart,
  partBounds,
  resolvePartMaterialId,
  type CustomAssembly,
  type CustomPartKind,
  type CustomPartRole,
  type GrainDirection,
} from '@/domain';
import type { ColorRole, Part, PartShape } from './parts';

export interface AssemblyRenderPart extends Part {
  partId: string;
  partName: string;
  kind: CustomPartKind;
  role: CustomPartRole;
  materialId: string;
  grain: GrainDirection;
  isFront: boolean;
  subRole: 'board' | 'frame' | 'glass' | 'handle' | 'rail' | 'hardware' | 'led';
  /** Diferență de înălțime stânga-dreapta în metri pentru plăci tăiate oblic (sub scară/mansardă). */
  topSlopeM?: number;
  /** Rotație în jurul axei Y (radiani) pentru uși batante deschise interactiv. */
  rotYRad?: number;
}

export interface AssemblyRenderOptions {
  hideFronts?: boolean;
  /** Factor explodat Puzzle: 0 (asamblat) .. 100 (complet explodat). */
  explodePct?: number;
  /** Deschidere interactivă uși & sertare: 0 (închis) .. 100 (complet deschis). */
  openFrontsPct?: number;
}

const clampPos = (v: number): number => (v > 1e-4 ? v : 1e-4);

function roleToColorRole(role: CustomPartRole, subRole: AssemblyRenderPart['subRole']): ColorRole {
  if (subRole === 'glass') return 'glass';
  if (subRole === 'handle' || subRole === 'rail' || subRole === 'hardware') return 'metal';
  switch (role) {
    case 'front':
      return 'accent';
    case 'top':
      return 'wood';
    case 'back':
      return 'light';
    case 'hardware':
      return 'metal';
    default:
      return 'body';
  }
}

/**
 * Transformă un `CustomAssembly` în lista completă de primitive `AssemblyRenderPart[]` (metri, centrat X/Z, Y>=0).
 * Fiecare primitivă păstrează `partId` și `materialId` pentru selecție directă în 3D și randare PBR fidelă.
 */
export function assemblyToParts(
  assembly: CustomAssembly,
  opts: AssemblyRenderOptions = {},
): AssemblyRenderPart[] {
  const hideFronts = Boolean(opts.hideFronts);
  const explode = Math.max(0, Math.min(100, opts.explodePct ?? 0)) / 100;
  const openRatio = Math.max(0, Math.min(100, opts.openFrontsPct ?? 0)) / 100;
  const W = assembly.size.widthMm / 1000;
  const H = assembly.size.heightMm / 1000;
  const D = assembly.size.depthMm / 1000;
  const spread = explode * Math.max(0.28, Math.min(0.65, Math.max(W, H, D) * 0.24));

  const out: AssemblyRenderPart[] = [];
  const bodyMatId = assembly.defaults.bodyMaterialId;
  const backMatId = assembly.defaults.backMaterialId;
  const hwMatId = assembly.defaults.hardwareMaterialId;

  const pushBox = (
    partId: string,
    partName: string,
    kind: CustomPartKind,
    role: CustomPartRole,
    materialId: string,
    grain: GrainDirection,
    isFront: boolean,
    subRole: AssemblyRenderPart['subRole'],
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    offset: readonly [number, number, number],
    shape: PartShape = 'box',
    axis?: 'x' | 'y' | 'z',
    extra?: { topSlopeM?: number; rotYRad?: number },
  ) => {
    const sx = x1 - x0;
    const sy = y1 - y0;
    const sz = z1 - z0;
    if (sx <= 1e-5 || sy <= 1e-5 || sz <= 1e-5) return;
    out.push({
      shape,
      center: [
        (x0 + x1) / 2 - W / 2 + offset[0],
        (y0 + y1) / 2 + offset[1],
        (z0 + z1) / 2 - D / 2 + offset[2],
      ],
      size: [clampPos(sx), clampPos(sy), clampPos(sz)],
      color: roleToColorRole(role, subRole),
      ...(axis ? { axis } : {}),
      partId,
      partName,
      kind,
      role,
      materialId,
      grain,
      isFront,
      subRole,
      ...(extra?.topSlopeM ? { topSlopeM: extra.topSlopeM } : {}),
      ...(extra?.rotYRad ? { rotYRad: extra.rotYRad } : {}),
    });
  };

  for (const p of assembly.parts) {
    const front = isFrontPart(p.kind);
    if (hideFronts && front) continue;

    const b = partBounds(p);
    const x0 = b.minX / 1000;
    const x1 = b.maxX / 1000;
    const y0 = b.minY / 1000;
    const y1 = b.maxY / 1000;
    const z0 = b.minZ / 1000;
    const z1 = b.maxZ / 1000;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const cz = (z0 + z1) / 2;

    const matId = resolvePartMaterialId(assembly, p);

    // Vector de deplasare pentru modul explodat (Puzzle)
    let ox = 0;
    let oy = 0;
    let oz = 0;
    if (spread > 0) {
      const rx = W > 1e-4 ? (cx - W / 2) / (W / 2) : 0;
      const ry = H > 1e-4 ? (cy - H / 2) / (H / 2) : 0;
      const rz = D > 1e-4 ? (cz - D / 2) / (D / 2) : 0;
      if (p.kind === 'back') {
        oz = -spread * 1.15;
      } else if (front) {
        oz = spread * 1.35;
        ox = rx * spread * 0.45;
      } else if (p.kind === 'drawer') {
        oz = spread * 1.05;
        oy = ry * spread * 0.3;
      } else if (p.kind === 'vertical') {
        ox = rx * spread * 1.05;
      } else if (p.kind === 'horizontal') {
        oy = ry * spread * 0.95 + (p.role === 'top' ? spread * 0.35 : 0);
      } else if (p.kind === 'leg') {
        oy = -spread * 0.75;
      } else {
        ox = rx * spread * 0.5;
        oy = ry * spread * 0.5;
        oz = rz * spread * 0.5;
      }
    }
    const off: readonly [number, number, number] = [ox, oy, oz];

    if (
      p.kind === 'horizontal' ||
      p.kind === 'vertical' ||
      p.kind === 'back' ||
      p.kind === 'filler'
    ) {
      const topSlopeM = p.topSlopeMm ? p.topSlopeMm / 1000 : undefined;
      pushBox(
        p.id,
        p.name,
        p.kind,
        p.role,
        matId,
        p.grain,
        false,
        'board',
        x0,
        y0,
        z0,
        x1,
        y1,
        z1,
        off,
        'box',
        undefined,
        { topSlopeM },
      );
      // Benzi LED luminoase & decupaje plită/chiuvetă vizibile real în 3D
      for (const c of p.cutouts ?? []) {
        const cx0 = x0 + c.xMm / 1000;
        const cz0 = z0 + c.yMm / 1000;
        const cw = Math.min(x1 - x0 - 0.02, c.widthMm / 1000);
        const cd = Math.min(z1 - z0 - 0.02, c.heightMm / 1000);
        if (c.kind === 'led_channel') {
          pushBox(
            p.id,
            `${p.name} — Bandă LED`,
            p.kind,
            'hardware',
            hwMatId,
            'none',
            false,
            'led',
            Math.max(x0 + 0.01, cx0),
            y0 - 0.004,
            Math.max(z0 + 0.01, z1 - 0.045),
            Math.min(x1 - 0.01, cx0 + cw),
            y0 + 0.002,
            Math.min(z1 - 0.01, z1 - 0.028),
            off,
          );
        } else if (c.kind === 'hob' || c.kind === 'sink') {
          pushBox(
            p.id,
            `${p.name} — ${c.kind === 'hob' ? 'Plită' : 'Chiuvetă'}`,
            p.kind,
            'hardware',
            c.kind === 'hob' ? 'mat.furn.matte-black' : hwMatId,
            'none',
            false,
            'hardware',
            Math.max(x0 + 0.02, cx0),
            y1 - 0.002,
            Math.max(z0 + 0.02, cz0),
            Math.min(x1 - 0.02, cx0 + cw),
            y1 + 0.008,
            Math.min(z1 - 0.02, cz0 + cd),
            off,
          );
        }
      }
      continue;
    }

    if (p.kind === 'rod') {
      const r = Math.min(0.016, (y1 - y0) / 2, (z1 - z0) / 2);
      pushBox(
        p.id,
        p.name,
        p.kind,
        'hardware',
        matId,
        'none',
        false,
        'hardware',
        x0,
        cy - r,
        cz - r,
        x1,
        cy + r,
        cz + r,
        off,
        'cylinder',
        'x',
      );
      // Suporturi capete
      pushBox(
        p.id,
        p.name,
        p.kind,
        'hardware',
        matId,
        'none',
        false,
        'hardware',
        x0,
        cy - r * 1.6,
        cz - r * 1.2,
        x0 + 0.012,
        cy + r * 1.6,
        cz + r * 1.2,
        off,
      );
      pushBox(
        p.id,
        p.name,
        p.kind,
        'hardware',
        matId,
        'none',
        false,
        'hardware',
        x1 - 0.012,
        cy - r * 1.6,
        cz - r * 1.2,
        x1,
        cy + r * 1.6,
        cz + r * 1.2,
        off,
      );
      continue;
    }

    if (p.kind === 'leg') {
      const w = x1 - x0;
      const h = y1 - y0;
      const d = z1 - z0;
      if (h > 0.35) {
        // Cadru metalic sudat (profile pătrate)
        const s = Math.min(0.036, Math.max(0.02, p.thicknessMm / 1000));
        pushBox(
          p.id,
          p.name,
          p.kind,
          'hardware',
          matId,
          'none',
          false,
          'hardware',
          x0,
          y0,
          z0,
          x0 + s,
          y1,
          z0 + s,
          off,
        );
        pushBox(
          p.id,
          p.name,
          p.kind,
          'hardware',
          matId,
          'none',
          false,
          'hardware',
          x0,
          y0,
          z1 - s,
          x0 + s,
          y1,
          z1,
          off,
        );
        pushBox(
          p.id,
          p.name,
          p.kind,
          'hardware',
          matId,
          'none',
          false,
          'hardware',
          x0,
          y0,
          z0,
          x0 + s,
          y0 + s,
          z1,
          off,
        );
        pushBox(
          p.id,
          p.name,
          p.kind,
          'hardware',
          matId,
          'none',
          false,
          'hardware',
          x0,
          y1 - s,
          z0,
          x0 + s,
          y1,
          z1,
          off,
        );
        if (w > 0.15) {
          pushBox(
            p.id,
            p.name,
            p.kind,
            'hardware',
            matId,
            'none',
            false,
            'hardware',
            x1 - s,
            y0,
            z0,
            x1,
            y1,
            z0 + s,
            off,
          );
          pushBox(
            p.id,
            p.name,
            p.kind,
            'hardware',
            matId,
            'none',
            false,
            'hardware',
            x1 - s,
            y0,
            z1 - s,
            x1,
            y1,
            z1,
            off,
          );
          pushBox(
            p.id,
            p.name,
            p.kind,
            'hardware',
            matId,
            'none',
            false,
            'hardware',
            x1 - s,
            y0,
            z0,
            x1,
            y0 + s,
            z1,
            off,
          );
          pushBox(
            p.id,
            p.name,
            p.kind,
            'hardware',
            matId,
            'none',
            false,
            'hardware',
            x1 - s,
            y1 - s,
            z0,
            x1,
            y1,
            z1,
            off,
          );
        }
      } else {
        // Picioare reglabile (4 sau 6 cilindri)
        const ls = Math.min(0.042, w * 0.15, d * 0.15);
        const xs = w > 1.4 ? [x0, cx - ls / 2, x1 - ls] : [x0, x1 - ls];
        const zs = [z0, z1 - ls];
        for (const lx of xs) {
          for (const lz of zs) {
            pushBox(
              p.id,
              p.name,
              p.kind,
              'hardware',
              matId,
              'none',
              false,
              'hardware',
              lx,
              y0,
              lz,
              lx + ls,
              y1,
              lz + ls,
              off,
              'cylinder',
              'y',
            );
          }
        }
      }
      continue;
    }

    if (p.kind === 'handle') {
      pushBox(
        p.id,
        p.name,
        p.kind,
        'hardware',
        matId,
        'none',
        true,
        'handle',
        x0,
        y0,
        z0,
        x1,
        y1,
        z1,
        off,
      );
      continue;
    }

    const addHandle = (
      hx0: number,
      hy0: number,
      hx1: number,
      hy1: number,
      hz0: number,
      hz1: number,
      handleOffset: readonly [number, number, number],
    ) => {
      if (p.handleStyle === 'push') return;
      pushBox(
        p.id,
        p.name,
        p.kind,
        'hardware',
        hwMatId,
        'none',
        true,
        'handle',
        hx0,
        hy0,
        hz0,
        hx1,
        hy1,
        hz1,
        handleOffset,
      );
    };

    if (p.kind === 'door_left' || p.kind === 'door_right') {
      const dw = x1 - x0;
      const dh = y1 - y0;
      const topSlopeM = p.topSlopeMm ? p.topSlopeMm / 1000 : undefined;
      // Rotație reală în jurul balamalei când openFrontsPct > 0
      const swingAngle = openRatio * 1.42 * (p.kind === 'door_left' ? -1 : 1);
      let doorOff: readonly [number, number, number] = off;
      if (Math.abs(swingAngle) > 1e-4) {
        const halfW = dw / 2;
        const sign = p.kind === 'door_left' ? 1 : -1;
        const dxRot = sign * halfW * (Math.cos(swingAngle) - 1);
        const dzRot = Math.abs(halfW * Math.sin(swingAngle));
        doorOff = [off[0] + dxRot, off[1], off[2] + dzRot];
      }
      pushBox(
        p.id,
        p.name,
        p.kind,
        p.role,
        matId,
        p.grain,
        true,
        'board',
        x0,
        y0,
        z0,
        x1,
        y1,
        z1,
        doorOff,
        'box',
        undefined,
        { topSlopeM, rotYRad: swingAngle || undefined },
      );
      if (Math.abs(swingAngle) <= 1e-4) {
        if (p.handleStyle === 'gola') {
          addHandle(x0 + 0.004, y1 - 0.022, x1 - 0.004, y1, z1, z1 + 0.01, off);
        } else if (p.handleStyle !== 'push') {
          const hh = Math.min(0.18, dh * 0.3);
          const hx =
            p.kind === 'door_left'
              ? x1 - Math.min(0.045, dw * 0.2)
              : x0 + Math.min(0.045, dw * 0.2);
          addHandle(hx - 0.007, cy - hh / 2, hx + 0.007, cy + hh / 2, z1, z1 + 0.016, off);
        }
      }
      continue;
    }

    if (p.kind === 'door_double') {
      const gapM = (p.frontGapMm ?? assembly.defaults.frontGapMm) / 1000;
      const midX = (x0 + x1) / 2;
      const dh = y1 - y0;
      const hh = Math.min(0.18, dh * 0.3);
      pushBox(
        p.id,
        p.name,
        p.kind,
        p.role,
        matId,
        p.grain,
        true,
        'board',
        x0,
        y0,
        z0,
        midX - gapM / 2,
        y1,
        z1,
        off,
      );
      pushBox(
        p.id,
        p.name,
        p.kind,
        p.role,
        matId,
        p.grain,
        true,
        'board',
        midX + gapM / 2,
        y0,
        z0,
        x1,
        y1,
        z1,
        off,
      );
      if (p.handleStyle !== 'push') {
        addHandle(midX - 0.042, cy - hh / 2, midX - 0.028, cy + hh / 2, z1, z1 + 0.016, off);
        addHandle(midX + 0.028, cy - hh / 2, midX + 0.042, cy + hh / 2, z1, z1 + 0.016, off);
      }
      continue;
    }

    if (p.kind === 'door_sliding') {
      pushBox(
        p.id,
        p.name,
        p.kind,
        p.role,
        matId,
        p.grain,
        true,
        'board',
        x0,
        y0,
        z0,
        x1,
        y1,
        z1,
        off,
      );
      // Profile verticale aluminiu + șine sus/jos
      pushBox(
        p.id,
        p.name,
        p.kind,
        'hardware',
        hwMatId,
        'none',
        true,
        'rail',
        x0,
        y0,
        z0,
        x0 + 0.012,
        y1,
        z1 + 0.004,
        off,
      );
      pushBox(
        p.id,
        p.name,
        p.kind,
        'hardware',
        hwMatId,
        'none',
        true,
        'rail',
        x1 - 0.012,
        y0,
        z0,
        x1,
        y1,
        z1 + 0.004,
        off,
      );
      pushBox(
        p.id,
        p.name,
        p.kind,
        'hardware',
        hwMatId,
        'none',
        true,
        'rail',
        x0,
        y0 - 0.014,
        z0,
        x1,
        y0,
        z1,
        off,
      );
      pushBox(
        p.id,
        p.name,
        p.kind,
        'hardware',
        hwMatId,
        'none',
        true,
        'rail',
        x0,
        y1,
        z0,
        x1,
        y1 + 0.014,
        z1,
        off,
      );
      continue;
    }

    if (p.kind === 'door_glass') {
      const fw = Math.min(0.065, (x1 - x0) * 0.16, (y1 - y0) * 0.16);
      const glassMatId = p.glassMaterialId ?? 'mat.furn.glass-clear';
      // Ramă 4 laturi
      pushBox(
        p.id,
        p.name,
        p.kind,
        p.role,
        matId,
        p.grain,
        true,
        'frame',
        x0,
        y0,
        z0,
        x0 + fw,
        y1,
        z1,
        off,
      );
      pushBox(
        p.id,
        p.name,
        p.kind,
        p.role,
        matId,
        p.grain,
        true,
        'frame',
        x1 - fw,
        y0,
        z0,
        x1,
        y1,
        z1,
        off,
      );
      pushBox(
        p.id,
        p.name,
        p.kind,
        p.role,
        matId,
        p.grain,
        true,
        'frame',
        x0 + fw,
        y0,
        z0,
        x1 - fw,
        y0 + fw,
        z1,
        off,
      );
      pushBox(
        p.id,
        p.name,
        p.kind,
        p.role,
        matId,
        p.grain,
        true,
        'frame',
        x0 + fw,
        y1 - fw,
        z0,
        x1 - fw,
        y1,
        z1,
        off,
      );
      // Sticlă / oglindă
      const gz0 = (z0 + z1) / 2 - 0.003;
      const gz1 = (z0 + z1) / 2 + 0.003;
      pushBox(
        p.id,
        p.name,
        p.kind,
        'front',
        glassMatId,
        'none',
        true,
        'glass',
        x0 + fw,
        y0 + fw,
        gz0,
        x1 - fw,
        y1 - fw,
        gz1,
        off,
      );
      if (p.handleStyle !== 'push') {
        const hh = Math.min(0.16, (y1 - y0) * 0.25);
        addHandle(x1 - fw * 0.65, cy - hh / 2, x1 - fw * 0.35, cy + hh / 2, z1, z1 + 0.014, off);
      }
      continue;
    }

    if (p.kind === 'drawer') {
      const pullZ = openRatio * Math.min(0.42, (z1 - z0) * 0.72);
      const drwOff: readonly [number, number, number] = [off[0], off[1], off[2] + pullZ];
      const ft = Math.min(0.022, (z1 - z0) * 0.2, p.thicknessMm / 1000);
      const boxT = 0.016;
      const bx0 = x0 + 0.014;
      const bx1 = x1 - 0.014;
      const by0 = y0 + 0.012;
      const by1 = Math.max(by0 + 0.05, y1 - 0.024);
      const bz0 = z0;
      const bz1 = z1 - ft;

      // Cutia sertarului (întotdeauna vizibilă, inclusiv cu „Vezi interiorul”)
      if (bx1 - bx0 > 0.04 && bz1 - bz0 > 0.04) {
        pushBox(
          p.id,
          p.name,
          p.kind,
          'body',
          bodyMatId,
          'none',
          false,
          'board',
          bx0,
          by0,
          bz0,
          bx0 + boxT,
          by1,
          bz1,
          drwOff,
        );
        pushBox(
          p.id,
          p.name,
          p.kind,
          'body',
          bodyMatId,
          'none',
          false,
          'board',
          bx1 - boxT,
          by0,
          bz0,
          bx1,
          by1,
          bz1,
          drwOff,
        );
        pushBox(
          p.id,
          p.name,
          p.kind,
          'body',
          bodyMatId,
          'none',
          false,
          'board',
          bx0 + boxT,
          by0,
          bz0,
          bx1 - boxT,
          by1,
          bz0 + boxT,
          drwOff,
        );
        pushBox(
          p.id,
          p.name,
          p.kind,
          'back',
          backMatId,
          'none',
          false,
          'board',
          bx0 + boxT,
          by0,
          bz0 + boxT,
          bx1 - boxT,
          by0 + 0.005,
          bz1,
          drwOff,
        );
      }

      // Front sertar + mâner (ascuns doar dacă hideFronts = true)
      if (!hideFronts) {
        const frontOff: readonly [number, number, number] = [ox, oy, oz + pullZ + spread * 0.35];
        pushBox(
          p.id,
          p.name,
          p.kind,
          p.role,
          matId,
          p.grain,
          true,
          'board',
          x0,
          y0,
          bz1,
          x1,
          y1,
          z1,
          frontOff,
        );
        if (p.handleStyle === 'gola') {
          addHandle(x0 + 0.006, y1 - 0.02, x1 - 0.006, y1, z1, z1 + 0.01, frontOff);
        } else if (p.handleStyle !== 'push') {
          const hw = Math.min(0.18, (x1 - x0) * 0.38);
          addHandle(cx - hw / 2, cy - 0.007, cx + hw / 2, cy + 0.007, z1, z1 + 0.015, frontOff);
        }
      }
    }
  }

  return out;
}
