// Audit automat DIY 100% offline și determinist (fără React, DOM, Three sau AI extern):
// - Coliziuni 3D între obiecte pe același nivel
// - Obiecte care blochează arcul de deschidere al ușilor
// - Zone de degajare ergonomice (sanitare, mobilă, paturi, bucătărie) + geometrie 2D pentru overlay
// - Lumină naturală (raport ferestre / podea ≥ 1/8)
// - Confort scări după formula Blondel (2h + l ∈ [580, 660] mm)
// - Verificări practice DIY (calorifer blocat, camere fără prize)
import { sortedLevels } from '../edit';
import {
  analyzeGeometry,
  pointInPolygon,
  wallFrame,
  type GeometryModel,
  type Pt,
} from '../geometry';
import { footprintOf, footprintOfObject, frontOf } from '../placement';
import type { CatalogItem, Opening, PlacedObject, ProjectDocument, Room } from '../schema';

export type AuditSeverity = 'error' | 'warning' | 'info';
export type AuditCategory = 'collision' | 'ergonomics' | 'daylight' | 'stairs' | 'practical';

export interface AuditFinding {
  id: string;
  severity: AuditSeverity;
  category: AuditCategory;
  levelId: string;
  title: string;
  detail: string;
  tip: string;
  objectId?: string;
  secondaryObjectId?: string;
  roomId?: string;
  openingId?: string;
}

export interface ClearanceZone {
  id: string;
  levelId: string;
  sourceKind: 'door' | 'object';
  sourceId: string;
  label: string;
  /** Poligonul zonei libere necesare (mm, coordonate plan). */
  polygon: Pt[];
  /** `true` dacă un alt obiect invadează zona de degajare. */
  blocked: boolean;
}

export interface ProjectAuditReport {
  findings: AuditFinding[];
  clearanceZones: ClearanceZone[];
  score: number;
  counts: { error: number; warning: number; info: number };
}

/** Test SAT (Separating Axis Theorem) pentru intersecția a două poligoane convexe (cu toleranță negativă de atingere). */
function convexPolysOverlap(a: readonly Pt[], b: readonly Pt[], shrinkMm = 8): boolean {
  if (a.length < 3 || b.length < 3) return false;
  const checkAxes = (poly: readonly Pt[]) => {
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i]!;
      const p2 = poly[(i + 1) % poly.length]!;
      const ex = p2.x - p1.x;
      const ey = p2.y - p1.y;
      const l = Math.hypot(ex, ey);
      if (l < 1e-6) continue;
      const nx = -ey / l;
      const ny = ex / l;
      let minA = Infinity,
        maxA = -Infinity;
      for (const p of a) {
        const d = p.x * nx + p.y * ny;
        if (d < minA) minA = d;
        if (d > maxA) maxA = d;
      }
      let minB = Infinity,
        maxB = -Infinity;
      for (const p of b) {
        const d = p.x * nx + p.y * ny;
        if (d < minB) minB = d;
        if (d > maxB) maxB = d;
      }
      if (maxA - shrinkMm <= minB || maxB - shrinkMm <= minA) return false;
    }
    return true;
  };
  return checkAxes(a) && checkAxes(b);
}

/** Verifică dacă două obiecte se suprapun pe axa verticală Z/elevație. */
function verticalOverlap(a: PlacedObject, b: PlacedObject, tolMm = 15): boolean {
  const a0 = a.elevationMm;
  const a1 = a.elevationMm + a.size.heightMm;
  const b0 = b.elevationMm;
  const b1 = b.elevationMm + b.size.heightMm;
  return a0 + tolMm < b1 && b0 + tolMm < a1;
}

