// Calcul pur al listei de debitare (Cut List), optimizării 2D pe coli, feroneriei și costului real
// pentru mobilă la comandă — derivat 100% din plăcile reale ale ansamblului Puzzle.
// Fără DOM, fără React, fără Three, fără Node.
import type { XlsxCell, XlsxSheet } from '../budget/xlsx';
import type { ObjectParams, ObjectSize } from '../objects';
import type { CustomAssembly, CustomPartEdges, EdgeBandThickness, GrainDirection } from '../schema';
import { edgeBandCode, resolvePartMaterialId, templateToAssembly } from './assembly';
import {
  FURNITURE_FAMILY_LABELS,
  getFurnitureMaterialSpec,
  getMaterialPricePerM2Minor,
  type FurnitureMaterialFamily,
} from './materials';
import { computeSheetNesting, type NestingInputPanel, type NestingSummary } from './nesting';

export * from './materials';
export * from './assembly';
export * from './nesting';
export * from './dfm';
export * from './drilling';

export interface CutPanel {
  id: string;
  part: string;
  role: 'body' | 'front' | 'top' | 'back' | 'glass';
  materialId: string;
  material: string;
  family: FurnitureMaterialFamily;
  /** Lungime finită cu cant aplicat (mm). */
  lengthMm: number;
  /** Lățime finită cu cant aplicat (mm). */
  widthMm: number;
  /** Lungime efectivă de debitare pe circular (după scăderea cantului & prefrezare). */
  cutLengthMm: number;
  /** Lățime efectivă de debitare pe circular (după scăderea cantului & prefrezare). */
  cutWidthMm: number;
  thicknessMm: number;
  qty: number;
  grain: GrainDirection;
  grainGroup?: string;
  topSlopeMm?: number;
  cutoutSummary?: string;
  edges: CustomPartEdges;
  edgeSummary: string;
  /** Metri liniari de cant ABS (0.4 mm + 2 mm) per bucată, în mm. */
  edgeBandPerPieceMm: number;
  /** Cant 0.4 mm per bucată (mm). */
  edge04PerPieceMm: number;
  /** Cant 2 mm per bucată (mm). */
  edge2PerPieceMm: number;
  areaM2: number;
  unitPriceM2Minor: number;
  costMinor: number;
}

export interface HardwareItem {
  id: string;
  name: string;
  qty: number;
  unit: string;
  unitPriceMinor: number;
  totalMinor: number;
}

export interface MaterialCostGroup {
  materialId: string;
  materialName: string;
  family: FurnitureMaterialFamily;
  familyLabel: string;
  thicknessMm: number;
  panelCount: number;
  netAreaM2: number;
  grossAreaM2: number;
  sheetsNeeded: number;
  utilizationPct: number;
  unitPriceM2Minor: number;
  costMinor: number;
}

export interface CutListSummary {
  panels: CutPanel[];
  hardware: HardwareItem[];
  byMaterial: MaterialCostGroup[];
  nesting: NestingSummary;
  /** Suprafață netă plăci structurale + fronturi + blaturi (fără spate PFL și sticlă), m². */
  boardAreaNetM2: number;
  /** Suprafață brută cu pierdere reală / factor de croiere, m². */
  boardAreaGrossM2: number;
  /** Suprafață spate PFL/HDF, m². */
  backAreaM2: number;
  /** Suprafață sticlă / oglindă, m². */
  glassAreaM2: number;
  /** Coli totale necesare din optimizarea 2D pe coli. */
  sheetsNeeded: number;
  /** Metri liniari totali cant ABS (0.4 mm + 2 mm). */
  edgeBandMl: number;
  /** Metri liniari cant ABS 0.4 mm. */
  edgeBand04Ml: number;
  /** Metri liniari cant ABS 2 mm. */
  edgeBand2Ml: number;
  /** Defalcare realistă cost (bani RON, prețuri demonstrative sau proprii per atelier). */
  cost: {
    boardsMinor: number;
    backMinor: number;
    glassMinor: number;
    edgeBandMinor: number;
    hardwareMinor: number;
    cuttingMinor: number;
    totalMinor: number;
  };
  /** Ofertă comercială pentru client (cost intern + manoperă + marjă/adaos). */
  clientQuote: {
    internalCostMinor: number;
    laborMinor: number;
    subtotalMinor: number;
    markupPct: number;
    markupMinor: number;
    clientTotalMinor: number;
  };
}

const WASTE_FACTOR = 1.15;
// Tarife unitare demonstrative (bani RON)
const PRICE_EDGE_04_ML_MINOR = 450; // 4,50 RON / ml cant ABS 0.4 mm + aplicare
const PRICE_EDGE_2_ML_MINOR = 950; // 9,50 RON / ml cant ABS 2 mm + aplicare
const PRICE_CUTTING_M2_MINOR = 2800; // 28 RON / m² debitare + găurire CNC
const PRICE_CUTTING_PIECE_MINOR = 350; // 3,50 RON / piesă prelucrare/găurire CNC

const round2 = (n: number): number => Math.round(n * 100) / 100;

