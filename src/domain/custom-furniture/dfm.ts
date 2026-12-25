// Motor pur de verificări inginerești de atelier (DFM — Design for Manufacturing):
// - Sagulator (săgeată / încovoiere polițe din PAL / MDF / Lemn / Placaj)
// - Coliziuni la deschidere (balama 110° vs sertare interioare, uși prea late)
// - Greutate reală uși & sertare (recomandare balamale / clasă glisiere 30/40/70 kg)
// - Verificare transport casă scării / lift
// - Calculator iluminare LED integrată (ml bandă, profil aluminiu, sursă W cu rezervă 20%)
// - Calculator Releveu / Măsurătoare pe șantier în 3 puncte (cota minimă utilă & blinde compensare)
// 100% pur: fără React, Three, DOM sau Node.
import type { CustomAssembly, SiteMeasurement } from '../schema';
import { partBounds, resolvePartMaterialId } from './assembly';
import { getFurnitureMaterialSpec, type FurnitureMaterialFamily } from './materials';

export type DfmSeverity = 'error' | 'warning' | 'info';

export type DfmCategory =
  | 'shelf_sag'
  | 'hinge_drawer_clearance'
  | 'door_weight'
  | 'door_width'
  | 'transport'
  | 'ventilation';

export interface DfmFinding {
  id: string;
  severity: DfmSeverity;
  category: DfmCategory;
  partId?: string;
  partName?: string;
  title: string;
  detail: string;
  recommendation: string;
}

export interface ShelfSagResult {
  partId: string;
  partName: string;
  spanMm: number;
  depthMm: number;
  thicknessMm: number;
  family: FurnitureMaterialFamily;
  sagMm: number;
  limitMm: number;
  status: 'ok' | 'warning' | 'critical';
}

export interface DoorWeightResult {
  partId: string;
  partName: string;
  weightKg: number;
  recommendedHinges: number;
}

export interface LedCalculation {
  channelCount: number;
  totalStripMl: number;
  wattsPerM: number;
  rawWatts: number;
  recommendedPsuWatts: number;
  profileMl: number;
  doorSensors: number;
}

export interface SiteMeasurementSummary {
  minWidthMm: number;
  maxWidthMm: number;
  widthDeviationMm: number;
  minHeightMm: number;
  maxHeightMm: number;
  heightDeviationMm: number;
  minDepthMm: number;
  recommendedLeftFillerMm: number;
  recommendedRightFillerMm: number;
  recommendedTopFillerMm: number;
  recommendedCabinetWidthMm: number;
  recommendedCabinetHeightMm: number;
  needsPlinthNotch: boolean;
  plinthNotchHeightMm: number;
  plinthNotchDepthMm: number;
  isOutOfSquare: boolean;
}

export interface WorkshopDfmReport {
  findings: DfmFinding[];
  shelfSags: ShelfSagResult[];
  doorWeights: DoorWeightResult[];
  totalWeightKg: number;
  led: LedCalculation;
  site: SiteMeasurementSummary | null;
  errorCount: number;
  warningCount: number;
}

/** Modul de elasticitate (MPa = N/mm²) per familie de material. */
const ELASTIC_MODULUS_MPA: Readonly<Record<FurnitureMaterialFamily, number>> = {
  pal: 2400,
  mdf: 3200,
  solid_wood: 10000,
  plywood: 7000,
  hdf: 2800,
  worktop: 4500,
  glass: 70000,
  metal: 200000,
};

/** Densitate reală (kg/m³) per familie de material. */
const DENSITY_KG_M3: Readonly<Record<FurnitureMaterialFamily, number>> = {
  pal: 680,
  mdf: 750,
  solid_wood: 700,
  plywood: 650,
  hdf: 850,
  worktop: 720,
  glass: 2500,
  metal: 7800,
};

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * Calculează săgeata (încovoierea în mm) a unei polițe simplu rezemate sub o sarcină distribuită standard
 * (implicit 25 kg/m — echivalent cărți / veselă / haine dense).
 */