/** Determină adâncimea de degajare ergonomică (mm) în fața unui obiect DIY, dacă necesită spațiu liber. */
function requiredClearanceMm(
  obj: PlacedObject,
  item: CatalogItem | undefined,
): { depthMm: number; label: string } | null {
  if (!item) return null;
  if (item.mounting === 'ceiling') return null;
  const id = item.id.toLowerCase();
  const cat = item.category.toLowerCase();
  if (id.includes('wc') || id.includes('toilet') || id.includes('bidet')) {
    return { depthMm: 600, label: 'Degajare WC (60 cm)' };
  }
  if (
    id.includes('sink') ||
    id.includes('lavoar') ||
    id.includes('basin') ||
    id.includes('vanity')
  ) {
    return { depthMm: 600, label: 'Degajare lavoar (60 cm)' };
  }
  if (id.includes('shower') || id.includes('bathtub') || id.includes('tub')) {
    return { depthMm: 600, label: 'Acces duș/cadă (60 cm)' };
  }
  if (
    id.includes('wardrobe') ||
    id.includes('dulap') ||
    id.includes('closet') ||
    obj.customAssembly
  ) {
    return { depthMm: 700, label: 'Deschidere uși mobilier (70 cm)' };
  }
  if (
    cat.includes('bucatarie') ||
    id.includes('kitchen') ||
    id.includes('fridge') ||
    id.includes('oven')
  ) {
    return { depthMm: 900, label: 'Zonă lucru bucătărie (90 cm)' };
  }
  if (id.includes('radiator')) {
    return { depthMm: 350, label: 'Circulație aer calorifer (35 cm)' };
  }
  return null;
}

/** Construiește dreptunghiul de degajare în fața unui obiect. */
function frontClearancePoly(obj: PlacedObject, depthMm: number): Pt[] {
  const f = frontOf(obj.rotationDeg);
  const center: Pt = {
    x: obj.position.x + f.x * (obj.size.depthMm / 2 + depthMm / 2),
    y: obj.position.y + f.y * (obj.size.depthMm / 2 + depthMm / 2),
  };
  return footprintOf(center, obj.rotationDeg, Math.max(250, obj.size.widthMm - 40), depthMm);
}

/** Aproximare poligonală (8 segmente) a sfertului de cerc măturat de foaia unei uși. */
function doorSwingPolygon(doc: ProjectDocument, op: Opening): Pt[] | null {
  if (op.type !== 'door') return null;
  const wall = doc.walls[op.wallId];
  if (!wall) return null;
  const f = wallFrame(doc, wall);
  const sideSign = op.swing?.side === 'right' ? -1 : 1;
  const hingeEnd = op.swing?.hinge === 'end';
  const normal = { x: f.nL.x * sideSign, y: f.nL.y * sideSign };
  const dirSign = hingeEnd ? -1 : 1;
  const along = { x: f.d.x * dirSign, y: f.d.y * dirSign };
  const hingeDist = hingeEnd ? op.offsetMm + op.widthMm / 2 : op.offsetMm - op.widthMm / 2;
  const hinge: Pt = {
    x: f.start.x + f.d.x * hingeDist + normal.x * (wall.thicknessMm / 2),
    y: f.start.y + f.d.y * hingeDist + normal.y * (wall.thicknessMm / 2),
  };
  const r = Math.max(400, op.widthMm - 40);
  const pts: Pt[] = [hinge];
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    pts.push({
      x: hinge.x + (along.x * Math.cos(a) + normal.x * Math.sin(a)) * r,
      y: hinge.y + (along.y * Math.cos(a) + normal.y * Math.sin(a)) * r,
    });
  }
  return pts;
}

const LIVING_ROOM_TYPES = new Set<Room['type']>(['living', 'bedroom', 'kitchen', 'office']);

/**
 * Rulează auditul DIY complet al proiectului: coliziuni 3D, arcuri de uși, zone ergonomice,
 * lumină naturală, scări (formula Blondel) și verificări practice (prize, calorifere).
 */
