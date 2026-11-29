// Algoritm pur de optimizare 2D pe coli standard (Sheet Nesting / 2D Guillotine Bin Packing).
// Respectă dimensiunea reală a colii per material, direcția fibrei și grosimea pânzei de tăiere (kerf 4 mm).
// 100% pur: fără React, DOM, Three sau Node.
import type { GrainDirection } from '../schema';
import { getFurnitureMaterialSpec, type FurnitureMaterialFamily } from './materials';

/** Grosimea tăieturii / pânzei circulare (mm). */
export const SAW_KERF_MM = 4;
/** Marginea de îndreptare perimetrală pe coală brută (mm). */
export const SHEET_TRIM_MM = 10;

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
}

export interface PackedSheet {
  sheetIndex: number;
  sheetWidthMm: number;
  sheetHeightMm: number;
  placements: PlacedSheetPiece[];
  usedAreaM2: number;
  sheetAreaM2: number;
  utilizationPct: number;
  wastePct: number;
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
  /** Piese mai mari decât o coală standard (semnalate utilizatorului, dar plasate scalat/tăiat). */
  oversizedLabels: string[];
}

export interface NestingSummary {
  kerfMm: number;
  groups: MaterialNestingGroup[];
  totalSheets: number;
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
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round1 = (n: number): number => Math.round(n * 10) / 10;

interface SheetBin {
  usableW: number;
  usableH: number;
  freeRects: FreeRect[];
  placements: PlacedSheetPiece[];
}

function createBin(sheetW: number, sheetH: number): SheetBin {
  const usableW = Math.max(200, sheetW - 2 * SHEET_TRIM_MM);
  const usableH = Math.max(200, sheetH - 2 * SHEET_TRIM_MM);
  return {
    usableW,
    usableH,
    freeRects: [{ x: SHEET_TRIM_MM, y: SHEET_TRIM_MM, w: usableW, h: usableH }],
    placements: [],
  };
}

/** Încearcă plasarea unei piese într-o coală folosind Guillotine Best-Short-Side-Fit + kerf. */
function tryPlaceInBin(bin: SheetBin, piece: PieceInstance, kerf: number): boolean {
  let bestIdx = -1;
  let bestScore1 = Infinity;
  let bestScore2 = Infinity;
  let bestRot = false;
  let bestW = piece.w;
  let bestH = piece.h;

  for (let i = 0; i < bin.freeRects.length; i++) {
    const r = bin.freeRects[i]!;
    // Orientare normală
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
    // Orientare rotită 90° (doar dacă materialul/piesa nu are fibră blocată)
    if (piece.allowRotate && piece.h <= r.w && piece.w <= r.h) {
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
  });

  // Împărțire Guillotine (Shorter Leftover Axis) cu kerf inclus
  const rightW = r.w - bestW - kerf;
  const bottomH = r.h - bestH - kerf;

  if (rightW <= bottomH) {
    // Tăiere orizontală: dreapta pe înălțimea piesei, jos pe toată lățimea
    if (rightW > 0) {
      bin.freeRects.push({ x: r.x + bestW + kerf, y: r.y, w: rightW, h: bestH });
    }
    if (bottomH > 0) {
      bin.freeRects.push({ x: r.x, y: r.y + bestH + kerf, w: r.w, h: bottomH });
    }
  } else {
    // Tăiere verticală: jos pe lățimea piesei, dreapta pe toată înălțimea
    if (bottomH > 0) {
      bin.freeRects.push({ x: r.x, y: r.y + bestH + kerf, w: bestW, h: bottomH });
    }
    if (rightW > 0) {
      bin.freeRects.push({ x: r.x + bestW + kerf, y: r.y, w: rightW, h: r.h });
    }
  }

  return true;
}

/** Calculează optimizarea 2D pe coli standard pentru toate panourile din lista de debitare. */
export function computeSheetNesting(
  panels: readonly NestingInputPanel[],
  kerfMm = SAW_KERF_MM,
): NestingSummary {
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
    const usableW = Math.max(200, sheetW - 2 * SHEET_TRIM_MM);
    const usableH = Math.max(200, sheetH - 2 * SHEET_TRIM_MM);
    const oversizedLabels: string[] = [];

    const instances: PieceInstance[] = [];
    for (const p of list) {
      const hasGrainLock = p.grain !== 'none' && spec.hasGrain;
      // Dacă fibra e pe lățime (`width`), pre-rotim piesa cu 90° astfel încât lățimea să meargă de-a lungul axei X a colii
      const preRotated = p.grain === 'width' && spec.hasGrain;
      let w = preRotated ? p.widthMm : p.lengthMm;
      let h = preRotated ? p.lengthMm : p.widthMm;
      const allowRotate = !hasGrainLock;

      const fitsNormal = w <= usableW && h <= usableH;
      const fitsRot = allowRotate && h <= usableW && w <= usableH;
      if (!fitsNormal && !fitsRot) {
        oversizedLabels.push(`${p.label} (${p.lengthMm}×${p.widthMm} mm)`);
        // Limităm pentru vizualizare pe coală fără să eșuăm
        w = Math.min(w, usableW);
        h = Math.min(h, usableH);
      }

      for (let i = 0; i < p.qty; i++) {
        instances.push({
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
        });
      }
    }

    // Sortare descrescătoare după latura maximă apoi arie (Best-Fit Decreasing)
    instances.sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h);