export function computeShelfSagMm(
  spanMm: number,
  depthMm: number,
  thicknessMm: number,
  family: FurnitureMaterialFamily,
  loadKgPerM = 25,
): number {
  const L = Math.max(100, spanMm);
  const b = Math.max(100, depthMm);
  const h = Math.max(6, thicknessMm);
  const E = ELASTIC_MODULUS_MPA[family] ?? 2400;
  // Moment de inerție I = b * h^3 / 12 (mm^4)
  const I = (b * h * h * h) / 12;
  // Sarcină distribuită w (N/mm) = (loadKgPerM * 9.81) / 1000
  const w = (loadKgPerM * 9.81) / 1000;
  const sag = (5 * w * Math.pow(L, 4)) / (384 * E * I);
  return round2(sag);
}

/** Calculează greutatea reală (kg) a unei plăci din volum × densitatea familiei de material. */
export function computePanelWeightKg(
  lengthMm: number,
  widthMm: number,
  thicknessMm: number,
  family: FurnitureMaterialFamily,
): number {
  const volumeM3 = (lengthMm * widthMm * thicknessMm) / 1_000_000_000;
  const density = DENSITY_KG_M3[family] ?? 680;
  return round2(volumeM3 * density);
}

/** Calculează cotele utile și blindele recomandate dintr-un releveu în 3 puncte. */
export function computeSiteMeasurement(m: SiteMeasurement): SiteMeasurementSummary {
  const minWidthMm = Math.min(m.widthTopMm, m.widthMidMm, m.widthBotMm);
  const maxWidthMm = Math.max(m.widthTopMm, m.widthMidMm, m.widthBotMm);
  const widthDeviationMm = maxWidthMm - minWidthMm;

  const minHeightMm = Math.min(m.heightLeftMm, m.heightMidMm, m.heightRightMm);
  const maxHeightMm = Math.max(m.heightLeftMm, m.heightMidMm, m.heightRightMm);
  const heightDeviationMm = maxHeightMm - minHeightMm;

  const minDepthMm = Math.min(m.depthLeftMm, m.depthRightMm);

  // Blindă laterală minim 30 mm (sau mai mare dacă peretele e strâmb)
  const baseFiller = Math.max(30, Math.ceil((widthDeviationMm + 15) / 5) * 5);
  const recommendedLeftFillerMm = baseFiller;
  const recommendedRightFillerMm = baseFiller;
  const recommendedTopFillerMm = Math.max(20, Math.ceil((heightDeviationMm + 10) / 5) * 5);

  const recommendedCabinetWidthMm = Math.max(
    200,
    minWidthMm - recommendedLeftFillerMm - recommendedRightFillerMm,
  );
  const recommendedCabinetHeightMm = Math.max(200, minHeightMm - recommendedTopFillerMm);

  const plinthH = m.plinthHeightMm ?? 0;
  const plinthD = m.plinthDepthMm ?? 0;
  const needsPlinthNotch = plinthH > 0 && plinthD > 0;
  const isOutOfSquare =
    widthDeviationMm > 10 ||
    heightDeviationMm > 10 ||
    (m.cornerAngleDeg !== undefined && Math.abs(m.cornerAngleDeg - 90) > 1.5);

  return {
    minWidthMm,
    maxWidthMm,
    widthDeviationMm,
    minHeightMm,
    maxHeightMm,
    heightDeviationMm,
    minDepthMm,
    recommendedLeftFillerMm,
    recommendedRightFillerMm,
    recommendedTopFillerMm,
    recommendedCabinetWidthMm,
    recommendedCabinetHeightMm,
    needsPlinthNotch,
    plinthNotchHeightMm: plinthH > 0 ? plinthH + 5 : 0,
    plinthNotchDepthMm: plinthD > 0 ? plinthD + 5 : 0,
    isOutOfSquare,
  };
}

