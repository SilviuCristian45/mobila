// Algoritm pur de optimizare 2D pe coli standard & Banca de Resturi (Sheet Nesting / 2D Guillotine Bin Packing).
// Respectă dimensiunea reală a colii per material, direcția fibrei, continuitatea de fibră (Grain Matching),
// grosimea pânzei de tăiere (kerf configurabil), trim perimetral, preferința de tăiere și ordinea tăieturilor ghilotină.
// 100% pur: fără React, DOM, Three sau Node.
import type { GrainDirection, WorkshopOffcut } from '../schema';
import { getFurnitureMaterialSpec, type FurnitureMaterialFamily } from './materials';

/** Grosimea implicită a tăieturii / pânzei circulare (mm). */
export const SAW_KERF_MM = 4;
/** Marginea implicită de îndreptare perimetrală pe coală brută (mm). */
export const SHEET_TRIM_MM = 10;

export interface NestingOptions {
  kerfMm?: number;
  trimMm?: number;
  cutDirection?: 'auto' | 'length' | 'width';
  offcuts?: readonly WorkshopOffcut[];
}

export interface NestingInputPanel {
  id: string;
  label: string;
  materialId: string;
  materialName: string;
  family: FurnitureMaterialFamily;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  qty: number;
  grain: GrainDirection;
  edgeSummary: string;
  /** Grup de continuitate de fibră (ex. 'G1'): piesele cu același grup se taie consecutiv din aceeași fâșie. */
  grainGroup?: string;
}

export interface PlacedSheetPiece {
  panelId: string;
  label: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  origLengthMm: number;
  origWidthMm: number;
  rotated: boolean;
  grain: GrainDirection;
  edgeSummary: string;
  grainGroup?: string;
}

export interface GuillotineCutStep {
  step: number;
  axis: 'vertical' | 'horizontal';
  x1Mm: number;
  y1Mm: number;
  x2Mm: number;
  y2Mm: number;
  label: string;
}

export interface PackedSheet {
  sheetIndex: number;
  sheetWidthMm: number;
  sheetHeightMm: number;
  placements: PlacedSheetPiece[];
  cutSteps: GuillotineCutStep[];
  usedAreaM2: number;
  sheetAreaM2: number;
  utilizationPct: number;
  wastePct: number;
  /** True dacă această coală provine din Banca de Resturi (Offcuts) a atelierului. */
  isOffcut?: boolean;
  offcutId?: string;
}

export interface MaterialNestingGroup {
  key: string;
  materialId: string;
  materialName: string;
  family: FurnitureMaterialFamily;
  thicknessMm: number;
  sheetWidthMm: number;
  sheetHeightMm: number;
  sheets: PackedSheet[];
  pieceCount: number;
  usedAreaM2: number;
  totalSheetAreaM2: number;
  utilizationPct: number;
  wastePct: number;
  offcutsUsed: number;
  /** Piese mai mari decât o coală standard (semnalate utilizatorului, dar plasate scalat/tăiat). */
  oversizedLabels: string[];
}

export interface NestingSummary {
  kerfMm: number;
  trimMm: number;
  cutDirection: 'auto' | 'length' | 'width';
  groups: MaterialNestingGroup[];
  totalSheets: number;
  totalNewSheets: number;
  offcutsUsed: number;
  totalUsedAreaM2: number;
  totalSheetAreaM2: number;
  overallUtilizationPct: number;
  overallWastePct: number;
}