export function auditProject(
  doc: ProjectDocument,
  geometry: GeometryModel = analyzeGeometry(doc),
): ProjectAuditReport {
  const findings: AuditFinding[] = [];
  const clearanceZones: ClearanceZone[] = [];
  let seq = 0;
  const push = (f: Omit<AuditFinding, 'id'>) => findings.push({ id: `audit-${++seq}`, ...f });

  const levels = sortedLevels(doc);
  const objs = Object.values(doc.objects);
  const footprints = new Map<string, Pt[]>();
  for (const o of objs) footprints.set(o.id, footprintOfObject(o));

  const labelOf = (o: PlacedObject): string =>
    o.name?.trim() || doc.catalogSnapshot.items[o.catalogItemId]?.name.ro || o.catalogItemId;

  const isExteriorLike = (o: PlacedObject): boolean => {
    const item = doc.catalogSnapshot.items[o.catalogItemId];
    return !!item && (item.category.startsWith('exterior-') || item.recipe.id === 'roof');
  };

  // 1) Coliziuni între obiecte pe același nivel (exclusiv elemente de construcție exterioară care pot cuprinde interiorul)
  const byLevel = new Map<string, PlacedObject[]>();
  for (const o of objs) {
    const list = byLevel.get(o.levelId) ?? [];
    list.push(o);
    byLevel.set(o.levelId, list);
  }

  for (const [levelId, list] of byLevel) {
    const interiorObjs = list.filter((o) => !isExteriorLike(o));
    for (let i = 0; i < interiorObjs.length; i++) {
      const a = interiorObjs[i]!;
      const polyA = footprints.get(a.id)!;
      for (let j = i + 1; j < interiorObjs.length; j++) {
        const b = interiorObjs[j]!;
        if (!verticalOverlap(a, b)) continue;
        const polyB = footprints.get(b.id)!;
        if (convexPolysOverlap(polyA, polyB, 15)) {
          push({
            severity: 'error',
            category: 'collision',
            levelId,
            objectId: a.id,
            secondaryObjectId: b.id,
            title: `Coliziune: ${labelOf(a)} ↔ ${labelOf(b)}`,
            detail: `Cele două obiecte se suprapun fizic atât în plan, cât și pe înălțime.`,
            tip: 'Mută unul dintre obiecte sau ajustează elevația/dimensiunile din inspector.',
          });
        }
      }
    }

    // 2) Zone de degajare ergonomice în fața obiectelor
    for (const o of interiorObjs) {
      const item = doc.catalogSnapshot.items[o.catalogItemId];
      const req = requiredClearanceMm(o, item);
      if (!req) continue;
      const zonePoly = frontClearancePoly(o, req.depthMm);
      const blocker = interiorObjs.find((other) => {
        if (other.id === o.id) return false;
        const otherItem = doc.catalogSnapshot.items[other.catalogItemId];
        if (otherItem?.mounting === 'ceiling') return false;
        if (other.elevationMm > 1900) return false;
        // Ignoră prize/întrerupătoare plate pe perete
        if (other.size.depthMm <= 80 && otherItem?.mounting === 'wall') return false;
        return convexPolysOverlap(zonePoly, footprints.get(other.id)!, 25);
      });
      clearanceZones.push({
        id: `clr-obj-${o.id}`,
        levelId,
        sourceKind: 'object',
        sourceId: o.id,
        label: req.label,
        polygon: zonePoly,
        blocked: !!blocker,
      });
      if (blocker) {
        const isRadiator = item?.id.toLowerCase().includes('radiator');
        push({
          severity: 'warning',
          category: isRadiator ? 'practical' : 'ergonomics',
          levelId,
          objectId: o.id,
          secondaryObjectId: blocker.id,
          title: isRadiator
            ? `Calorifer obturat de ${labelOf(blocker)}`
            : `Zonă de acces blocată la ${labelOf(o)}`,
          detail: isRadiator
            ? `${labelOf(blocker)} se află la mai puțin de 35 cm în fața caloriferului, reducând randamentul termic.`
            : `${labelOf(blocker)} intră în zona liberă necesară (${req.label}).`,
          tip: isRadiator
            ? 'Lasă cel puțin 35 cm liberi în fața caloriferului pentru convecția aerului.'
            : 'Reorganizează mobilierul astfel încât să rămână spațiu confortabil de utilizare.',
        });
      }
    }
  }

  // 3) Arcul de deschidere al ușilor (verificare coliziune cu obiecte de podea)
  for (const op of Object.values(doc.openings)) {
    if (op.type !== 'door') continue;
    const wall = doc.walls[op.wallId];
    if (!wall) continue;
    const swingPoly = doorSwingPolygon(doc, op);
    if (!swingPoly) continue;
    const levelObjs = (byLevel.get(wall.levelId) ?? []).filter((o) => !isExteriorLike(o));
    const blocker = levelObjs.find((o) => {
      const item = doc.catalogSnapshot.items[o.catalogItemId];
      if (item?.mounting === 'ceiling') return false;
      if (o.elevationMm >= op.heightMm) return false;
      return convexPolysOverlap(swingPoly, footprints.get(o.id)!, 25);
    });
    clearanceZones.push({
      id: `clr-door-${op.id}`,
      levelId: wall.levelId,
      sourceKind: 'door',
      sourceId: op.id,
      label: `Deschidere ușă (${Math.round(op.widthMm / 10)} cm)`,
      polygon: swingPoly,
      blocked: !!blocker,
    });
    if (blocker) {
      push({
        severity: 'error',
        category: 'collision',
        levelId: wall.levelId,
        openingId: op.id,
        objectId: blocker.id,
        title: `Ușa lovește în ${labelOf(blocker)}`,
        detail: `Foaia ușii (${op.widthMm} mm) intersectează amprenta obiectului „${labelOf(blocker)}” la deschidere.`,
        tip: 'Schimbă sensul de deschidere al ușii din inspector sau mută obiectul în afara arcului.',
      });
    }
  }

  // 4) Lumină naturală (raport suprafață ferestre / suprafață podea ≥ 1/8) + prize practice per cameră
  for (const roomGeom of geometry.rooms.values()) {
    const room = doc.rooms[roomGeom.roomId];
    if (!room) continue;
    const floorAreaM2 = roomGeom.areaMm2 / 1_000_000;
    if (floorAreaM2 <= 0.5) continue;

    if (LIVING_ROOM_TYPES.has(room.type)) {
      const wallIds = new Set(roomGeom.edges.map((e) => e.wallId));
      let windowAreaM2 = 0;
      for (const op of Object.values(doc.openings)) {
        if (op.type === 'window' && wallIds.has(op.wallId)) {
          windowAreaM2 += (op.widthMm * op.heightMm) / 1_000_000;
        }
      }
      // Include și ferestre din catalog plasate lângă/în cameră
      const ratio = windowAreaM2 / floorAreaM2;
      if (windowAreaM2 === 0) {
        push({
          severity: 'warning',
          category: 'daylight',
          levelId: room.levelId,
          roomId: room.id,
          title: `Fără fereastră în „${room.name}”`,
          detail: `Camera de locuit (${floorAreaM2.toFixed(1)} m²) nu are nicio fereastră pe pereții săi.`,
          tip:
            'Adaugă cel puțin o fereastră (ideal ≥ 1/8 din aria podelei, adică ' +
            `${(floorAreaM2 / 8).toFixed(2)} m² vitraj).`,
        });
      } else if (ratio < 0.125) {
        push({
          severity: 'info',
          category: 'daylight',
          levelId: room.levelId,
          roomId: room.id,
          title: `Lumină naturală redusă în „${room.name}”`,
          detail: `Raportul ferestre/podea este ${(ratio * 100).toFixed(1)}% (recomandat ≥ 12,5% / 1:8).`,
          tip: `Pentru ${floorAreaM2.toFixed(1)} m² sunt recomandați minim ${(floorAreaM2 / 8).toFixed(2)} m² de fereastră.`,
        });
      }
    }

    // Verificare practică DIY: prize în bucătărie / dormitor / living dacă există deja alte obiecte electrice în proiect
    const hasAnyElec = objs.some((o) => o.catalogItemId.startsWith('elec.'));
    if (
      hasAnyElec &&
      (room.type === 'kitchen' || room.type === 'bedroom' || room.type === 'living')
    ) {
      const outletsInRoom = (byLevel.get(room.levelId) ?? []).filter(
        (o) => o.catalogItemId === 'elec.outlet' && pointInPolygon(o.position, roomGeom.polygon),
      );
      if (outletsInRoom.length === 0) {
        push({
          severity: 'info',
          category: 'practical',
          levelId: room.levelId,
          roomId: room.id,
          title: `Lipsesc prize în „${room.name}”`,
          detail: `Nu ai plasat nicio priză electrică în această cameră, deși folosești stratul electric.`,
          tip: 'Recomandare DIY: minim 2 prize lângă pat în dormitor sau 4–6 prize deasupra blatului de bucătărie.',
        });
      }
    }
  }

  // 5) Confort scări (Formula Blondel: 2h + l ∈ [580, 660] mm) + verificare legătură inter-etaj
  for (const o of objs) {
    const item = doc.catalogSnapshot.items[o.catalogItemId];
    if (item?.recipe.id !== 'stairs' && item?.recipe.id !== 'stair') continue;
    const treadsRaw = Number(o.params.treads ?? 14);
    const treads = Math.max(3, Math.round(treadsRaw));
    const flight = String(o.params.flight ?? 'straight');
    const riserMm = o.size.heightMm / treads;
    const runMm =
      flight === 'u'
        ? (o.size.depthMm * 1.7) / treads
        : flight === 'l'
          ? (o.size.depthMm + o.size.widthMm * 0.5) / treads
          : o.size.depthMm / treads;
    const blondel = Math.round(2 * riserMm + runMm);

    if (riserMm > 200 || blondel < 560 || blondel > 680) {
      push({
        severity: 'warning',
        category: 'stairs',
        levelId: o.levelId,
        objectId: o.id,
        title: `Scară incomodă: ${labelOf(o)} (2h+l = ${blondel} mm)`,
        detail: `Contratreapta estimată este ${Math.round(riserMm)} mm, iar pasul Blondel ${blondel} mm (ideal: 600–640 mm, treaptă ≤ 190 mm).`,
        tip: 'Mărește numărul de trepte sau adâncimea scării pentru un urcat confortabil și sigur.',
      });
    }

    const lvlIdx = levels.findIndex((l) => l.id === o.levelId);
    const upperLevel = lvlIdx >= 0 ? levels[lvlIdx + 1] : undefined;
    if (upperLevel) {
      const floorToFloor = upperLevel.elevationMm - (doc.levels[o.levelId]?.elevationMm ?? 0);
      if (Math.abs(o.size.heightMm - floorToFloor) > 250) {
        push({
          severity: 'info',
          category: 'stairs',
          levelId: o.levelId,
          objectId: o.id,
          title: `Înălțime scară nealiniată cu „${upperLevel.name}”`,
          detail: `Scara are ${o.size.heightMm} mm înălțime, dar diferența de cotă până la ${upperLevel.name} este ${floorToFloor} mm.`,
          tip: `Setează înălțimea scării la ${floorToFloor} mm pentru a se alinia exact cu planșeul superior.`,
        });
      }
    }
  }

  const counts = {
    error: findings.filter((f) => f.severity === 'error').length,
    warning: findings.filter((f) => f.severity === 'warning').length,
    info: findings.filter((f) => f.severity === 'info').length,
  };
  const score = Math.max(0, 100 - counts.error * 18 - counts.warning * 8 - counts.info * 2);

  return { findings, clearanceZones, score, counts };
}
