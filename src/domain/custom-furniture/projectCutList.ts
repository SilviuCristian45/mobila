// Optimizare de debitare agregată pe întreg proiectul (Multi-Corp Nesting) pentru mobilă la comandă DIY.
// Colectează toate corpurile `customAssembly` (și cele convertibile cu rețetă custom), combină plăcile pe
// material + grosime într-un singur calcul de croiere 2D, raportând economia de coli față de debitarea separată.
// 100% pur: fără React, DOM, Three sau Node.
import type { XlsxCell, XlsxSheet } from '../budget/xlsx';
import type { ProjectDocument } from '../schema';
import {
  computeAssemblyCutList,
  type CutListSummary,
  type CutPanel,
  type HardwareItem,
  type MaterialCostGroup,
} from './index';
import {
  FURNITURE_FAMILY_LABELS,
  getFurnitureMaterialSpec,
  getMaterialPricePerM2Minor,
} from './materials';
import {
  computeSheetNesting,
  type NestingInputPanel,
  type NestingSummary,
} from './nesting';

export interface ProjectCutPanel extends CutPanel {
  /** ID obiect plasat în proiect. */
  objectId: string;
  /** Nume corp (ex. „Dulap dormitor”, „Corp bază bucătărie”). */
  cabinetName: string;
  /** Cod scurt unic de etichetă (ex. `C1-01`). */
  labelCode: string;
}

export interface ProjectCabinetCutSummary {
  objectId: string;
  code: string;
  name: string;
  levelName: string;
  sizeMm: { widthMm: number; depthMm: number; heightMm: number };
  panelCount: number;
  individualSheets: number;
  edgeBandMl: number;
  costMinor: number;
}

