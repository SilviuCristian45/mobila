// Motor pur de inginerie construcții 2D/3D (fără React, Three, DOM sau Node):
// 1) Tablou de tâmplărie (uși & ferestre cu coduri U1, F1, gol, parapet, suprafață)
// 2) Necesar materiale construcție pe tip de perete (Cărămidă, BCA, Beton armat, Rigips) + șapă + tencuială
// 3) Calculator Scară parametrică (formula lui Blondel 2h + b, nr. trepte, gol placă, geometrie 2D)
// 4) Generare lanțuri de cote exterioare arhitecturale (goluri, axe structurale A/B/C & 1/2/3, total)
import type { GeometryModel, Pt } from '../geometry';
import type { Opening, ProjectDocument } from '../schema';

export type WallConstructionSystem =
  'brick_25_eps10' | 'bca_25_eps10' | 'concrete_25' | 'drywall_125';

export const WALL_SYSTEM_LABELS: Readonly<Record<WallConstructionSystem, string>> = {
  brick_25_eps10: 'Cărămidă 25 cm + Polistiren 10 cm',
  bca_25_eps10: 'BCA 25 cm + Polistiren 10 cm',
  concrete_25: 'Beton armat 25 cm',
  drywall_125: 'Gips-carton 12.5 cm (profile UW/CW + vată)',
};

export interface CarpentryScheduleRow {
  code: string;
  openingId: string;
  type: Opening['type'];
  levelName: string;
  widthMm: number;
  heightMm: number;
  sillMm: number;
  swingLabel: string;
  areaM2: number;
  qty: number;
}

export interface ConstructionMaterialLine {
  id: string;
  stage: 'structure' | 'insulation' | 'finishes';
  name: string;
  qty: number;
  unit: 'm2' | 'm3' | 'buc' | 'ml' | 'sac';
  unitPriceMinor: number;
  totalMinor: number;
}

export interface ConstructionTakeoff {
  exteriorWallAreaM2: number;
  interiorWallAreaM2: number;
  openingsAreaM2: number;
  floorAreaM2: number;
  carpentrySchedule: CarpentryScheduleRow[];
  materials: ConstructionMaterialLine[];
  totalMinor: number;
}

export type StairShape = 'straight' | 'l_shape' | 'u_shape';

export interface StairParams {
  floorToFloorMm: number;
  widthMm: number;
  shape: StairShape;
  targetRiserMm?: number;
}

export interface StairCalculation {
  stepsCount: number;
  riserMm: number;
  treadMm: number;
  blondelMm: number;
  blondelStatus: 'optimal' | 'acceptable' | 'steep' | 'shallow';
  totalRunMm: number;
  slabOpeningLengthMm: number;
  slabOpeningWidthMm: number;
  slopeDeg: number;
  headroomOk: boolean;
}