/** Rulează toate verificările inginerești DFM (Paznicul de greșeli) pe un ansamblu. */
export function analyzeWorkshopDfm(assembly: CustomAssembly): WorkshopDfmReport {
  const findings: DfmFinding[] = [];
  const shelfSags: ShelfSagResult[] = [];
  const doorWeights: DoorWeightResult[] = [];
  let totalWeightKg = 0;

  const verticals = assembly.parts.filter((p) => p.kind === 'vertical');
  const drawers = assembly.parts.filter((p) => p.kind === 'drawer');
  const hingedDoors = assembly.parts.filter(
    (p) =>
      p.kind === 'door_left' ||
      p.kind === 'door_right' ||
      p.kind === 'door_double' ||
      p.kind === 'door_glass',
  );

  // 1) Greutate totală + Sagulator pe polițe orizontale
  for (const p of assembly.parts) {
    const matId = resolvePartMaterialId(assembly, p);
    const spec = getFurnitureMaterialSpec(matId);
    const effW = p.rotationDeg === 90 ? p.depthMm : p.widthMm;
    const effD = p.rotationDeg === 90 ? p.widthMm : p.depthMm;

    if (
      p.kind === 'horizontal' ||
      p.kind === 'vertical' ||
      p.kind === 'back' ||
      p.kind === 'filler'
    ) {
      const lenA = p.kind === 'vertical' ? p.heightMm : effW;
      const lenB = p.kind === 'back' || p.kind === 'filler' ? p.heightMm : effD;
      totalWeightKg += computePanelWeightKg(lenA, lenB, p.thicknessMm, spec.family);
    }

    // Sagulator doar pentru polițe interioare (nu soclu, nu fund pe picioare/podea)
    if (p.kind === 'horizontal' && p.y > 120 && effW >= 400) {
      const pb = partBounds(p);
      // Găsește montanți verticali intermediari sub poliță care îi reduc deschiderea liberă
      const supportXs = [pb.minX, pb.maxX];
      for (const v of verticals) {
        const vb = partBounds(v);
        if (vb.minX > pb.minX + 30 && vb.maxX < pb.maxX - 30) {
          if (vb.maxY >= pb.minY - 5 && vb.minY <= pb.maxY + 5) {
            supportXs.push((vb.minX + vb.maxX) / 2);
          }
        }
      }
      supportXs.sort((a, b) => a - b);
      let maxSpan = 0;
      for (let i = 1; i < supportXs.length; i++) {
        maxSpan = Math.max(maxSpan, supportXs[i]! - supportXs[i - 1]!);
      }

      const sagMm = computeShelfSagMm(maxSpan, effD, p.thicknessMm, spec.family, 25);
      const limitMm = round2(Math.min(2.5, maxSpan / 300));
      const status: ShelfSagResult['status'] =
        sagMm > 4.0 ? 'critical' : sagMm > limitMm ? 'warning' : 'ok';

      shelfSags.push({
        partId: p.id,
        partName: p.name,
        spanMm: Math.round(maxSpan),
        depthMm: effD,
        thicknessMm: p.thicknessMm,
        family: spec.family,
        sagMm,
        limitMm,
        status,
      });

      if (status !== 'ok') {
        findings.push({
          id: `sag-${p.id}`,
          severity: status === 'critical' ? 'error' : 'warning',
          category: 'shelf_sag',
          partId: p.id,
          partName: p.name,
          title: `Polița „${p.name}” (${Math.round(maxSpan)} mm) se poate încovoia (${sagMm} mm)`,
          detail: `La deschiderea de ${Math.round(maxSpan)} mm din ${spec.name} (${p.thicknessMm} mm), săgeata estimată sub sarcină (25 kg/m) depășește limita de ${limitMm} mm.`,
          recommendation:
            p.thicknessMm < 25
              ? 'Adaugă un despărțitor vertical intermediar, treci la grosime 25 mm sau adaugă șipcă de rigidizare sub poliță.'
              : 'Adaugă un despărțitor vertical intermediar pentru a reduce deschiderea sub 850 mm.',
        });
      }
    }
  }

  // 2) Greutate uși + lățime uși + conflict balama 110° vs sertare interioare
  for (const d of hingedDoors) {
    const matId = resolvePartMaterialId(assembly, d);
    const spec = getFurnitureMaterialSpec(matId);
    const effW = d.rotationDeg === 90 ? d.depthMm : d.widthMm;
    const leafCount = d.kind === 'door_double' ? 2 : 1;
    const leafW = Math.round(effW / leafCount);
    const leafWeight = computePanelWeightKg(d.heightMm, leafW, d.thicknessMm, spec.family);
    totalWeightKg += leafWeight * leafCount;

    const hingesByH = d.heightMm > 2000 ? 5 : d.heightMm > 1500 ? 4 : d.heightMm > 900 ? 3 : 2;
    const hingesByWeight = leafWeight > 18 ? 5 : leafWeight > 13 ? 4 : leafWeight > 8 ? 3 : 2;
    const recommendedHinges = Math.max(hingesByH, hingesByWeight);

    doorWeights.push({
      partId: d.id,
      partName: d.name,
      weightKg: leafWeight,
      recommendedHinges,
    });

    if (leafW > 600) {
      findings.push({
        id: `door-wide-${d.id}`,
        severity: 'warning',
        category: 'door_width',
        partId: d.id,
        partName: d.name,
        title: `Ușa „${d.name}” are foaia lată (${leafW} mm)`,
        detail: `Ușile batante peste 600 mm lățime solicită excesiv balamalele și ocupă mult spațiu la deschidere.`,
        recommendation:
          'Împarte în 2 foi (Ușă dublă) sau folosește balamale heavy-duty + minim 4 puncte de prindere.',
      });
    }

    if (leafWeight > 14) {
      findings.push({
        id: `door-heavy-${d.id}`,
        severity: 'warning',
        category: 'door_weight',
        partId: d.id,
        partName: d.name,
        title: `Ușa „${d.name}” este grea (${leafWeight} kg / foaie)`,
        detail: `Greutatea foii necesită minim ${recommendedHinges} balamale cu amortizare pe foaie pentru a evita lăsarea ușii.`,
        recommendation: `Montează cel puțin ${recommendedHinges} balamale și verifică șuruburile Euro Ø6.3 mm pe lateral.`,
      });
    }

    // Verifică dacă există sertare interioare în spatele acestei uși și balamaua e de 110°
    const angle = d.hingeAngleDeg ?? 110;
    if (angle <= 110 && drawers.length > 0) {
      const db = partBounds(d);
      const collidingDrawer = drawers.find((dr) => {
        const rb = partBounds(dr);
        const overlapX = Math.min(db.maxX, rb.maxX) - Math.max(db.minX, rb.minX);
        const overlapY = Math.min(db.maxY, rb.maxY) - Math.max(db.minY, rb.minY);
        return overlapX > 20 && overlapY > 20 && rb.maxZ <= db.minZ + 15;
      });
      if (collidingDrawer) {
        findings.push({
          id: `hinge-drawer-${d.id}`,
          severity: 'error',
          category: 'hinge_drawer_clearance',
          partId: d.id,
          partName: d.name,
          title: `Conflict deschidere: balama ${angle}° pe „${d.name}” lovește sertarul interior`,
          detail: `Sertarul „${collidingDrawer.name}” este în spatele ușii „${d.name}”. Cu balamale de 110°, ușa intră în gabaritul sertarului și îl blochează.`,
          recommendation:
            'Schimbă balamaua la 155° / 165° (cu profil zero-protrusion) sau adaugă distanțier de 25–30 mm pe lateralul glisierei.',
        });
      }
    }
  }

  // Greutate sertare + recomandare glisiere
  for (const dr of drawers) {
    const matId = resolvePartMaterialId(assembly, dr);
    const spec = getFurnitureMaterialSpec(matId);
    const effW = dr.rotationDeg === 90 ? dr.depthMm : dr.widthMm;
    const frontW = computePanelWeightKg(effW, dr.heightMm, dr.thicknessMm, spec.family);
    totalWeightKg += frontW + 2.2; // cutie + glisiere
    if (effW >= 900) {
      findings.push({
        id: `drawer-wide-${dr.id}`,
        severity: 'info',
        category: 'door_weight',
        partId: dr.id,
        partName: dr.name,
        title: `Sertar lat „${dr.name}” (${effW} mm)`,
        detail: `Sertarele peste 900 mm lățime necesită glisiere de minim 40–70 kg și bară de sincronizare laterală.`,
        recommendation:
          'Folosește glisiere Tandem / Legrabox clasa 40–70 kg și fund gros de 16 mm (sistem Metalbox).',
      });
    }
  }

  // 3) Verificare transport (Casă scării / Lift)
  const maxLen = assembly.workshop?.stairMaxLengthMm;
  const maxWid = assembly.workshop?.stairMaxWidthMm;
  if (maxLen || maxWid) {
    const limL = maxLen ?? 2400;
    const limW = maxWid ?? 900;
    for (const p of assembly.parts) {
      if (p.kind === 'handle' || p.kind === 'rod' || p.kind === 'leg') continue;
      const dims = [p.widthMm, p.heightMm, p.depthMm].sort((a, b) => b - a);
      const longest = dims[0]!;
      const second = dims[1]!;
      if (longest > limL || second > limW) {
        findings.push({
          id: `transport-${p.id}`,
          severity: 'warning',
          category: 'transport',
          partId: p.id,
          partName: p.name,
          title: `Transport: „${p.name}” (${longest}×${second} mm) depășește limita accesului`,
          detail: `Limita setată pentru lift/casa scării este ${limL}×${limW} mm.`,
          recommendation:
            'Împarte corpul în 2 module (corp inferior + suprapozabil) sau verifică traseul pe scări înainte de debitare.',
        });
      }
    }
  }

  // 4) Ventilație coloană electrocasnice
  if (assembly.templateId === 'custom-appliance-tower') {
    const hasBackGap = assembly.parts.every(
      (p) => p.kind !== 'back' || p.heightMm < assembly.size.heightMm - 100,
    );
    if (!hasBackGap) {
      findings.push({
        id: 'appliance-vent',
        severity: 'warning',
        category: 'ventilation',
        title: 'Coloană electrocasnice: verifică canalul de ventilație spate',
        detail:
          'Cuptoarele și frigiderele încorporabile necesită minim 200 cm² secțiune de aerisire în soclu și spate liber de 50 mm.',
        recommendation:
          'Lasă spatele liber în zona cuptorului/frigiderului și prevede grilă de ventilație în soclu.',
      });
    }
  }

  // 5) Calculator iluminare LED integrată din decupajele `led_channel`
  let channelCount = 0;
  let totalLedMm = 0;
  for (const p of assembly.parts) {
    for (const c of p.cutouts ?? []) {
      if (c.kind === 'led_channel') {
        channelCount++;
        totalLedMm += Math.max(c.widthMm, c.heightMm);
      }
    }
  }
  const totalStripMl = round2(totalLedMm / 1000);
  const wattsPerM = assembly.workshop?.ledWattsPerM ?? 12;
  const rawWatts = round1(totalStripMl * wattsPerM);
  const recommendedPsuWatts = rawWatts > 0 ? Math.ceil((rawWatts * 1.2) / 10) * 10 : 0;
  const led: LedCalculation = {
    channelCount,
    totalStripMl,
    wattsPerM,
    rawWatts,
    recommendedPsuWatts,
    profileMl: totalStripMl,
    doorSensors: channelCount > 0 ? Math.max(1, hingedDoors.length) : 0,
  };

  // 6) Releveu pe șantier
  const site = assembly.siteMeasure ? computeSiteMeasurement(assembly.siteMeasure) : null;

  return {
    findings,
    shelfSags,
    doorWeights,
    totalWeightKg: round1(totalWeightKg),
    led,
    site,
    errorCount: findings.filter((f) => f.severity === 'error').length,
    warningCount: findings.filter((f) => f.severity === 'warning').length,
  };
}