    const bins: SheetBin[] = [];
    for (const inst of instances) {
      let placed = false;
      for (const bin of bins) {
        if (tryPlaceInBin(bin, inst, kerfMm)) {
          placed = true;
          break;
        }
      }
      if (!placed) {
        const fresh = createBin(sheetW, sheetH);
        tryPlaceInBin(fresh, inst, kerfMm);
        bins.push(fresh);
      }
    }

    const sheetAreaM2 = round2((sheetW * sheetH) / 1_000_000);
    const sheets: PackedSheet[] = bins.map((bin, idx) => {
      const usedMm2 = bin.placements.reduce((s, p) => s + p.widthMm * p.heightMm, 0);
      const usedAreaM2 = round2(usedMm2 / 1_000_000);
      const util = Math.min(100, round1((usedMm2 / (sheetW * sheetH)) * 100));
      return {
        sheetIndex: idx + 1,
        sheetWidthMm: sheetW,
        sheetHeightMm: sheetH,
        placements: bin.placements,
        usedAreaM2,
        sheetAreaM2,
        utilizationPct: util,
        wastePct: round1(Math.max(0, 100 - util)),
      };
    });

    const totalUsedMm2 = bins.reduce(
      (sum, bin) => sum + bin.placements.reduce((s, p) => s + p.widthMm * p.heightMm, 0),
      0,
    );
    const totalSheetMm2 = sheets.length * sheetW * sheetH;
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
      pieceCount: instances.length,
      usedAreaM2: round2(totalUsedMm2 / 1_000_000),
      totalSheetAreaM2: round2(totalSheetMm2 / 1_000_000),
      utilizationPct: groupUtil,
      wastePct: round1(Math.max(0, 100 - groupUtil)),
      oversizedLabels: [...new Set(oversizedLabels)],
    });
  }

  const totalSheets = groups.reduce((s, g) => s + g.sheets.length, 0);
  const totalUsedAreaM2 = round2(groups.reduce((s, g) => s + g.usedAreaM2, 0));
  const totalSheetAreaM2 = round2(groups.reduce((s, g) => s + g.totalSheetAreaM2, 0));
  const overallUtilizationPct =
    totalSheetAreaM2 > 0 ? Math.min(100, round1((totalUsedAreaM2 / totalSheetAreaM2) * 100)) : 0;

  return {
    kerfMm,
    groups,
    totalSheets,
    totalUsedAreaM2,
    totalSheetAreaM2,
    overallUtilizationPct,
    overallWastePct: round1(Math.max(0, 100 - overallUtilizationPct)),
  };
}
