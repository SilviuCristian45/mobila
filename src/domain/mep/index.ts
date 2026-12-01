// Analiză și rutare automată a instalațiilor (MEP): clasificare straturi, trasee ortogonale 2D,
// estimări lungimi (ml) pentru buget, verificări de siguranță (zone umede IP baie) și necesar termic/electric.
// 100% pur în `domain/` (fără React/DOM/Three).
import { cloneDocument } from '../factory';
import { analyzeGeometry, pointInPolygon, type GeometryModel, type Pt } from '../geometry';
import type { CatalogItem, PlacedObject, ProjectDocument } from '../schema';

export type ObjectLayer =
  | 'architecture'
  | 'furniture'
  | 'electrical'
  | 'thermal'
  | 'hvac'
  | 'plumbing';

export type MepNetworkKind = 'electrical' | 'thermal' | 'hvac' | 'plumbing';

export interface MepRoute {
  id: string;
  kind: MepNetworkKind;
  levelId: string;
  fromId: string;
  toId: string;
  points: Pt[];
  /** Lungime totală estimată (plan + coborâri/urcări verticale), în mm. */
  lengthMm: number;
}

export interface MepDiagnostic {
  severity: 'warning' | 'info';
  code: 'ip-wet-zone' | 'thermal-undersized' | 'missing-panel' | 'high-elec-load';
  message: string;
  objectId?: string;
  roomId?: string;
}

export interface MepAnalysis {
  routes: MepRoute[];
  totalsM: Record<MepNetworkKind, number>;
  estimatedElectricalKw: number;
  estimatedThermalDemandW: number;
  installedThermalW: number;
  diagnostics: MepDiagnostic[];
}

export const LAYER_LABELS: Record<ObjectLayer, string> = {
  architecture: 'Arhitectură',
  furniture: 'Mobilier',
  electrical: 'Electric',
  thermal: 'Termic',
  hvac: 'HVAC',
  plumbing: 'Sanitar',
};

/** Clasifică un item din catalog pe stratul său funcțional (Arhitectură / Mobilier / Electric / Termic / HVAC / Sanitar). */
export function classifyObjectLayer(item: CatalogItem | undefined): ObjectLayer {
  if (!item) return 'furniture';
  if (
    item.category === 'instalatii-electrice' ||
    item.id === 'extmep.solar-panel' ||
    item.id === 'extmep.ev-charger' ||
    item.id === 'extmep.meter-box'
  ) {
    return 'electrical';
  }
  if (item.category === 'instalatii-termice' || item.id === 'extmep.heat-pump') {
    return 'thermal';
  }
  if (item.category === 'instalatii-climatizare' || item.id === 'extmep.ac-outdoor') {
    return 'hvac';
  }
  if (item.category === 'instalatii-sanitare' || item.kind === 'sanitary') {
    return 'plumbing';
  }
  if (item.category.startsWith('exterior')) {
    return 'architecture';
  }
  return 'furniture';
}

function orthogonalPath(a: Pt, b: Pt): { points: Pt[]; horizMm: number } {
  if (a.x === b.x || a.y === b.y) {
    return { points: [a, b], horizMm: Math.abs(b.x - a.x) + Math.abs(b.y - a.y) };
  }
  const elbow: Pt = { x: b.x, y: a.y };
  return {
    points: [a, elbow, b],
    horizMm: Math.abs(b.x - a.x) + Math.abs(b.y - a.y),
  };
}

function edgeDistanceMm(a: PlacedObject, b: PlacedObject): number {
  const dx = Math.max(0, Math.abs(a.position.x - b.position.x) - (a.size.widthMm + b.size.widthMm) / 2);
  const dy = Math.max(0, Math.abs(a.position.y - b.position.y) - (a.size.depthMm + b.size.depthMm) / 2);
  return Math.hypot(dx, dy);
}