const GRAIN_LABELS: Readonly<Record<GrainDirection, string>> = {
  length: 'De-a lungul lungimii (L)',
  width: 'De-a lungul lățimii (l)',
  none: 'Fără fibră',
};

function computeEdgeLengths(
  lengthMm: number,
  widthMm: number,
  edges: CustomPartEdges,
): { edge04: number; edge2: number; total: number } {
  let edge04 = 0;
  let edge2 = 0;
  const add = (t: EdgeBandThickness, mm: number) => {
    if (t === '0.4') edge04 += mm;
    else if (t === '2') edge2 += mm;
  };
  // front & back corespund laturii lungi (`lengthMm`), left & right laturii `widthMm`
  add(edges.front, lengthMm);
  add(edges.back, lengthMm);
  add(edges.left, widthMm);
  add(edges.right, widthMm);
  return { edge04, edge2, total: edge04 + edge2 };
}

function edgeThicknessMm(t: EdgeBandThickness): number {
  if (t === '2') return 2;
  if (t === '0.4') return 0.4;
  return 0;
}

function computeCutDims(
  lengthMm: number,
  widthMm: number,
  edges: CustomPartEdges,
  deductEdgeBand: boolean,
  preMillingMm: number,
): { cutLengthMm: number; cutWidthMm: number } {
  if (!deductEdgeBand) return { cutLengthMm: lengthMm, cutWidthMm: widthMm };
  const netDeduct = (t: EdgeBandThickness) => {
    const et = edgeThicknessMm(t);
    if (et <= 0) return 0;
    // Prefrezarea ia din placă înainte de lipirea cantului: scăderea netă = max(0, cant - prefrezare)
    return Math.max(0, et - preMillingMm);
  };
  // front & back sunt pe latura lungă => reduc widthMm; left & right sunt pe latura scurtă => reduc lengthMm
  const deductW = netDeduct(edges.front) + netDeduct(edges.back);
  const deductL = netDeduct(edges.left) + netDeduct(edges.right);
  return {
    cutLengthMm: Math.max(30, Math.round(lengthMm - deductL)),
    cutWidthMm: Math.max(30, Math.round(widthMm - deductW)),
  };
}

/**
 * Calculează lista completă de debitare (Cut List), optimizarea 2D pe coli, feroneria
 * și costul real pentru un ansamblu Puzzle (`CustomAssembly`).
 */