export interface ProjectCutListSummary {
  cabinets: ProjectCabinetCutSummary[];
  panels: ProjectCutPanel[];
  hardware: HardwareItem[];
  byMaterial: MaterialCostGroup[];
  nesting: NestingSummary;
  boardAreaNetM2: number;
  boardAreaGrossM2: number;
  backAreaM2: number;
  glassAreaM2: number;
  /** Coli totale optimizate împreună pe întreg proiectul. */
  sheetsNeeded: number;
  /** Suma colilor dacă fiecare corp ar fi fost debitat separat. */
  individualSheetsTotal: number;
  /** Coli economisite prin debitare agregată multi-corp. */
  sheetsSaved: number;
  edgeBandMl: number;
  edgeBand04Ml: number;
  edgeBand2Ml: number;
  cost: CutListSummary['cost'];
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Calculează lista agregată de debitare și optimizarea 2D comună pe coli pentru toate corpurile
 * de mobilă la comandă (`customAssembly`) din proiect.
 */
export function computeProjectCutList(doc: ProjectDocument): ProjectCutListSummary {
  const customObjects = Object.values(doc.objects)
    .filter((o) => o.customAssembly && o.customAssembly.parts.length > 0)
    .sort((a, b) => (a.name ?? a.id).localeCompare(b.name ?? b.id, 'ro'));

  const cabinets: ProjectCabinetCutSummary[] = [];
  const panels: ProjectCutPanel[] = [];
  const hwMap = new Map<string, HardwareItem>();

  let individualSheetsTotal = 0;
  let boardAreaNetM2 = 0;
  let backAreaM2 = 0;
  let glassAreaM2 = 0;
  let edgeBand04Mm = 0;
  let edgeBand2Mm = 0;
  let boardsMinor = 0;
  let backMinor = 0;
  let glassMinor = 0;
  let edgeBandMinor = 0;
  let cuttingMinor = 0;

  customObjects.forEach((obj, idx) => {
    const asm = obj.customAssembly!;
    const code = `C${idx + 1}`;
    const item = doc.catalogSnapshot.items[obj.catalogItemId];
    const name = obj.name?.trim() || item?.name.ro || `Corp ${idx + 1}`;
    const levelName = doc.levels[obj.levelId]?.name ?? obj.levelId;
    const single = computeAssemblyCutList(asm);

    individualSheetsTotal += single.sheetsNeeded;
    boardAreaNetM2 += single.boardAreaNetM2;
    backAreaM2 += single.backAreaM2;
    glassAreaM2 += single.glassAreaM2;
    boardsMinor += single.cost.boardsMinor;
    backMinor += single.cost.backMinor;
    glassMinor += single.cost.glassMinor;
    edgeBandMinor += single.cost.edgeBandMinor;
    cuttingMinor += single.cost.cuttingMinor;

    const totalPieces = single.panels.reduce((s, p) => s + p.qty, 0);
    cabinets.push({
      objectId: obj.id,
      code,
      name,
      levelName,
      sizeMm: { ...obj.size },
      panelCount: totalPieces,
      individualSheets: single.sheetsNeeded,
      edgeBandMl: single.edgeBandMl,
      costMinor: single.cost.totalMinor,
    });

    single.panels.forEach((p, pIdx) => {
      const labelCode = `${code}-${String(pIdx + 1).padStart(2, '0')}`;
      edgeBand04Mm += p.edge04PerPieceMm * p.qty;
      edgeBand2Mm += p.edge2PerPieceMm * p.qty;
      panels.push({
        ...p,
        id: `${obj.id}:${p.id}`,
        objectId: obj.id,
        cabinetName: name,
        labelCode,
      });
    });

    for (const h of single.hardware) {
      const prev = hwMap.get(h.id);
      if (prev) {
        prev.qty += h.qty;
        prev.totalMinor += h.totalMinor;
      } else {
        hwMap.set(h.id, { ...h });
      }
    }
  });

  const nestingInputs: NestingInputPanel[] = panels.map((p) => ({
    id: p.id,
    label: `[${p.labelCode}] ${p.part}`,
    materialId: p.materialId,
    materialName: p.material,
    family: p.family,
    lengthMm: p.lengthMm,
    widthMm: p.widthMm,
    thicknessMm: p.thicknessMm,
    qty: p.qty,
    grain: p.grain,
    edgeSummary: p.edgeSummary,
  }));

  const nesting = computeSheetNesting(nestingInputs);
  const sheetsNeeded = nesting.totalSheets;
  const sheetsSaved = Math.max(0, individualSheetsTotal - sheetsNeeded);

  // Grupare pe material + grosime cu date reale din nesting-ul comun
  const groupAcc = new Map<
    string,
    {
      materialId: string;
      materialName: string;
      family: ProjectCutPanel['family'];
      thicknessMm: number;
      panelCount: number;
      netAreaM2: number;
      unitPriceM2Minor: number;
      costMinor: number;
    }
  >();

  for (const p of panels) {
    const key = `${p.materialId}::${p.thicknessMm}`;
    const prev = groupAcc.get(key);
    if (prev) {
      prev.panelCount += p.qty;
      prev.netAreaM2 += p.areaM2;
      prev.costMinor += p.costMinor;
    } else {
      const spec = getFurnitureMaterialSpec(p.materialId);
      groupAcc.set(key, {
        materialId: p.materialId,
        materialName: spec.name,
        family: spec.family,
        thicknessMm: p.thicknessMm,
        panelCount: p.qty,
        netAreaM2: p.areaM2,
        unitPriceM2Minor: getMaterialPricePerM2Minor(spec, p.thicknessMm),
        costMinor: p.costMinor,
      });
    }
  }

  const byMaterial: MaterialCostGroup[] = [...groupAcc.entries()].map(([key, g]) => {
    const ng = nesting.groups.find((x) => x.key === key);
    return {
      materialId: g.materialId,
      materialName: g.materialName,
      family: g.family,
      familyLabel: FURNITURE_FAMILY_LABELS[g.family],
      thicknessMm: g.thicknessMm,
      panelCount: g.panelCount,
      netAreaM2: round2(g.netAreaM2),
      grossAreaM2: ng ? ng.totalSheetAreaM2 : round2(g.netAreaM2 * 1.15),
      sheetsNeeded: ng ? ng.sheets.length : 1,
      utilizationPct: ng ? ng.utilizationPct : 85,
      unitPriceM2Minor: g.unitPriceM2Minor,
      costMinor: g.costMinor,
    };
  });

  const hardware = [...hwMap.values()];
  const hardwareMinor = hardware.reduce((s, h) => s + h.totalMinor, 0);
  const edgeBand04Ml = round2(edgeBand04Mm / 1000);
  const edgeBand2Ml = round2(edgeBand2Mm / 1000);
  const edgeBandMl = round2((edgeBand04Mm + edgeBand2Mm) / 1000);

  return {
    cabinets,
    panels,
    hardware,
    byMaterial,
    nesting,
    boardAreaNetM2: round2(boardAreaNetM2),
    boardAreaGrossM2: round2(nesting.totalSheetAreaM2),
    backAreaM2: round2(backAreaM2),
    glassAreaM2: round2(glassAreaM2),
    sheetsNeeded,
    individualSheetsTotal,
    sheetsSaved,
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
      totalMinor:
        boardsMinor + backMinor + glassMinor + edgeBandMinor + hardwareMinor + cuttingMinor,
    },
  };
}