/** Calculează traseele automate de instalații, lungimile în metri și verificările de proiectare. */
export function analyzeMepNetworks(
  doc: ProjectDocument,
  geometry: GeometryModel = analyzeGeometry(doc),
): MepAnalysis {
  const objs = Object.values(doc.objects);
  const routes: MepRoute[] = [];
  const diagnostics: MepDiagnostic[] = [];
  const totalsMm: Record<MepNetworkKind, number> = {
    electrical: 0,
    thermal: 0,
    hvac: 0,
    plumbing: 0,
  };

  const byLevel = new Map<string, PlacedObject[]>();
  for (const o of objs) {
    const arr = byLevel.get(o.levelId) ?? [];
    arr.push(o);
    byLevel.set(o.levelId, arr);
  }

  let rIdx = 0;
  const connect = (
    kind: MepNetworkKind,
    levelId: string,
    src: PlacedObject,
    dst: PlacedObject,
  ) => {
    const { points, horizMm } = orthogonalPath(src.position, dst.position);
    const vertMm = Math.abs(src.elevationMm - dst.elevationMm) + 600;
    const lengthMm = Math.round(horizMm + vertMm);
    routes.push({
      id: `mep-${kind}-${++rIdx}`,
      kind,
      levelId,
      fromId: src.id,
      toId: dst.id,
      points,
      lengthMm,
    });
    totalsMm[kind] += lengthMm;
  };

  const nearest = (srcList: PlacedObject[], dst: PlacedObject): PlacedObject | null => {
    let best: { o: PlacedObject; d: number } | null = null;
    for (const s of srcList) {
      if (s.id === dst.id) continue;
      const d = Math.hypot(s.position.x - dst.position.x, s.position.y - dst.position.y);
      if (!best || d < best.d) best = { o: s, d };
    }
    return best?.o ?? null;
  };

  for (const [levelId, list] of byLevel) {
    // 1) Electric: tablou electric → prize, întrerupătoare, spoturi, aplice, senzori, EV
    const panels = list.filter(
      (o) => o.catalogItemId === 'elec.panel' || o.catalogItemId === 'extmep.meter-box',
    );
    const elecLoads = list.filter((o) =>
      [
        'elec.outlet',
        'elec.switch',
        'elec.ceiling-spot',
        'elec.wall-sconce',
        'elec.smoke-detector',
        'extmep.ev-charger',
        'extmep.solar-panel',
      ].includes(o.catalogItemId),
    );
    if (panels.length > 0) {
      for (const load of elecLoads) {
        const src = nearest(panels, load);
        if (src) connect('electrical', levelId, src, load);
      }
    } else if (elecLoads.length >= 2) {
      diagnostics.push({
        severity: 'info',
        code: 'missing-panel',
        message: `Pe nivelul „${doc.levels[levelId]?.name ?? levelId}” există ${elecLoads.length} puncte electrice fără tablou electric (elec.panel).`,
      });
    }

    // 2) Termic: centrală/pompă → distribuitor → calorifere / încălzire pardoseală / termostat
    const heatSources = list.filter(
      (o) => o.catalogItemId === 'heat.boiler' || o.catalogItemId === 'extmep.heat-pump',
    );
    const manifolds = list.filter((o) => o.catalogItemId === 'heat.manifold');
    const emitters = list.filter((o) =>
      ['heat.radiator', 'heat.towel-warmer', 'heat.underfloor', 'heat.thermostat'].includes(
        o.catalogItemId,
      ),
    );
    for (const mf of manifolds) {
      const src = nearest(heatSources, mf);
      if (src) connect('thermal', levelId, src, mf);
    }
    const thermalHubs = manifolds.length > 0 ? manifolds : heatSources;
    for (const em of emitters) {
      const src = nearest(thermalHubs, em);
      if (src) connect('thermal', levelId, src, em);
    }

    // 3) HVAC: HRV → anemostate/grile; unitate internă AC ↔ unitate externă AC
    const hrvs = list.filter((o) => o.catalogItemId === 'hvac.hrv');
    const diffusers = list.filter((o) => o.catalogItemId === 'hvac.diffuser');
    for (const diff of diffusers) {
      const src = nearest(hrvs, diff);
      if (src) connect('hvac', levelId, src, diff);
    }
    const acOut = list.filter((o) => o.catalogItemId === 'extmep.ac-outdoor');
    const acIn = list.filter(
      (o) => o.catalogItemId === 'hvac.ac-indoor' || o.catalogItemId === 'hvac.ac-cassette',
    );
    for (const unit of acIn) {
      const src = nearest(acOut, unit);
      if (src) connect('hvac', levelId, src, unit);
    }

    // 4) Sanitar: boiler / hidrofor / coloană → obiecte sanitare
    const waterHubs = list.filter((o) =>
      ['plumb.boiler-tank', 'plumb.hydrophore', 'plumb.pipe-run'].includes(o.catalogItemId),
    );
    const sanitary = list.filter((o) => {
      const it = doc.catalogSnapshot.items[o.catalogItemId];
      return (
        it?.kind === 'sanitary' &&
        !['plumb.boiler-tank', 'plumb.hydrophore', 'plumb.pipe-run'].includes(o.catalogItemId)
      );
    });
    for (const fix of sanitary) {
      const src = nearest(waterHubs, fix);
      if (src) connect('plumbing', levelId, src, fix);
    }

    // 5) Verificare siguranță electrică: zone umede (IP) < 600 mm față de cadă/duș
    const wetFixtures = list.filter(
      (o) => o.catalogItemId === 'bath.bathtub' || o.catalogItemId === 'bath.shower',
    );
    const sensitiveElec = list.filter((o) =>
      ['elec.outlet', 'elec.switch', 'elec.panel'].includes(o.catalogItemId),
    );
    for (const el of sensitiveElec) {
      for (const wet of wetFixtures) {
        const dist = edgeDistanceMm(el, wet);
        if (dist < 600) {
          const elName =
            el.name ?? doc.catalogSnapshot.items[el.catalogItemId]?.name.ro ?? el.catalogItemId;
          diagnostics.push({
            severity: 'warning',
            code: 'ip-wet-zone',
            objectId: el.id,
            message: `Siguranță IP baie: „${elName}” este la ${Math.round(dist)} mm de cadă/duș (minim recomandat 600 mm).`,
          });
        }
      }
    }
  }

  // 6) Estimare sarcină electrică & necesar termic pe camere
  let elecWatts = 0;
  let installedThermalW = 0;
  for (const o of objs) {
    if (o.catalogItemId === 'elec.outlet') elecWatts += 600 * Number(o.params.gangs ?? 2);
    else if (o.catalogItemId === 'elec.ceiling-spot' || o.catalogItemId === 'elec.wall-sconce')
      elecWatts += 24;
    else if (o.catalogItemId === 'extmep.ev-charger') elecWatts += 7400;
    else if (o.catalogItemId === 'hvac.ac-indoor' || o.catalogItemId === 'hvac.ac-cassette')
      elecWatts += 1200;
    else if (o.catalogItemId === 'extmep.heat-pump') elecWatts += 3500;

    if (o.catalogItemId === 'heat.radiator')
      installedThermalW += Math.round((o.size.widthMm / 1000) * 1400);
    else if (o.catalogItemId === 'heat.towel-warmer') installedThermalW += 600;
    else if (o.catalogItemId === 'heat.underfloor')
      installedThermalW += Math.round(((o.size.widthMm * o.size.depthMm) / 1e6) * 100);
  }

  const estimatedElectricalKw = Math.round((elecWatts / 1000) * 10) / 10;
  if (estimatedElectricalKw > 11) {
    diagnostics.push({
      severity: 'info',
      code: 'high-elec-load',
      message: `Putere electrică instalată estimată ~${estimatedElectricalKw} kW — recomandat branșament trifazic (380V).`,
    });
  }

  let estimatedThermalDemandW = 0;
  for (const r of geometry.rooms.values()) {
    const room = doc.rooms[r.roomId];
    if (!room) continue;
    const hM =
      (room.ceilingHeightMm ??
        doc.levels[room.levelId]?.ceilingHeightMm ??
        doc.settings.defaultWallHeightMm) / 1000;
    const areaM2 = r.areaMm2 / 1e6;
    const demandW = Math.round(areaM2 * hM * 45);
    estimatedThermalDemandW += demandW;

    const roomHeaters = objs.filter(
      (o) =>
        o.levelId === room.levelId &&
        ['heat.radiator', 'heat.towel-warmer', 'heat.underfloor'].includes(o.catalogItemId) &&
        pointInPolygon(o.position, r.polygon),
    );
    if (roomHeaters.length > 0) {
      const roomCapW = roomHeaters.reduce((sum, o) => {
        if (o.catalogItemId === 'heat.radiator') return sum + (o.size.widthMm / 1000) * 1400;
        if (o.catalogItemId === 'heat.towel-warmer') return sum + 600;
        return sum + ((o.size.widthMm * o.size.depthMm) / 1e6) * 100;
      }, 0);
      if (roomCapW < demandW * 0.75) {
        diagnostics.push({
          severity: 'warning',
          code: 'thermal-undersized',
          roomId: room.id,
          message: `Necesar termic „${room.name}”: ~${demandW} W, dar încălzirea instalată acoperă ~${Math.round(roomCapW)} W.`,
        });
      }
    }
  }

  const round1 = (mm: number) => Math.round((mm / 1000) * 10) / 10;
  return {
    routes,
    totalsM: {
      electrical: round1(totalsMm.electrical),
      thermal: round1(totalsMm.thermal),
      hvac: round1(totalsMm.hvac),
      plumbing: round1(totalsMm.plumbing),
    },
    estimatedElectricalKw,
    estimatedThermalDemandW,
    installedThermalW,
    diagnostics,
  };
}