export function computeAssemblyCutList(assembly: CustomAssembly): CutListSummary {
  const ws = assembly.workshop;
  const deductEdgeBand = ws?.deductEdgeBand ?? false;
  const preMillingMm = ws?.preMillingMm ?? 0;
  const priceOverrides = ws?.materialPriceOverrides ?? {};

  const rawPanels: Array<{
    part: string;
    role: CutPanel['role'];
    materialId: string;
    lengthMm: number;
    widthMm: number;
    thicknessMm: number;
    qty: number;
    grain: GrainDirection;
    grainGroup?: string;
    topSlopeMm?: number;
    cutoutSummary?: string;
    edges: CustomPartEdges;
  }> = [];

  const hwMap = new Map<
    string,
    { id: string; name: string; qty: number; unit: string; unitPriceMinor: number }
  >();
  const addHw = (id: string, name: string, qty: number, unit: string, unitPriceMinor: number) => {
    if (qty <= 0) return;
    const prev = hwMap.get(id);
    if (prev) prev.qty += qty;
    else hwMap.set(id, { id, name, qty, unit, unitPriceMinor });
  };

  const pushRaw = (
    part: string,
    role: CutPanel['role'],
    materialId: string,
    dimA: number,
    dimB: number,
    thicknessMm: number,
    qty: number,
    grain: GrainDirection,
    edges: CustomPartEdges,
    extra?: { grainGroup?: string; topSlopeMm?: number; cutoutSummary?: string },
  ) => {
    if (qty <= 0) return;
    const a = Math.max(30, Math.round(dimA));
    const b = Math.max(30, Math.round(dimB));
    const keepOrder = grain !== 'none' || Boolean(extra?.grainGroup);
    const lengthMm = keepOrder ? a : Math.max(a, b);
    const widthMm = keepOrder ? b : Math.min(a, b);
    rawPanels.push({
      part,
      role,
      materialId,
      lengthMm,
      widthMm,
      thicknessMm: Math.max(2, Math.round(thicknessMm)),
      qty,
      grain,
      ...(extra?.grainGroup ? { grainGroup: extra.grainGroup } : {}),
      ...(extra?.topSlopeMm ? { topSlopeMm: extra.topSlopeMm } : {}),
      ...(extra?.cutoutSummary ? { cutoutSummary: extra.cutoutSummary } : {}),
      edges,
    });
  };

  const bodyMatId = assembly.defaults.bodyMaterialId;
  const backMatId = assembly.defaults.backMaterialId;
  let structuralBoardsCount = 0;
  let slidingDoorsCount = 0;
  let totalLedMm = 0;

  const hingeLabelFor = (
    overlay?: string,
    angle?: number,
  ): { id: string; name: string; price: number } => {
    const ov =
      overlay === 'inset' ? 'îngropată' : overlay === 'half' ? 'semi-aplicată' : 'aplicată';
    if (angle && angle >= 155) {
      return {
        id: `hinges-${overlay ?? 'full'}-${angle}`,
        name: `Balama ${ov} ${angle}° cu amortizare (zero-protrusion)`,
        price: 3800,
      };
    }
    return {
      id: `hinges-${overlay ?? 'full'}`,
      name: `Balama ${ov} 110° cu amortizare (soft-close)`,
      price: 1850,
    };
  };

  for (const p of assembly.parts) {
    const matId = resolvePartMaterialId(assembly, p);
    const effW = p.rotationDeg === 90 ? p.depthMm : p.widthMm;
    const effD = p.rotationDeg === 90 ? p.widthMm : p.depthMm;
    const effH = p.heightMm;
    const cutoutSummary =
      p.cutouts && p.cutouts.length > 0
        ? p.cutouts.map((c) => `${c.kind}(${c.widthMm}×${c.heightMm})`).join(', ')
        : undefined;
    for (const c of p.cutouts ?? []) {
      if (c.kind === 'led_channel') totalLedMm += Math.max(c.widthMm, c.heightMm);
    }
    const extraMeta = {
      ...(p.grainGroup ? { grainGroup: p.grainGroup } : {}),
      ...(p.topSlopeMm ? { topSlopeMm: p.topSlopeMm } : {}),
      ...(cutoutSummary ? { cutoutSummary } : {}),
    };

    if (p.kind === 'horizontal') {
      structuralBoardsCount++;
      pushRaw(
        p.name,
        p.role === 'top' ? 'top' : 'body',
        matId,
        effW,
        effD,
        p.thicknessMm,
        1,
        p.grain,
        p.edges,
        extraMeta,
      );
    } else if (p.kind === 'vertical') {
      structuralBoardsCount++;
      pushRaw(p.name, 'body', matId, effH, effD, p.thicknessMm, 1, p.grain, p.edges, extraMeta);
    } else if (p.kind === 'filler') {
      structuralBoardsCount++;
      pushRaw(p.name, 'front', matId, effH, effW, p.thicknessMm, 1, p.grain, p.edges, extraMeta);
    } else if (p.kind === 'back') {
      pushRaw(p.name, 'back', matId, effH, effW, p.thicknessMm, 1, p.grain, p.edges, extraMeta);
    } else if (p.kind === 'door_left' || p.kind === 'door_right') {
      pushRaw(p.name, 'front', matId, effH, effW, p.thicknessMm, 1, p.grain, p.edges, extraMeta);
      const hinges = effH > 2000 ? 5 : effH > 1500 ? 4 : effH > 900 ? 3 : 2;
      const hl = hingeLabelFor(p.doorOverlay, p.hingeAngleDeg);
      addHw(hl.id, hl.name, hinges, 'buc', hl.price);
      if (p.handleStyle === 'push') {
        addHw('push', 'Sistem push-to-open (Tip-On)', 1, 'buc', 2400);
      } else if (p.handleStyle === 'gola') {
        addHw('gola', 'Profil aluminiu Gola', 1, 'ml', 6500);
      } else {
        addHw('handles', 'Mâner mobilier', 1, 'buc', 3200);
      }
    } else if (p.kind === 'door_double') {
      const gap = p.frontGapMm ?? assembly.defaults.frontGapMm;
      const leafW = Math.max(80, Math.floor((effW - gap) / 2));
      pushRaw(
        `${p.name} (foaie)`,
        'front',
        matId,
        effH,
        leafW,
        p.thicknessMm,
        2,
        p.grain,
        p.edges,
        extraMeta,
      );
      const hinges = (effH > 2000 ? 5 : effH > 1500 ? 4 : effH > 900 ? 3 : 2) * 2;
      const hl = hingeLabelFor(p.doorOverlay, p.hingeAngleDeg);
      addHw(hl.id, hl.name, hinges, 'buc', hl.price);
      if (p.handleStyle === 'push') {
        addHw('push', 'Sistem push-to-open (Tip-On)', 2, 'buc', 2400);
      } else if (p.handleStyle === 'gola') {
        addHw('gola', 'Profil aluminiu Gola', 2, 'ml', 6500);
      } else {
        addHw('handles', 'Mâner mobilier', 2, 'buc', 3200);
      }
    } else if (p.kind === 'door_sliding') {
      slidingDoorsCount++;
      pushRaw(p.name, 'front', matId, effH, effW, p.thicknessMm, 1, p.grain, p.edges, extraMeta);
    } else if (p.kind === 'door_glass') {
      const stileW = Math.min(70, Math.max(40, Math.round(effW * 0.14)));
      const glassMatId = p.glassMaterialId ?? 'mat.furn.glass-clear';
      pushRaw(
        `${p.name} — ramă verticală`,
        'front',
        matId,
        effH,
        stileW,
        p.thicknessMm,
        2,
        p.grain,
        p.edges,
      );
      pushRaw(
        `${p.name} — ramă orizontală`,
        'front',
        matId,
        Math.max(60, effW - 2 * stileW),
        stileW,
        p.thicknessMm,
        2,
        p.grain,
        p.edges,
      );
      const glassSpec = getFurnitureMaterialSpec(glassMatId);
      pushRaw(
        `${p.name} — panou ${glassSpec.name}`,
        'glass',
        glassMatId,
        Math.max(80, effH - 2 * stileW + 14),
        Math.max(80, effW - 2 * stileW + 14),
        glassSpec.defaultThicknessMm,
        1,
        'none',
        { front: 'none', back: 'none', left: 'none', right: 'none' },
      );
      const hinges = effH > 2000 ? 5 : effH > 1500 ? 4 : effH > 900 ? 3 : 2;
      const hl = hingeLabelFor(p.doorOverlay, p.hingeAngleDeg);
      addHw(hl.id, hl.name, hinges, 'buc', hl.price);
      if (p.handleStyle === 'push') addHw('push', 'Sistem push-to-open (Tip-On)', 1, 'buc', 2400);
      else addHw('handles', 'Mâner mobilier', 1, 'buc', 3200);
    } else if (p.kind === 'drawer') {
      const frontEdges = p.edges;
      const boxEdges: CustomPartEdges = { front: '0.4', back: 'none', left: 'none', right: 'none' };
      const noEdges: CustomPartEdges = { front: 'none', back: 'none', left: 'none', right: 'none' };

      pushRaw(
        `${p.name} — front`,
        'front',
        matId,
        effW,
        effH,
        p.thicknessMm,
        1,
        p.grain,
        frontEdges,
        extraMeta,
      );

      if (p.drawerSystem === 'metalbox_16') {
        // Sistem Metalbox (Blum Tandembox / Legrabox / Hettich): FĂRĂ laterale PAL, doar fund + spate 16 mm!
        const nominalD = Math.max(270, Math.min(550, Math.floor((effD - 30) / 50) * 50));
        const innerCabW = Math.max(120, effW - 36);
        const mbBottomW = Math.max(80, innerCabW - 75);
        const mbBackW = Math.max(80, innerCabW - 87);
        const mbBackH = Math.max(68, Math.min(effH - 40, 170));
        pushRaw(
          `${p.name} — fund Metalbox (16 mm)`,
          'body',
          bodyMatId,
          nominalD - 24,
          mbBottomW,
          16,
          1,
          'none',
          noEdges,
        );
        pushRaw(
          `${p.name} — spate Metalbox (16 mm)`,
          'body',
          bodyMatId,
          mbBackW,
          mbBackH,
          16,
          1,
          'none',
          boxEdges,
        );
        addHw(
          'metalbox-kit',
          `Kit sertar Metalbox (Tandembox/Legrabox) ${nominalD} mm + glisiere soft-close`,
          1,
          'set',
          16500,
        );
      } else {
        // Cutie clasică din PAL 18 mm + fund PFL 4 mm + glisiere Tandem
        const boxH = Math.max(70, Math.min(effH - 35, 160));
        const boxD = Math.max(150, effD - 45);
        const boxInnerW = Math.max(80, effW - 26 - 36);

        pushRaw('Lateral cutie sertar', 'body', bodyMatId, boxD, boxH, 18, 2, 'none', boxEdges);
        pushRaw(
          'Spate / față cutie sertar',
          'body',
          bodyMatId,
          boxInnerW,
          boxH,
          18,
          2,
          'none',
          boxEdges,
        );
        pushRaw(
          'Fund sertar (PFL/HDF)',
          'back',
          backMatId,
          boxD - 10,
          boxInnerW + 20,
          4,
          1,
          'none',
          noEdges,
        );
        addHw('slides', 'Set glisiere sertar tandem cu amortizare', 1, 'set', 7800);
      }

      if (p.handleStyle === 'push') addHw('push', 'Sistem push-to-open sertar', 1, 'buc', 2400);
      else if (p.handleStyle === 'gola') addHw('gola', 'Profil aluminiu Gola', 1, 'ml', 6500);
      else addHw('handles', 'Mâner sertar', 1, 'buc', 2800);
    } else if (p.kind === 'rod') {
      addHw('rod', 'Bară haine aluminiu + suporturi laterale', 1, 'set', 4500);
    } else if (p.kind === 'leg') {
      const isFrame = effH > 350;
      if (isFrame) {
        addHw('metal-frame', 'Cadru metalic sudat vopsit electrostatic', 1, 'buc', 24000);
      } else {
        const legCount = effW > 1400 ? 6 : 4;
        addHw('legs', 'Picior reglabil mobilier', legCount, 'buc', 1250);
      }
    } else if (p.kind === 'handle') {
      if (p.handleStyle === 'push') addHw('push', 'Sistem push-to-open', 1, 'buc', 2400);
      else if (p.handleStyle === 'gola') addHw('gola', 'Profil aluminiu Gola', 1, 'ml', 6500);
      else addHw('handles', 'Mâner profil / bară', 1, 'buc', 3200);
    }
  }

  if (slidingDoorsCount > 0) {
    addHw(
      'sliding-kit',
      'Sistem complet uși culisante (șine aluminiu + role + amortizoare)',
      Math.max(1, Math.ceil(slidingDoorsCount / 3)),
      'set',
      52000,
    );
  }
  if (structuralBoardsCount > 0) {
    addHw(
      'fasteners',
      'Demontabili excentrici, dibluri & șuruburi asamblare',
      Math.max(1, Math.ceil(structuralBoardsCount / 8)),
      'set',
      4500,
    );
  }
  if (totalLedMm > 0) {
    const ledMl = Math.max(1, Math.ceil(totalLedMm / 1000));
    const psuW = Math.ceil(((totalLedMm / 1000) * (ws?.ledWattsPerM ?? 12) * 1.2) / 10) * 10;
    addHw('led-strip', 'Bandă LED + profil aluminiu încastrat & dispersor', ledMl, 'ml', 4800);
    addHw('led-psu', `Sursă alimentare LED 12V/24V (${psuW} W)`, 1, 'buc', 8500);
  }

  // Agregare panouri identice (material + grosime + dimensiuni + fibră + grup + canturi + nume)
  const grouped = new Map<
    string,
    {
      part: string;
      role: CutPanel['role'];
      materialId: string;
      lengthMm: number;
      widthMm: number;
      thicknessMm: number;
      qty: number;
      grain: GrainDirection;
      grainGroup?: string;
      topSlopeMm?: number;
      cutoutSummary?: string;
      edges: CustomPartEdges;
    }
  >();

  for (const r of rawPanels) {
    const key = [
      r.part,
      r.role,
      r.materialId,
      r.lengthMm,
      r.widthMm,
      r.thicknessMm,
      r.grain,
      r.grainGroup ?? '',
      r.topSlopeMm ?? 0,
      r.cutoutSummary ?? '',
      r.edges.front,
      r.edges.back,
      r.edges.left,
      r.edges.right,
    ].join('|');
    const prev = grouped.get(key);
    if (prev) prev.qty += r.qty;
    else grouped.set(key, { ...r });
  }

  const panels: CutPanel[] = [];
  let pIdx = 0;
  for (const g of grouped.values()) {
    const spec = getFurnitureMaterialSpec(g.materialId);
    const unitPriceM2Minor =
      priceOverrides[g.materialId] ?? getMaterialPricePerM2Minor(spec, g.thicknessMm);
    const { cutLengthMm, cutWidthMm } = computeCutDims(
      g.lengthMm,
      g.widthMm,
      g.edges,
      deductEdgeBand,
      preMillingMm,
    );
    const areaM2 = round2(((cutLengthMm * cutWidthMm) / 1_000_000) * g.qty);
    const eLens = computeEdgeLengths(g.lengthMm, g.widthMm, g.edges);
    const costMinor = Math.round(areaM2 * WASTE_FACTOR * unitPriceM2Minor);
    panels.push({
      id: `p${++pIdx}`,
      part: g.part,
      role: g.role,
      materialId: g.materialId,
      material: `${spec.name} (${g.thicknessMm} mm)`,
      family: spec.family,
      lengthMm: g.lengthMm,
      widthMm: g.widthMm,
      cutLengthMm,
      cutWidthMm,
      thicknessMm: g.thicknessMm,
      qty: g.qty,
      grain: g.grain,
      ...(g.grainGroup ? { grainGroup: g.grainGroup } : {}),
      ...(g.topSlopeMm ? { topSlopeMm: g.topSlopeMm } : {}),
      ...(g.cutoutSummary ? { cutoutSummary: g.cutoutSummary } : {}),
      edges: g.edges,
      edgeSummary: edgeBandCode(g.edges),
      edgeBandPerPieceMm: eLens.total,
      edge04PerPieceMm: eLens.edge04,
      edge2PerPieceMm: eLens.edge2,
      areaM2,
      unitPriceM2Minor,
      costMinor,
    });
  }

  // Sortare deterministă pe Material → Grosime → Arie descrescătoare
  panels.sort(
    (a, b) =>
      a.material.localeCompare(b.material) ||
      b.thicknessMm - a.thicknessMm ||
      b.areaM2 - a.areaM2 ||
      a.part.localeCompare(b.part),
  );

  // Optimizare 2D pe coli standard + Banca de Resturi + Continuitate fibră (Sheet Nesting)
  const nestingInput: NestingInputPanel[] = panels.map((p) => ({
    id: p.id,
    label: p.part,
    materialId: p.materialId,
    materialName: getFurnitureMaterialSpec(p.materialId).name,
    family: p.family,
    lengthMm: p.cutLengthMm,
    widthMm: p.cutWidthMm,
    thicknessMm: p.thicknessMm,
    qty: p.qty,
    grain: p.grain,
    edgeSummary: p.edgeSummary,
    ...(p.grainGroup ? { grainGroup: p.grainGroup } : {}),
  }));
  const nesting = computeSheetNesting(nestingInput, {
    kerfMm: ws?.sawKerfMm,
    trimMm: ws?.sheetTrimMm,
    cutDirection: ws?.cutDirection,
    offcuts: assembly.offcuts,
  });
  const nestingByKey = new Map(nesting.groups.map((g) => [g.key, g]));

  // Grupare costuri pe Material + Grosime
  const matGroupMap = new Map<string, MaterialCostGroup>();
  let boardNetM2 = 0;
  let backAreaM2 = 0;
  let glassAreaM2 = 0;
  let boardsMinor = 0;
  let backMinor = 0;
  let glassMinor = 0;
  let edge04Mm = 0;
  let edge2Mm = 0;
  let totalPieceCount = 0;

  for (const p of panels) {
    totalPieceCount += p.qty;
    edge04Mm += p.edge04PerPieceMm * p.qty;
    edge2Mm += p.edge2PerPieceMm * p.qty;
    const spec = getFurnitureMaterialSpec(p.materialId);
    const gKey = `${p.materialId}@${p.thicknessMm}`;
    const nestGrp = nestingByKey.get(gKey);
    const prev = matGroupMap.get(gKey);
    if (prev) {
      prev.panelCount += p.qty;
      prev.netAreaM2 = round2(prev.netAreaM2 + p.areaM2);
      prev.grossAreaM2 = round2(prev.netAreaM2 * WASTE_FACTOR);
      prev.costMinor += p.costMinor;
    } else {
      matGroupMap.set(gKey, {
        materialId: p.materialId,
        materialName: spec.name,
        family: spec.family,
        familyLabel: FURNITURE_FAMILY_LABELS[spec.family],
        thicknessMm: p.thicknessMm,
        panelCount: p.qty,
        netAreaM2: p.areaM2,
        grossAreaM2: round2(p.areaM2 * WASTE_FACTOR),
        sheetsNeeded: nestGrp?.sheets.length ?? 0,
        utilizationPct: nestGrp?.utilizationPct ?? 0,
        unitPriceM2Minor: p.unitPriceM2Minor,
        costMinor: p.costMinor,
      });
    }

    if (p.role === 'back' || p.family === 'hdf') {
      backAreaM2 += p.areaM2;
      backMinor += p.costMinor;
    } else if (p.role === 'glass' || p.family === 'glass') {
      glassAreaM2 += p.areaM2;
      glassMinor += p.costMinor;
    } else {
      boardNetM2 += p.areaM2;
      boardsMinor += p.costMinor;
    }
  }

  const hardware: HardwareItem[] = [...hwMap.values()].map((h) => ({
    ...h,
    totalMinor: h.qty * h.unitPriceMinor,
  }));

  const boardAreaNetM2 = round2(boardNetM2);
  const boardAreaGrossM2 = round2(boardNetM2 * WASTE_FACTOR);
  const backArea = round2(backAreaM2);
  const glassArea = round2(glassAreaM2);
  const edgeBand04Ml = round2(edge04Mm / 1000);
  const edgeBand2Ml = round2(edge2Mm / 1000);
  const edgeBandMl = round2((edge04Mm + edge2Mm) / 1000);
  const sheetsNeeded = nesting.totalSheets;

  const edgeBandMinor = Math.round(
    edgeBand04Ml * PRICE_EDGE_04_ML_MINOR + edgeBand2Ml * PRICE_EDGE_2_ML_MINOR,
  );
  const hardwareMinor = hardware.reduce((s, h) => s + h.totalMinor, 0);
  const cuttingMinor =
    totalPieceCount > 0
      ? Math.round(
          (boardAreaGrossM2 + backArea + glassArea) * PRICE_CUTTING_M2_MINOR +
            totalPieceCount * PRICE_CUTTING_PIECE_MINOR,
        )
      : 0;
  const totalMinor =
    boardsMinor + backMinor + glassMinor + edgeBandMinor + hardwareMinor + cuttingMinor;

  const laborMinor = Math.round((ws?.laborHourRateMinor ?? 0) * (ws?.estimatedHours ?? 0));
  const subtotalMinor = totalMinor + laborMinor;
  const markupPct = ws?.markupPct ?? 30;
  const markupMinor = Math.round((subtotalMinor * markupPct) / 100);
  const clientTotalMinor = subtotalMinor + markupMinor;

  return {
    panels,
    hardware,
    byMaterial: [...matGroupMap.values()].sort((a, b) => b.costMinor - a.costMinor),
    nesting,
    boardAreaNetM2,
    boardAreaGrossM2,
    backAreaM2: backArea,
    glassAreaM2: glassArea,
    sheetsNeeded,
    edgeBandMl,
    edgeBand04Ml,
    edgeBand2Ml,
    cost: {
      boardsMinor,
      backMinor,
      glassMinor,
      edgeBandMinor,
      hardwareMinor,
      cuttingMinor,
      totalMinor,
    },
    clientQuote: {
      internalCostMinor: totalMinor,
      laborMinor,
      subtotalMinor,
      markupPct,
      markupMinor,
      clientTotalMinor,
    },
  };
}