interface FreeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PieceInstance {
  panelId: string;
  label: string;
  w: number;
  h: number;
  origLengthMm: number;
  origWidthMm: number;
  grain: GrainDirection;
  allowRotate: boolean;
  preRotated: boolean;
  edgeSummary: string;
  grainGroup?: string;
  /** Pentru blocuri de continuitate fibră: sub-piesele componente tăiate consecutiv pe axa X. */
  stripMembers?: PieceInstance[];
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round1 = (n: number): number => Math.round(n * 10) / 10;

interface SheetBin {
  sheetW: number;
  sheetH: number;
  usableW: number;
  usableH: number;
  isOffcut: boolean;
  offcutId?: string;
  freeRects: FreeRect[];
  placements: PlacedSheetPiece[];
  cutSteps: GuillotineCutStep[];
}

function createBin(
  sheetW: number,
  sheetH: number,
  trimMm: number,
  isOffcut = false,
  offcutId?: string,
): SheetBin {
  const effectiveTrim = isOffcut ? Math.min(trimMm, 5) : trimMm;
  const usableW = Math.max(100, sheetW - 2 * effectiveTrim);
  const usableH = Math.max(100, sheetH - 2 * effectiveTrim);
  return {
    sheetW,
    sheetH,
    usableW,
    usableH,
    isOffcut,
    offcutId,
    freeRects: [{ x: effectiveTrim, y: effectiveTrim, w: usableW, h: usableH }],
    placements: [],
    cutSteps: [],
  };
}

/** Încearcă plasarea unei piese (sau a unui bloc Grain-Match) într-o coală folosind Guillotine Best-Short-Side-Fit + kerf. */
function tryPlaceInBin(
  bin: SheetBin,
  piece: PieceInstance,
  kerf: number,
  cutDirection: 'auto' | 'length' | 'width',
): boolean {
  let bestIdx = -1;
  let bestScore1 = Infinity;
  let bestScore2 = Infinity;
  let bestRot = false;
  let bestW = piece.w;
  let bestH = piece.h;

  for (let i = 0; i < bin.freeRects.length; i++) {
    const r = bin.freeRects[i]!;
    if (piece.w <= r.w && piece.h <= r.h) {
      const remX = r.w - piece.w;
      const remY = r.h - piece.h;
      const s1 = Math.min(remX, remY);
      const s2 = Math.max(remX, remY);
      if (s1 < bestScore1 || (s1 === bestScore1 && s2 < bestScore2)) {
        bestIdx = i;
        bestScore1 = s1;
        bestScore2 = s2;
        bestRot = false;
        bestW = piece.w;
        bestH = piece.h;
      }
    }
    if (piece.allowRotate && !piece.stripMembers && piece.h <= r.w && piece.w <= r.h) {
      const remX = r.w - piece.h;
      const remY = r.h - piece.w;
      const s1 = Math.min(remX, remY);
      const s2 = Math.max(remX, remY);
      if (s1 < bestScore1 || (s1 === bestScore1 && s2 < bestScore2)) {
        bestIdx = i;
        bestScore1 = s1;
        bestScore2 = s2;
        bestRot = true;
        bestW = piece.h;
        bestH = piece.w;
      }
    }
  }

  if (bestIdx < 0) return false;
  const r = bin.freeRects.splice(bestIdx, 1)[0]!;

  if (piece.stripMembers && piece.stripMembers.length > 0) {
    // Despachetăm piesele din grupul de continuitate de fibră consecutiv pe axa X
    let cursorX = r.x;
    for (let mIdx = 0; mIdx < piece.stripMembers.length; mIdx++) {
      const m = piece.stripMembers[mIdx]!;
      bin.placements.push({
        panelId: m.panelId,
        label: m.label,
        xMm: cursorX,
        yMm: r.y,
        widthMm: m.w,
        heightMm: m.h,
        origLengthMm: m.origLengthMm,
        origWidthMm: m.origWidthMm,
        rotated: m.preRotated,
        grain: m.grain,
        edgeSummary: m.edgeSummary,
        grainGroup: m.grainGroup,
      });
      if (mIdx + 1 < piece.stripMembers.length) {
        const cutX = cursorX + m.w + Math.round(kerf / 2);
        bin.cutSteps.push({
          step: bin.cutSteps.length + 1,
          axis: 'vertical',
          x1Mm: cutX,
          y1Mm: r.y,
          x2Mm: cutX,
          y2Mm: r.y + bestH,
          label: `T${bin.cutSteps.length + 1} (fibră ${m.grainGroup ?? ''})`,
        });
      }
      cursorX += m.w + kerf;
    }
  } else {
    bin.placements.push({
      panelId: piece.panelId,
      label: piece.label,
      xMm: r.x,
      yMm: r.y,
      widthMm: bestW,
      heightMm: bestH,
      origLengthMm: piece.origLengthMm,
      origWidthMm: piece.origWidthMm,
      rotated: piece.preRotated !== bestRot,
      grain: piece.grain,
      edgeSummary: piece.edgeSummary,
      ...(piece.grainGroup ? { grainGroup: piece.grainGroup } : {}),
    });
  }

  // Împărțire Guillotine cu kerf inclus + înregistrare pas de tăiere numerotat
  const rightW = r.w - bestW - kerf;
  const bottomH = r.h - bestH - kerf;
  const preferHorizontalFirst =
    cutDirection === 'length'
      ? true
      : cutDirection === 'width'
        ? false
        : rightW <= bottomH;

  if (preferHorizontalFirst) {
    // Tăiere orizontală de-a lungul lungimii colii, apoi verticală
    if (bottomH > 0) {
      const cutY = r.y + bestH + Math.round(kerf / 2);
      bin.cutSteps.push({
        step: bin.cutSteps.length + 1,
        axis: 'horizontal',
        x1Mm: r.x,
        y1Mm: cutY,
        x2Mm: r.x + r.w,
        y2Mm: cutY,
        label: `T${bin.cutSteps.length + 1} H=${Math.round(r.y + bestH)}mm`,
      });
      bin.freeRects.push({ x: r.x, y: r.y + bestH + kerf, w: r.w, h: bottomH });
    }
    if (rightW > 0) {
      const cutX = r.x + bestW + Math.round(kerf / 2);
      bin.cutSteps.push({
        step: bin.cutSteps.length + 1,
        axis: 'vertical',
        x1Mm: cutX,
        y1Mm: r.y,
        x2Mm: cutX,
        y2Mm: r.y + bestH,
        label: `T${bin.cutSteps.length + 1} V=${Math.round(r.x + bestW)}mm`,
      });
      bin.freeRects.push({ x: r.x + bestW + kerf, y: r.y, w: rightW, h: bestH });
    }
  } else {
    // Tăiere verticală, apoi orizontală
    if (rightW > 0) {
      const cutX = r.x + bestW + Math.round(kerf / 2);
      bin.cutSteps.push({
        step: bin.cutSteps.length + 1,
        axis: 'vertical',
        x1Mm: cutX,
        y1Mm: r.y,
        x2Mm: cutX,
        y2Mm: r.y + r.h,
        label: `T${bin.cutSteps.length + 1} V=${Math.round(r.x + bestW)}mm`,
      });
      bin.freeRects.push({ x: r.x + bestW + kerf, y: r.y, w: rightW, h: r.h });
    }
    if (bottomH > 0) {
      const cutY = r.y + bestH + Math.round(kerf / 2);
      bin.cutSteps.push({
        step: bin.cutSteps.length + 1,
        axis: 'horizontal',
        x1Mm: r.x,
        y1Mm: cutY,
        x2Mm: r.x + bestW,
        y2Mm: cutY,
        label: `T${bin.cutSteps.length + 1} H=${Math.round(r.y + bestH)}mm`,
      });
      bin.freeRects.push({ x: r.x, y: r.y + bestH + kerf, w: bestW, h: bottomH });
    }
  }

  return true;
}

/** Calculează optimizarea 2D pe coli standard (și resturi din atelier) pentru toate panourile din lista de debitare. */
export function computeSheetNesting(
  panels: readonly NestingInputPanel[],
  kerfOrOptions: number | NestingOptions = SAW_KERF_MM,
): NestingSummary {
  const opts: NestingOptions =
    typeof kerfOrOptions === 'number' ? { kerfMm: kerfOrOptions } : kerfOrOptions;
  const kerfMm = Math.max(1, opts.kerfMm ?? SAW_KERF_MM);
  const trimMm = Math.max(0, opts.trimMm ?? SHEET_TRIM_MM);
  const cutDirection = opts.cutDirection ?? 'auto';
  const offcuts = opts.offcuts ?? [];

  const byGroup = new Map<string, NestingInputPanel[]>();
  for (const p of panels) {
    if (p.family === 'metal' || p.qty <= 0) continue;
    const key = `${p.materialId}@${p.thicknessMm}`;
    const list = byGroup.get(key) ?? [];
    list.push(p);
    byGroup.set(key, list);
  }

  const groups: MaterialNestingGroup[] = [];

  for (const [key, list] of [...byGroup.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const first = list[0]!;
    const spec = getFurnitureMaterialSpec(first.materialId);
    const sheetW = spec.sheetWidthMm;
    const sheetH = spec.sheetHeightMm;
    const usableW = Math.max(200, sheetW - 2 * trimMm);
    const usableH = Math.max(200, sheetH - 2 * trimMm);
    const oversizedLabels: string[] = [];

    const rawInstances: PieceInstance[] = [];
    for (const p of list) {
      const hasGrainLock = p.grain !== 'none' && spec.hasGrain;
      const preRotated = p.grain === 'width' && spec.hasGrain;
      let w = preRotated ? p.widthMm : p.lengthMm;
      let h = preRotated ? p.lengthMm : p.widthMm;
      const allowRotate = !hasGrainLock && !p.grainGroup;

      const fitsNormal = w <= usableW && h <= usableH;
      const fitsRot = allowRotate && h <= usableW && w <= usableH;
      if (!fitsNormal && !fitsRot) {
        oversizedLabels.push(`${p.label} (${p.lengthMm}×${p.widthMm} mm)`);
        w = Math.min(w, usableW);
        h = Math.min(h, usableH);
      }

      for (let i = 0; i < p.qty; i++) {
        rawInstances.push({
          panelId: p.id,
          label: p.qty > 1 ? `${p.label} #${i + 1}` : p.label,
          w,
          h,
          origLengthMm: p.lengthMm,
          origWidthMm: p.widthMm,
          grain: p.grain,
          allowRotate,
          preRotated,
          edgeSummary: p.edgeSummary,
          ...(p.grainGroup ? { grainGroup: p.grainGroup } : {}),
        });
      }
    }

    // Grupează piesele cu același `grainGroup` în blocuri consecutive pe aceeași fâșie de fibră
    const instances: PieceInstance[] = [];
    const grainBuckets = new Map<string, PieceInstance[]>();
    for (const inst of rawInstances) {
      if (inst.grainGroup && inst.grainGroup.trim().length > 0) {
        const gKey = inst.grainGroup.trim();
        const arr = grainBuckets.get(gKey) ?? [];
        arr.push(inst);
        grainBuckets.set(gKey, arr);
      } else {
        instances.push(inst);
      }
    }

    for (const [gName, members] of grainBuckets) {
      const totalStripW =
        members.reduce((s, m) => s + m.w, 0) + Math.max(0, members.length - 1) * kerfMm;
      const maxStripH = Math.max(...members.map((m) => m.h));
      if (members.length > 1 && totalStripW <= usableW && maxStripH <= usableH) {
        instances.push({
          panelId: `grain:${gName}`,
          label: `Grup fibră ${gName}`,
          w: totalStripW,
          h: maxStripH,
          origLengthMm: totalStripW,
          origWidthMm: maxStripH,
          grain: 'length',
          allowRotate: false,
          preRotated: false,
          edgeSummary: '',
          grainGroup: gName,
          stripMembers: members,
        });
      } else {
        // Dacă grupul depășește lungimea colii, le plasăm individual (păstrând tagul grainGroup)
        instances.push(...members);
      }
    }

    // Sortare descrescătoare după latura maximă apoi arie (Best-Fit Decreasing)
    instances.sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h);

    // Pregătim bin-urile din Banca de Resturi (Offcuts) compatibile pentru acest material + grosime
    const offcutBins: SheetBin[] = [];
    for (const oc of offcuts) {
      if (oc.materialId !== first.materialId || oc.thicknessMm !== first.thicknessMm) continue;
      const count = Math.max(1, Math.min(50, oc.qty));
      for (let i = 0; i < count; i++) {
        offcutBins.push(createBin(oc.lengthMm, oc.widthMm, trimMm, true, oc.id));
      }
    }
    // Sortăm resturile crescător după arie (Best-Fit pe restul cel mai mic care încape piesa)
    offcutBins.sort((a, b) => a.sheetW * a.sheetH - b.sheetW * b.sheetH);

    const standardBins: SheetBin[] = [];
    for (const inst of instances) {
      let placed = false;
      // 1) Încercăm mai întâi în resturile din Banca de Resturi!
      for (const ob of offcutBins) {
        if (tryPlaceInBin(ob, inst, kerfMm, cutDirection)) {
          placed = true;
          break;
        }
      }
      // 2) Apoi în colile standard deja deschise
      if (!placed) {
        for (const bin of standardBins) {
          if (tryPlaceInBin(bin, inst, kerfMm, cutDirection)) {
            placed = true;
            break;
          }
        }
      }
      // 3) Altfel deschidem o coală standard nouă
      if (!placed) {
        const fresh = createBin(sheetW, sheetH, trimMm, false);
        tryPlaceInBin(fresh, inst, kerfMm, cutDirection);
        standardBins.push(fresh);
      }
    }

    // Păstrăm doar resturile chiar folosite + toate colile standard deschise
    const usedOffcutBins = offcutBins.filter((b) => b.placements.length > 0);
    const activeBins = [...usedOffcutBins, ...standardBins];

    const sheets: PackedSheet[] = activeBins.map((bin, idx) => {
      const usedMm2 = bin.placements.reduce((s, p) => s + p.widthMm * p.heightMm, 0);
      const binAreaM2 = round2((bin.sheetW * bin.sheetH) / 1_000_000);
      const usedAreaM2 = round2(usedMm2 / 1_000_000);
      const util = Math.min(100, round1((usedMm2 / (bin.sheetW * bin.sheetH)) * 100));
      return {
        sheetIndex: idx + 1,
        sheetWidthMm: bin.sheetW,
        sheetHeightMm: bin.sheetH,
        placements: bin.placements,
        cutSteps: bin.cutSteps,
        usedAreaM2,
        sheetAreaM2: binAreaM2,
        utilizationPct: util,
        wastePct: round1(Math.max(0, 100 - util)),
        ...(bin.isOffcut ? { isOffcut: true, offcutId: bin.offcutId } : {}),
      };
    });

    const totalUsedMm2 = activeBins.reduce(
      (sum, bin) => sum + bin.placements.reduce((s, p) => s + p.widthMm * p.heightMm, 0),
      0,
    );
    const totalSheetMm2 = activeBins.reduce((sum, bin) => sum + bin.sheetW * bin.sheetH, 0);
    const groupUtil =
      totalSheetMm2 > 0 ? Math.min(100, round1((totalUsedMm2 / totalSheetMm2) * 100)) : 0;

    groups.push({
      key,
      materialId: first.materialId,
      materialName: first.materialName,
      family: first.family,
      thicknessMm: first.thicknessMm,
      sheetWidthMm: sheetW,
      sheetHeightMm: sheetH,
      sheets,
      pieceCount: rawInstances.length,
      usedAreaM2: round2(totalUsedMm2 / 1_000_000),
      totalSheetAreaM2: round2(totalSheetMm2 / 1_000_000),
      utilizationPct: groupUtil,
      wastePct: round1(Math.max(0, 100 - groupUtil)),
      offcutsUsed: usedOffcutBins.length,
      oversizedLabels: [...new Set(oversizedLabels)],
    });
  }

  const totalSheets = groups.reduce((s, g) => s + g.sheets.length, 0);
  const offcutsUsed = groups.reduce((s, g) => s + g.offcutsUsed, 0);
  const totalNewSheets = Math.max(0, totalSheets - offcutsUsed);
  const totalUsedAreaM2 = round2(groups.reduce((s, g) => s + g.usedAreaM2, 0));
  const totalSheetAreaM2 = round2(groups.reduce((s, g) => s + g.totalSheetAreaM2, 0));
  const overallUtilizationPct =
    totalSheetAreaM2 > 0 ? Math.min(100, round1((totalUsedAreaM2 / totalSheetAreaM2) * 100)) : 0;

  return {
    kerfMm,
    trimMm,
    cutDirection,
    groups,
    totalSheets,
    totalNewSheets,
    offcutsUsed,
    totalUsedAreaM2,
    totalSheetAreaM2,
    overallUtilizationPct,
    overallWastePct: round1(Math.max(0, 100 - overallUtilizationPct)),
  };
}