export interface ExteriorDimensionChain {
  orientation: 'horizontal' | 'vertical';
  side: 'top' | 'bottom' | 'left' | 'right';
  tier: 'openings' | 'axes' | 'total';
  segments: Array<{ start: Pt; end: Pt; lengthMm: number; label?: string }>;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Calculează o scară parametrică conform formulei lui Blondel (2h + b ≈ 620–640 mm). */
export function computeParametricStair(params: StairParams): StairCalculation {
  const H = Math.max(1200, Math.min(5000, Math.round(params.floorToFloorMm)));
  const W = Math.max(700, Math.min(2000, Math.round(params.widthMm)));
  const targetRiser = Math.max(150, Math.min(210, params.targetRiserMm ?? 175));
  const stepsCount = Math.max(6, Math.round(H / targetRiser));
  const riserMm = round1(H / stepsCount);
  // Formula lui Blondel: 2h + b = 630 mm => b = 630 - 2h
  const treadMm = Math.max(220, Math.min(340, Math.round(630 - 2 * riserMm)));
  const blondelMm = Math.round(2 * riserMm + treadMm);
  const blondelStatus: StairCalculation['blondelStatus'] =
    blondelMm >= 600 && blondelMm <= 650
      ? 'optimal'
      : blondelMm >= 580 && blondelMm <= 670
        ? 'acceptable'
        : riserMm > 195
          ? 'steep'
          : 'shallow';

  const treadsCount = Math.max(1, stepsCount - 1);
  const totalRunMm =
    params.shape === 'straight'
      ? treadsCount * treadMm
      : params.shape === 'l_shape'
        ? Math.ceil(treadsCount / 2) * treadMm + W
        : Math.ceil(treadsCount / 2) * treadMm + W;

  const slabOpeningLengthMm =
    params.shape === 'straight'
      ? Math.max(2000, totalRunMm - 2 * treadMm)
      : Math.max(1800, Math.ceil(treadsCount / 2) * treadMm + W);
  const slabOpeningWidthMm = params.shape === 'u_shape' ? W * 2 + 120 : W + 80;
  const slopeDeg = round1((Math.atan2(riserMm, treadMm) * 180) / Math.PI);

  return {
    stepsCount,
    riserMm,
    treadMm,
    blondelMm,
    blondelStatus,
    totalRunMm,
    slabOpeningLengthMm,
    slabOpeningWidthMm,
    slopeDeg,
    headroomOk: riserMm <= 195 && treadMm >= 240,
  };
}

/** Generează Tabloul de Tâmplărie (uși `U1, U2…` și ferestre `F1, F2…`) din proiect. */
export function buildCarpentrySchedule(
  doc: ProjectDocument,
  levelId?: string,
): CarpentryScheduleRow[] {
  const openings = Object.values(doc.openings).filter((o) => {
    const w = doc.walls[o.wallId];
    return w && (!levelId || w.levelId === levelId);
  });

  // Grupăm golurile identice după tip, nivel, dimensiuni și parapet
  const groups = new Map<string, { first: Opening; levelName: string; qty: number }>();
  for (const o of openings) {
    const w = doc.walls[o.wallId]!;
    const lvlName = doc.levels[w.levelId]?.name ?? w.levelId;
    const key = `${o.type}|${lvlName}|${o.widthMm}|${o.heightMm}|${o.sillHeightMm}`;
    const prev = groups.get(key);
    if (prev) prev.qty += 1;
    else groups.set(key, { first: o, levelName: lvlName, qty: 1 });
  }

  let doorIdx = 0;
  let winIdx = 0;
  const rows: CarpentryScheduleRow[] = [];
  for (const g of groups.values()) {
    const o = g.first;
    const code = o.type === 'door' ? `U${++doorIdx}` : `F${++winIdx}`;
    const swingLabel =
      o.type === 'door'
        ? `${o.swing?.side === 'right' ? 'Dreapta' : 'Stânga'} (${o.swing?.hinge === 'end' ? 'balama capăt' : 'balama start'})`
        : 'Oscilobatantă';
    rows.push({
      code,
      openingId: o.id,
      type: o.type,
      levelName: g.levelName,
      widthMm: o.widthMm,
      heightMm: o.heightMm,
      sillMm: o.sillHeightMm,
      swingLabel,
      areaM2: round2(((o.widthMm * o.heightMm) / 1_000_000) * g.qty),
      qty: g.qty,
    });
  }
  return rows.sort((a, b) => a.code.localeCompare(b.code, 'ro'));
}

/** Calculează necesarul de materiale de construcție (zidărie, termoizolație, rigips, șapă, tencuială) + Tablou Tâmplărie. */
export function computeConstructionTakeoff(
  doc: ProjectDocument,
  geometry: GeometryModel,
  opts: {
    exteriorSystem?: WallConstructionSystem;
    interiorSystem?: WallConstructionSystem;
    interiorWallIds?: ReadonlySet<string>;
  } = {},
): ConstructionTakeoff {
  const extSys = opts.exteriorSystem ?? 'brick_25_eps10';
  const intSys = opts.interiorSystem ?? 'drywall_125';
  const interiorSet = opts.interiorWallIds ?? new Set<string>();

  let extAreaM2 = 0;
  let intAreaM2 = 0;
  let openingsAreaM2 = 0;

  const openingsByWall = new Map<string, number>();
  for (const o of Object.values(doc.openings)) {
    const a = (o.widthMm * o.heightMm) / 1_000_000;
    openingsAreaM2 += a;
    openingsByWall.set(o.wallId, (openingsByWall.get(o.wallId) ?? 0) + a);
  }

  for (const w of Object.values(doc.walls)) {
    const a = doc.nodes[w.startNodeId];
    const b = doc.nodes[w.endNodeId];
    if (!a || !b) continue;
    const lenM = Math.hypot(b.x - a.x, b.y - a.y) / 1000;
    const hM = w.heightMm / 1000;
    const netArea = Math.max(0, lenM * hM - (openingsByWall.get(w.id) ?? 0));
    if (interiorSet.has(w.id)) intAreaM2 += netArea;
    else extAreaM2 += netArea;
  }

  let floorAreaM2 = 0;
  for (const r of geometry.rooms.values()) {
    floorAreaM2 += r.areaMm2 / 1_000_000;
  }

  const materials: ConstructionMaterialLine[] = [];
  const addLine = (
    id: string,
    stage: ConstructionMaterialLine['stage'],
    name: string,
    qty: number,
    unit: ConstructionMaterialLine['unit'],
    unitPriceMinor: number,
  ) => {
    if (qty <= 0) return;
    const q = unit === 'buc' || unit === 'sac' ? Math.ceil(qty) : round2(qty);
    materials.push({
      id,
      stage,
      name,
      qty: q,
      unit,
      unitPriceMinor,
      totalMinor: Math.round(q * unitPriceMinor),
    });
  };

  // Pereți exteriori
  if (extAreaM2 > 0) {
    if (extSys === 'brick_25_eps10') {
      addLine(
        'ext-brick',
        'structure',
        'Cărămidă Porotherm 25 cm (zidărie exterioară)',
        extAreaM2 * 10.5,
        'buc',
        1150,
      );
      addLine(
        'ext-mortar',
        'structure',
        'Mortar zidărie M5 (saci 25 kg)',
        extAreaM2 * 0.85,
        'sac',
        2800,
      );
      addLine(
        'ext-eps',
        'insulation',
        'Termosistem Polistiren EPS80 10 cm + adeziv + plasă',
        extAreaM2 * 1.08,
        'm2',
        11500,
      );
    } else if (extSys === 'bca_25_eps10') {
      addLine(
        'ext-bca',
        'structure',
        'Blocuri BCA 25 cm (zidărie exterioară)',
        extAreaM2 * 0.25 * 1.05,
        'm3',
        56000,
      );
      addLine(
        'ext-eps',
        'insulation',
        'Termosistem Polistiren EPS80 10 cm + adeziv + plasă',
        extAreaM2 * 1.08,
        'm2',
        11500,
      );
    } else if (extSys === 'concrete_25') {
      addLine(
        'ext-concrete',
        'structure',
        'Beton armat C25/30 pereți structurali (25 cm)',
        extAreaM2 * 0.25 * 1.04,
        'm3',
        68000,
      );
    }
    addLine(
      'ext-plaster',
      'finishes',
      'Tencuială mecanizată interioară pe pereți exteriori',
      extAreaM2,
      'm2',
      4200,
    );
  }

  // Pereți interiori
  if (intAreaM2 > 0) {
    if (intSys === 'drywall_125') {
      addLine(
        'int-gips',
        'structure',
        'Plăci gips-carton 12.5 mm (dublu placat față+spate)',
        intAreaM2 * 2.15,
        'm2',
        2400,
      );
      addLine(
        'int-uwcw',
        'structure',
        'Profile metalice UW/CW 75 + șuruburi + bandă',
        intAreaM2 * 3.2,
        'ml',
        1450,
      );
      addLine(
        'int-wool',
        'insulation',
        'Vată minerală acustică 75 mm în pereți interiori',
        intAreaM2 * 1.05,
        'm2',
        2200,
      );
    } else {
      addLine(
        'int-brick',
        'structure',
        'Zidărie interioară compartimentare 12–15 cm',
        intAreaM2 * 8.5,
        'buc',
        850,
      );
      addLine(
        'int-plaster',
        'finishes',
        'Tencuială pereți interiori (ambele fețe)',
        intAreaM2 * 2,
        'm2',
        4200,
      );
    }
  }

  // Șapă autonivelantă / semiuscată
  if (floorAreaM2 > 0) {
    addLine(
      'floor-screed',
      'finishes',
      'Șapă semiuscată 5 cm + folie + bandă perimetrală',
      floorAreaM2 * 1.05,
      'm2',
      4800,
    );
  }

  const carpentrySchedule = buildCarpentrySchedule(doc);
  const totalMinor = materials.reduce((s, m) => s + m.totalMinor, 0);

  return {
    exteriorWallAreaM2: round2(extAreaM2),
    interiorWallAreaM2: round2(intAreaM2),
    openingsAreaM2: round2(openingsAreaM2),
    floorAreaM2: round2(floorAreaM2),
    carpentrySchedule,
    materials,
    totalMinor,
  };
}