/** Compatibilitate directă: calculează fișa de debitare din `recipeId + size + params` prin motorul unificat. */
export function computeCutList(
  recipeId: string,
  size: ObjectSize,
  params: ObjectParams,
): CutListSummary {
  const assembly = templateToAssembly(recipeId, size, params);
  return computeAssemblyCutList(assembly);
}

// ───────────── Export CSV & XLSX (partea pură) ─────────────

const csvSafe = (s: string, sep: string): string => {
  const guarded = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return guarded.includes(sep) || guarded.includes('"') || guarded.includes('\n')
    ? `"${guarded.replace(/"/g, '""')}"`
    : guarded;
};

/** Exportă fișa de debitare completă (panouri pe materiale + canturi + feronerie + croiere + cost) ca CSV UTF-8 cu BOM. */
export function cutListToCsv(
  pieceName: string,
  size: ObjectSize,
  cutList: CutListSummary,
  sep: ';' | ',' = ';',
): string {
  const row = (cols: Array<string | number>) => cols.map((c) => csvSafe(String(c), sep)).join(sep);
  const lines: string[] = [
    row(['Fișă debitare', pieceName, `${size.widthMm} × ${size.depthMm} × ${size.heightMm} mm`]),
    '',
    row([
      'Piesă',
      'Familie',
      'Material & Decor',
      'Lungime (mm)',
      'Lățime (mm)',
      'Grosime (mm)',
      'Fibră',
      'Canturi (F/S/St/Dr)',
      'Cantitate',
      'Arie totală (m²)',
      'Cant ABS total (ml)',
      'Cost estimat (RON)',
    ]),
    ...cutList.panels.map((p) =>
      row([
        p.part,
        FURNITURE_FAMILY_LABELS[p.family],
        p.material,
        p.lengthMm,
        p.widthMm,
        p.thicknessMm,
        GRAIN_LABELS[p.grain],
        p.edgeSummary,
        p.qty,
        p.areaM2.toFixed(2),
        ((p.edgeBandPerPieceMm * p.qty) / 1000).toFixed(2),
        (p.costMinor / 100).toFixed(2),
      ]),
    ),
    '',
    row([
      'Optimizare coli 2D',
      'Grosime (mm)',
      'Coală standard (mm)',
      'Coli necesare',
      'Utilizare (%)',
      'Pierdere (%)',
    ]),
    ...cutList.nesting.groups.map((g) =>
      row([
        g.materialName,
        g.thicknessMm,
        `${g.sheetWidthMm}×${g.sheetHeightMm}`,
        g.sheets.length,
        `${g.utilizationPct}%`,
        `${g.wastePct}%`,
      ]),
    ),
    '',
    row(['Feronerie', 'Cantitate', 'UM', 'Preț unitar estimat (RON)', 'Total (RON)']),
    ...cutList.hardware.map((h) =>
      row([
        h.name,
        h.qty,
        h.unit,
        (h.unitPriceMinor / 100).toFixed(2),
        (h.totalMinor / 100).toFixed(2),
      ]),
    ),
    '',
    row(['Sumar', 'Valoare']),
    row(['Suprafață netă plăci (m²)', cutList.boardAreaNetM2.toFixed(2)]),
    row(['Suprafață brută cu pierdere (m²)', cutList.boardAreaGrossM2.toFixed(2)]),
    row(['Coli standard necesare (2D Nesting)', cutList.sheetsNeeded]),
    row(['Utilizare medie coli (%)', `${cutList.nesting.overallUtilizationPct}%`]),
    row(['Spate PFL/HDF (m²)', cutList.backAreaM2.toFixed(2)]),
    row(['Sticlă / Oglindă (m²)', cutList.glassAreaM2.toFixed(2)]),
    row(['Total cant ABS (ml)', cutList.edgeBandMl.toFixed(2)]),
    row(['  din care cant ABS 0.4 mm (ml)', cutList.edgeBand04Ml.toFixed(2)]),
    row(['  din care cant ABS 2 mm (ml)', cutList.edgeBand2Ml.toFixed(2)]),
    row(['Cost estimativ demonstrativ (RON)', (cutList.cost.totalMinor / 100).toFixed(2)]),
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

const xText = (value: string, fontWeight?: 'bold'): XlsxCell => ({
  value,
  type: String,
  ...(fontWeight ? { fontWeight } : {}),
});
const xHead = (value: string): XlsxCell => xText(value, 'bold');
const xNum = (value: number, format = '#,##0.##'): XlsxCell => ({ value, type: Number, format });
const xMoney = (minor: number, bold = false): XlsxCell => ({
  value: minor / 100,
  type: Number,
  format: '#,##0.00',
  ...(bold ? { fontWeight: 'bold' } : {}),
});

/** Construiește foile pure XLSX pentru exportul Excel al fișei de debitare (fără biblioteci externe în domain). */
export function cutListToXlsxSheets(
  pieceName: string,
  size: ObjectSize,
  cutList: CutListSummary,
  currency = 'RON',
): XlsxSheet[] {
  const summary: XlsxSheet = {
    sheet: 'Sumar & Cost',
    columns: [{ width: 38 }, { width: 18 }, { width: 18 }],
    data: [
      [xHead(`Fișă debitare — ${pieceName}`)],
      [
        xText('Dimensiuni gabarit (L × A × H)'),
        xText(`${size.widthMm} × ${size.depthMm} × ${size.heightMm} mm`),
      ],
      [xText('Coli standard necesare (2D Nesting)'), xNum(cutList.sheetsNeeded, '#,##0')],
      [xText('Utilizare medie coli (%)'), xNum(cutList.nesting.overallUtilizationPct, '0.0')],
      [xText('Pierdere medie croiere (%)'), xNum(cutList.nesting.overallWastePct, '0.0')],
      [xText('Suprafață netă plăci (m²)'), xNum(cutList.boardAreaNetM2)],
      [xText('Spate PFL / HDF (m²)'), xNum(cutList.backAreaM2)],
      [xText('Sticlă / Oglindă (m²)'), xNum(cutList.glassAreaM2)],
      [xText('Cant ABS 0.4 mm (ml)'), xNum(cutList.edgeBand04Ml)],
      [xText('Cant ABS 2 mm (ml)'), xNum(cutList.edgeBand2Ml)],
      [],
      [xHead('Defalcare cost estimativ'), xHead(`Valoare (${currency})`)],
      [xText('Plăci (PAL / MDF / Lemn / Placaj / Blat)'), xMoney(cutList.cost.boardsMinor)],
      [xText('Spate PFL / HDF'), xMoney(cutList.cost.backMinor)],
      [xText('Sticlă / Oglindă'), xMoney(cutList.cost.glassMinor)],
      [xText('Cant ABS & aplicare'), xMoney(cutList.cost.edgeBandMinor)],
      [xText('Debitare & găurire CNC'), xMoney(cutList.cost.cuttingMinor)],
      [xText('Feronerie & accesorii'), xMoney(cutList.cost.hardwareMinor)],
      [xHead(`TOTAL ESTIMAT (${currency})`), xMoney(cutList.cost.totalMinor, true)],
    ],
  };

  const panelsSheet: XlsxSheet = {
    sheet: 'Panouri debitare',
    columns: [
      { width: 28 },
      { width: 16 },
      { width: 28 },
      { width: 12 },
      { width: 12 },
      { width: 10 },
      { width: 22 },
      { width: 20 },
      { width: 8 },
      { width: 12 },
      { width: 12 },
      { width: 14 },
    ],
    data: [
      [
        xHead('Piesă'),
        xHead('Familie'),
        xHead('Material & Decor'),
        xHead('L (mm)'),
        xHead('l (mm)'),
        xHead('g (mm)'),
        xHead('Fibră'),
        xHead('Canturi'),
        xHead('Buc'),
        xHead('Arie (m²)'),
        xHead('Cant (ml)'),
        xHead(`Cost (${currency})`),
      ],
      ...cutList.panels.map((p) => [
        xText(p.part),
        xText(FURNITURE_FAMILY_LABELS[p.family]),
        xText(p.material),
        xNum(p.lengthMm, '#,##0'),
        xNum(p.widthMm, '#,##0'),
        xNum(p.thicknessMm, '#,##0'),
        xText(GRAIN_LABELS[p.grain]),
        xText(p.edgeSummary),
        xNum(p.qty, '#,##0'),
        xNum(p.areaM2),
        xNum(round2((p.edgeBandPerPieceMm * p.qty) / 1000)),
        xMoney(p.costMinor),
      ]),
    ],
  };

  const hardwareAndNesting: XlsxSheet = {
    sheet: 'Feronerie & Croiere',
    columns: [{ width: 40 }, { width: 14 }, { width: 14 }, { width: 16 }, { width: 16 }],
    data: [
      [
        xHead('Feronerie & Accesorii'),
        xHead('Cantitate'),
        xHead('UM'),
        xHead(`Preț unitar (${currency})`),
        xHead(`Total (${currency})`),
      ],
      ...cutList.hardware.map((h) => [
        xText(h.name),
        xNum(h.qty, '#,##0'),
        xText(h.unit),
        xMoney(h.unitPriceMinor),
        xMoney(h.totalMinor),
      ]),
      [],
      [
        xHead('Optimizare 2D pe coli'),
        xHead('Grosime (mm)'),
        xHead('Coală (mm)'),
        xHead('Coli necesare'),
        xHead('Utilizare (%)'),
      ],
      ...cutList.nesting.groups.map((g) => [
        xText(g.materialName),
        xNum(g.thicknessMm, '#,##0'),
        xText(`${g.sheetWidthMm}×${g.sheetHeightMm}`),
        xNum(g.sheets.length, '#,##0'),
        xNum(g.utilizationPct, '0.0'),
      ]),
    ],
  };

  return [summary, panelsSheet, hardwareAndNesting];
}