const ROUTE_BUDGET_META: Record<
  MepNetworkKind,
  { id: string; description: string; unitPriceMinor: number }
> = {
  electrical: {
    id: 'mep-route-elec',
    description: 'Traseu cablu electric + tub copex (estimare automată)',
    unitPriceMinor: 1800, // 18 RON / ml
  },
  thermal: {
    id: 'mep-route-therm',
    description: 'Traseu țeavă încălzire PEX / cupru tur-retur (estimare automată)',
    unitPriceMinor: 2600, // 26 RON / ml
  },
  hvac: {
    id: 'mep-route-hvac',
    description: 'Traseu tubulatură ventilație / traseu frigorific AC (estimare automată)',
    unitPriceMinor: 5500, // 55 RON / ml
  },
  plumbing: {
    id: 'mep-route-plumb',
    description: 'Traseu țevi alimentare apă + scurgere PPR (estimare automată)',
    unitPriceMinor: 2400, // 24 RON / ml
  },
};

/** Sincronizează lungimile traseelor MEP (în ml) în `doc.budget.manualLines`, fără a modifica schema. */
export function syncMepRoutesToBudget(
  doc: ProjectDocument,
  geometry: GeometryModel = analyzeGeometry(doc),
): { doc: ProjectDocument; syncedCount: number } {
  const analysis = analyzeMepNetworks(doc, geometry);
  const next = cloneDocument(doc);
  let syncedCount = 0;
  for (const kind of ['electrical', 'thermal', 'hvac', 'plumbing'] as const) {
    const ml = analysis.totalsM[kind];
    const meta = ROUTE_BUDGET_META[kind];
    if (ml > 0) {
      next.budget.manualLines[meta.id] = {
        id: meta.id,
        category: 'other',
        description: meta.description,
        unit: 'ml',
        quantity: ml,
        unitPriceMinor: meta.unitPriceMinor,
        vatBp: next.settings.defaultVatBp,
        note: 'Calculat automat din traseele de instalații ale proiectului',
      };
      syncedCount++;
    } else if (next.budget.manualLines[meta.id]) {
      delete next.budget.manualLines[meta.id];
    }
  }
  return { doc: next, syncedCount };
}