const csvSafe = (val: string | number): string => {
  const s = String(val);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Export CSV pentru lista agregată de debitare pe întreg proiectul (Multi-Corp). */
export function projectCutListToCsv(
  projectName: string,
  summary: ProjectCutListSummary,
  currency = 'RON',
): string {
  const lines: string[] = [
    `Fișă debitare MULTI-CORP;${csvSafe(projectName)}`,
    `Corpuri incluse;${summary.cabinets.length};Coli optimizate;${summary.sheetsNeeded};Coli economisite;${summary.sheetsSaved}`,
    `Utilizare medie (%);${summary.nesting.overallUtilizationPct};Cant total (ml);${summary.edgeBandMl};Total estimat (${currency});${(summary.cost.totalMinor / 100).toFixed(2)}`,
    '',
    'Cod;Corp;Piesă;Material;Grosime (mm);Lungime (mm);Lățime (mm);Buc;Fibră;Canturi;Arie (m²)',
  ];
  for (const p of summary.panels) {
    lines.push(
      [
        p.labelCode,
        p.cabinetName,
        p.part,
        p.material,
        p.thicknessMm,
        p.lengthMm,
        p.widthMm,
        p.qty,
        p.grain,
        p.edgeSummary,
        p.areaM2.toFixed(2),
      ]
        .map(csvSafe)
        .join(';'),
    );
  }
  lines.push('', `Feronerie cumulată;Cantitate;UM;Preț (${currency});Total (${currency})`);
  for (const h of summary.hardware) {
    lines.push(
      [
        h.name,
        h.qty,
        h.unit,
        (h.unitPriceMinor / 100).toFixed(2),
        (h.totalMinor / 100).toFixed(2),
      ]
        .map(csvSafe)
        .join(';'),
    );
  }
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

/** Construiește foile pure XLSX pentru debitarea multi-corp a întregului proiect. */
export function projectCutListToXlsxSheets(
  projectName: string,
  summary: ProjectCutListSummary,
  currency = 'RON',
): XlsxSheet[] {
  const overview: XlsxSheet = {
    sheet: 'Sumar Atelier',
    columns: [{ width: 36 }, { width: 16 }, { width: 18 }, { width: 18 }],
    data: [
      [xHead(`Atelier Debitare Proiect — ${projectName}`)],
      [xText('Corpuri incluse'), xNum(summary.cabinets.length, '#,##0')],
      [xText('Coli necesare (optimizat comun)'), xNum(summary.sheetsNeeded, '#,##0')],
      [xText('Coli dacă se debitează separat'), xNum(summary.individualSheetsTotal, '#,##0')],
      [xText('Coli economisite'), xNum(summary.sheetsSaved, '#,##0')],
      [xText('Utilizare medie coli (%)'), xNum(summary.nesting.overallUtilizationPct, '0.0')],
      [xText('Cant ABS 0.4 mm (ml)'), xNum(summary.edgeBand04Ml)],
      [xText('Cant ABS 2 mm (ml)'), xNum(summary.edgeBand2Ml)],
      [xHead(`TOTAL ESTIMAT (${currency})`), xMoney(summary.cost.totalMinor, true)],
      [],
      [xHead('Cod'), xHead('Corp'), xHead('Piese'), xHead(`Cost (${currency})`)],
      ...summary.cabinets.map((c) => [
        xText(c.code),
        xText(c.name),
        xNum(c.panelCount, '#,##0'),
        xMoney(c.costMinor),
      ]),
    ],
  };

  const panelsSheet: XlsxSheet = {
    sheet: 'Toate Panourile',
    columns: [
      { width: 10 },
      { width: 24 },
      { width: 24 },
      { width: 26 },
      { width: 10 },
      { width: 10 },
      { width: 8 },
      { width: 8 },
      { width: 20 },
      { width: 12 },
    ],
    data: [
      [
        xHead('Cod'),
        xHead('Corp'),
        xHead('Piesă'),
        xHead('Material'),
        xHead('L (mm)'),
        xHead('l (mm)'),
        xHead('g (mm)'),
        xHead('Buc'),
        xHead('Canturi'),
        xHead('Arie (m²)'),
      ],
      ...summary.panels.map((p) => [
        xText(p.labelCode),
        xText(p.cabinetName),
        xText(p.part),
        xText(p.material),
        xNum(p.lengthMm, '#,##0'),
        xNum(p.widthMm, '#,##0'),
        xNum(p.thicknessMm, '#,##0'),
        xNum(p.qty, '#,##0'),
        xText(p.edgeSummary),
        xNum(p.areaM2),
      ]),
    ],
  };

  const hardwareSheet: XlsxSheet = {
    sheet: 'Feronerie & Coli',
    columns: [{ width: 38 }, { width: 14 }, { width: 12 }, { width: 16 }, { width: 16 }],
    data: [
      [
        xHead('Feronerie cumulată'),
        xHead('Cantitate'),
        xHead('UM'),
        xHead(`Preț (${currency})`),
        xHead(`Total (${currency})`),
      ],
      ...summary.hardware.map((h) => [
        xText(h.name),
        xNum(h.qty, '#,##0'),
        xText(h.unit),
        xMoney(h.unitPriceMinor),
        xMoney(h.totalMinor),
      ]),
      [],
      [
        xHead('Material coală'),
        xHead('Grosime (mm)'),
        xHead('Coală (mm)'),
        xHead('Coli necesare'),
        xHead('Utilizare (%)'),
      ],
      ...summary.nesting.groups.map((g) => [
        xText(g.materialName),
        xNum(g.thicknessMm, '#,##0'),
        xText(`${g.sheetWidthMm}×${g.sheetHeightMm}`),
        xNum(g.sheets.length, '#,##0'),
        xNum(g.utilizationPct, '0.0'),
      ]),
    ],
  };

  return [overview, panelsSheet, hardwareSheet];
}
