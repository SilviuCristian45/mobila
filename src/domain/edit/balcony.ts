// Operații pure pentru balcoane (rotunde & dreptunghiulare, închise cu geamuri sau deschise cu balustradă):
// 1) `glazeRoomExteriorWalls`: montează ferestre potrivite pe toți pereții exteriori liberi ai unei camere/balcon.
// 2) `clearRoomExteriorWindows`: șterge ferestrele de pe pereții exteriori ai camerei (păstrând ușile).
// 3) `setRoomOpenBalcony`: transformă camera în balcon deschis (coboară pereții exteriori la înălțime de balustradă 1050 mm, scoate ferestrele).
// 4) `setRoomEnclosedBalcony`: închide balconul (ridică pereții exteriori la înălțimea nivelului + montează ferestre).
// 5) `scaleRoomToSize`: redimensionează numeric (Lățime × Adâncime) un balcon rotund sau orice cameră poligonală liberă.
// 6) `addCurvedBalcony` & `addRectBalcony`: balcoane gata făcute (rotund / dreptunghiular, închis sau deschis).
import { cloneDocument } from '../factory';
import { analyzeGeometry, openingRange, pairKey, signedArea, type Pt } from '../geometry';
import type { Result } from '../result';
import type { Opening, ProjectDocument, Wall } from '../schema';
import type { IdGenerator } from './types';

export const OPEN_BALCONY_RAILING_MM = 1050;

function freshId(genId: IdGenerator, taken: (id: string) => boolean): string | null {
  for (let i = 0; i < 50; i++) {
    const id = genId();
    if (!taken(id)) return id;
  }
  return null;
}

/** Returnează pereții exteriori (ne-comuni cu alte camere) ai camerei `roomId`. */
function exteriorWallsOfRoom(doc: ProjectDocument, roomId: string): Wall[] {
  const room = doc.rooms[roomId];
  if (!room) return [];

  const loopPairs = new Set<string>();
  for (let i = 0; i < room.nodeLoop.length; i++) {
    const a = room.nodeLoop[i]!;
    const b = room.nodeLoop[(i + 1) % room.nodeLoop.length]!;
    loopPairs.add(pairKey(a, b));
  }

  const sharedPairs = new Set<string>();
  for (const other of Object.values(doc.rooms)) {
    if (other.id === roomId || other.levelId !== room.levelId) continue;
    for (let i = 0; i < other.nodeLoop.length; i++) {
      const a = other.nodeLoop[i]!;
      const b = other.nodeLoop[(i + 1) % other.nodeLoop.length]!;
      sharedPairs.add(pairKey(a, b));
    }
  }

  return Object.values(doc.walls).filter(
    (w) =>
      w.levelId === room.levelId &&
      loopPairs.has(pairKey(w.startNodeId, w.endNodeId)) &&
      !sharedPairs.has(pairKey(w.startNodeId, w.endNodeId)),
  );
}

export interface GlazeBalconyOptions {
  /** Înălțimea parapetului (parapet balcon, implicit 950 mm). */
  sillHeightMm?: number;
  /** Înălțimea ferestrei panoramice (implicit 1500 mm, limitată la înălțimea peretelui). */
  windowHeightMm?: number;
  /** Lățimea minimă acceptată pentru o fereastră pe un segment scurt (implicit 250 mm). */
  minWindowWidthMm?: number;
}

/**
 * Adaugă automat ferestre perfect încadrate (fără să iasă din colțuri) pe toți pereții exteriori
 * ai unei camere/balcon care nu au deja uși sau ferestre.
 */
export function glazeRoomExteriorWalls(
  doc: ProjectDocument,
  roomId: string,
  genId: IdGenerator,
  options: GlazeBalconyOptions = {},
): Result<{ doc: ProjectDocument; addedCount: number }> {
  const room = doc.rooms[roomId];
  if (!room) return { ok: false, error: 'Camera selectată nu mai există.' };

  const sillHeightMm = Math.max(0, Math.round(options.sillHeightMm ?? 950));
  const targetHeightMm = Math.max(400, Math.round(options.windowHeightMm ?? 1500));
  const minWidthMm = Math.max(200, Math.round(options.minWindowWidthMm ?? 250));

  const extWalls = exteriorWallsOfRoom(doc, roomId);
  const wallsWithOpenings = new Set(Object.values(doc.openings).map((o) => o.wallId));
  const footprints = analyzeGeometry(doc).footprints;
  const margin = doc.settings.openingEdgeMarginMm;

  const next = cloneDocument(doc);
  let addedCount = 0;

  for (const wall of extWalls) {
    if (wallsWithOpenings.has(wall.id)) continue;

    const fp = footprints.get(wall.id);
    if (!fp) continue;
    const { lo, hi } = openingRange(fp, margin);
    const availableMm = Math.floor(hi - lo);
    if (availableMm < minWidthMm) continue;

    const widthMm = Math.max(minWidthMm, Math.floor(availableMm / 10) * 10);
    const heightMm = Math.min(targetHeightMm, wall.heightMm - sillHeightMm);
    if (heightMm < 300) continue;

    const offsetMm = Math.round((lo + hi) / 2);
    const openingId = freshId(genId, (c) => c in next.openings);
    if (!openingId) return { ok: false, error: 'Nu s-a putut genera un identificator nou.' };

    const opening: Opening = {
      id: openingId,
      wallId: wall.id,
      type: 'window',
      offsetMm,
      widthMm,
      heightMm,
      sillHeightMm,
    };
    next.openings[openingId] = opening;
    addedCount++;
  }

  if (addedCount === 0) {
    return {
      ok: false,
      error:
        'Nu există pereți exteriori liberi suficient de lungi (sau balconul e deschis / are deja ferestre).',
    };
  }
  return { ok: true, value: { doc: next, addedCount } };
}

/** Șterge toate ferestrele de pe pereții exteriori ai unei camere (păstrează ușile și pereții). */
export function clearRoomExteriorWindows(
  doc: ProjectDocument,
  roomId: string,
): Result<{ doc: ProjectDocument; removedCount: number }> {
  if (!doc.rooms[roomId]) return { ok: false, error: 'Camera selectată nu mai există.' };
  const extIds = new Set(exteriorWallsOfRoom(doc, roomId).map((w) => w.id));
  const next = cloneDocument(doc);
  let removedCount = 0;
  for (const [oid, op] of Object.entries(next.openings)) {
    if (op.type === 'window' && extIds.has(op.wallId)) {
      delete next.openings[oid];
      removedCount++;
    }
  }
  if (removedCount === 0) {
    return { ok: false, error: 'Această cameră nu are ferestre pe pereții exteriori.' };
  }
  return { ok: true, value: { doc: next, removedCount } };
}

/**
 * Transformă o cameră/balcon în **balcon deschis** (cu balustradă/parapet de `1050 mm`):
 * elimină ferestrele de pe pereții exteriori și coboară pereții exteriori la înălțimea balustradei.
 */
export function setRoomOpenBalcony(
  doc: ProjectDocument,
  roomId: string,
  railingHeightMm = OPEN_BALCONY_RAILING_MM,
): Result<ProjectDocument> {
  if (!doc.rooms[roomId]) return { ok: false, error: 'Camera selectată nu mai există.' };
  const extWalls = exteriorWallsOfRoom(doc, roomId);
  if (extWalls.length === 0) {
    return { ok: false, error: 'Camera nu are pereți exteriori care să poată deveni balustradă.' };
  }
  const h = Math.max(700, Math.min(1400, Math.round(railingHeightMm)));
  const extIds = new Set(extWalls.map((w) => w.id));
  const next = cloneDocument(doc);

  for (const [oid, op] of Object.entries(next.openings)) {
    if (op.type === 'window' && extIds.has(op.wallId)) {
      delete next.openings[oid];
    }
  }
  for (const w of extWalls) {
    // Dacă un perete exterior are o ușă, îl păstrăm la înălțime întreagă
    const hasDoor = Object.values(next.openings).some(
      (o) => o.wallId === w.id && o.type === 'door',
    );
    if (!hasDoor && next.walls[w.id]) {
      next.walls[w.id] = { ...next.walls[w.id]!, heightMm: h };
    }
  }
  return { ok: true, value: next };
}

/**
 * Transformă un balcon deschis în **balcon închis cu geamuri**:
 * ridică pereții exteriori la înălțimea nivelului și montează ferestre panoramice pe toți pereții exteriori liberi.
 */
export function setRoomEnclosedBalcony(
  doc: ProjectDocument,
  roomId: string,
  genId: IdGenerator,
): Result<{ doc: ProjectDocument; addedCount: number }> {
  const room = doc.rooms[roomId];
  if (!room) return { ok: false, error: 'Camera selectată nu mai există.' };
  const extWalls = exteriorWallsOfRoom(doc, roomId);
  if (extWalls.length === 0) {
    return { ok: false, error: 'Camera nu are pereți exteriori de închis.' };
  }
  const targetH = doc.levels[room.levelId]?.ceilingHeightMm ?? doc.settings.defaultWallHeightMm;
  const raised = cloneDocument(doc);
  for (const w of extWalls) {
    if (raised.walls[w.id] && raised.walls[w.id]!.heightMm < targetH) {
      raised.walls[w.id] = { ...raised.walls[w.id]!, heightMm: targetH };
    }
  }
  const glazed = glazeRoomExteriorWalls(raised, roomId, genId);
  if (!glazed.ok) {
    return { ok: true, value: { doc: raised, addedCount: 0 } };
  }
  return glazed;
}

/**
 * Redimensionează proporțional (Lățime × Adâncime, mm) o cameră poligonală (ex. balcon rotund sau cameră în L)
 * împreună cu ferestrele/golurile de pe pereții ei.
 */
export function scaleRoomToSize(
  doc: ProjectDocument,
  roomId: string,
  targetWidthMm: number,
  targetDepthMm: number,
): Result<ProjectDocument> {
  const room = doc.rooms[roomId];
  if (!room) return { ok: false, error: 'Camera nu mai există.' };
  if (
    !Number.isFinite(targetWidthMm) ||
    !Number.isFinite(targetDepthMm) ||
    targetWidthMm < 600 ||
    targetDepthMm < 600
  ) {
    return { ok: false, error: 'Dimensiunile trebuie să fie de cel puțin 600 mm.' };
  }

  const nodeSet = new Set(room.nodeLoop);
  // Verificăm dacă nodurile sunt partajate cu alte camere (ca să nu deformăm camerele vecine)
  const sharedWithOther = Object.values(doc.rooms).some(
    (other) => other.id !== roomId && other.nodeLoop.some((nid) => nodeSet.has(nid)),
  );
  if (sharedWithOther) {
    return {
      ok: false,
      error:
        'Camera împarte pereți cu altă cameră. Mută nodurile individual sau desprinde-o mai întâi.',
    };
  }

  const pts = room.nodeLoop
    .map((nid) => doc.nodes[nid])
    .filter((n): n is NonNullable<typeof n> => !!n);
  if (pts.length < 3) return { ok: false, error: 'Camera nu are noduri valide.' };

  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxY = Math.max(...pts.map((p) => p.y));
  const curW = maxX - minX;
  const curD = maxY - minY;
  if (curW < 100 || curD < 100) return { ok: false, error: 'Dimensiuni curente invalide.' };

  const sx = targetWidthMm / curW;
  const sy = targetDepthMm / curD;

  const next = cloneDocument(doc);
  for (const nid of nodeSet) {
    const n = next.nodes[nid];
    if (!n) continue;
    next.nodes[nid] = {
      ...n,
      x: Math.round(minX + (n.x - minX) * sx),
      y: Math.round(minY + (n.y - minY) * sy),
    };
  }

  // Recentrăm și ajustăm golurile de pe pereții redimensionați ca să rămână 100% valide
  const footprints = analyzeGeometry(next).footprints;
  const margin = next.settings.openingEdgeMarginMm;
  for (const [oid, op] of Object.entries(next.openings)) {
    const w = next.walls[op.wallId];
    if (!w || (!nodeSet.has(w.startNodeId) && !nodeSet.has(w.endNodeId))) continue;
    const fp = footprints.get(w.id);
    if (!fp) continue;
    const { lo, hi } = openingRange(fp, margin);
    const avail = Math.floor(hi - lo);
    if (avail < 200) {
      delete next.openings[oid];
      continue;
    }
    const oldW = doc.walls[op.wallId];
    const oldA = oldW && doc.nodes[oldW.startNodeId];
    const oldB = oldW && doc.nodes[oldW.endNodeId];
    const newA = next.nodes[w.startNodeId];
    const newB = next.nodes[w.endNodeId];
    const oldLen = oldA && oldB ? Math.hypot(oldB.x - oldA.x, oldB.y - oldA.y) : 1;
    const newLen = newA && newB ? Math.hypot(newB.x - newA.x, newB.y - newA.y) : oldLen;
    const ratio = oldLen > 1 ? newLen / oldLen : 1;

    const scaledW = Math.max(250, Math.min(avail, Math.round((op.widthMm * ratio) / 10) * 10));
    const minC = Math.ceil(lo + scaledW / 2);
    const maxC = Math.floor(hi - scaledW / 2);
    const scaledOff = Math.max(minC, Math.min(maxC, Math.round(op.offsetMm * ratio)));
    next.openings[oid] = { ...op, widthMm: scaledW, offsetMm: scaledOff };
  }

  return { ok: true, value: next };
}

export interface NewCurvedBalconyInput {
  /** Poziția colțului stânga-sus al casetei (mm). */
  x: number;
  y: number;
  /** Lățimea la bază (spatele drept al balconului, implicit 3200 mm). */
  widthMm?: number;
  /** Adâncimea totală a balconului (implicit 1500 mm). */
  depthMm?: number;
  /** Număr de segmente pe arcul curb (implicit 5). */
  arcSegments?: number;
  /** Câte sferturi de cerc orare e rotit balconul (0 = arc jos, 1 = stânga, 2 = sus, 3 = dreapta). */
  turns?: number;
  /** Dacă este true (implicit), montează automat geamuri panoramice pe tot arcul curb. */
  withWindows?: boolean;
  /** Dacă este true, balcon deschis cu balustradă (1050 mm), fără geamuri. */
  openBalcony?: boolean;
  /** Nivelul pe care se adaugă (implicit primul nivel). */
  levelId?: string;
  /** Numele încăperii (implicit „Balcon rotund”). */
  name?: string;
}

/**
 * Generează un balcon rotund/semirotund gata desenat (spate drept + arc poligonal neted din 5 segmente)
 * cu ferestre panoramice montate automat pe tot arcul exterior (sau deschis cu balustradă).
 */
export function addCurvedBalcony(
  doc: ProjectDocument,
  input: NewCurvedBalconyInput,
  genId: IdGenerator,
): Result<{ doc: ProjectDocument; roomId: string }> {
  const levelId =
    input.levelId && doc.levels[input.levelId]
      ? input.levelId
      : (Object.keys(doc.levels)[0] ?? null);
  if (!levelId) return { ok: false, error: 'Proiectul nu are niciun nivel.' };

  const widthMm = Math.max(1200, Math.min(8000, Math.round(input.widthMm ?? 3200)));
  const depthMm = Math.max(800, Math.min(4000, Math.round(input.depthMm ?? 1500)));
  const segs = Math.max(3, Math.min(8, Math.round(input.arcSegments ?? 5)));
  const thicknessMm = doc.settings.defaultWallThicknessMm;
  const fullHeightMm = doc.levels[levelId]?.ceilingHeightMm ?? doc.settings.defaultWallHeightMm;
  const isOpen = input.openBalcony === true;

  const x0 = Math.round(input.x);
  const y0 = Math.round(input.y);
  const straightSide = Math.round(depthMm * 0.35);
  const arcRy = depthMm - straightSide;
  const arcRx = widthMm / 2;

  const rawPts: Pt[] = [
    { x: 0, y: 0 },
    { x: widthMm, y: 0 },
  ];
  for (let i = 0; i <= segs; i++) {
    const theta = (Math.PI * i) / segs;
    const px = Math.round(arcRx + Math.cos(theta) * arcRx);
    const py = Math.round(straightSide + Math.sin(theta) * arcRy);
    const last = rawPts[rawPts.length - 1]!;
    if (Math.hypot(px - last.x, py - last.y) >= 100) {
      rawPts.push({ x: px, y: py });
    }
  }

  const k = (((input.turns ?? 0) % 4) + 4) % 4;
  let rotated = rawPts;
  for (let r = 0; r < k; r++) {
    rotated = rotated.map((p) => ({ x: -p.y, y: p.x }));
  }
  const minX = Math.min(...rotated.map((p) => p.x));
  const minY = Math.min(...rotated.map((p) => p.y));
  const shifted = rotated.map((p) => ({ x: p.x - minX + x0, y: p.y - minY + y0 }));
  const pts = signedArea(shifted) > 0 ? shifted : [shifted[0]!, ...shifted.slice(1).reverse()];

  const next = cloneDocument(doc);
  const nodeIds: string[] = [];
  for (const pt of pts) {
    const nid = freshId(genId, (c) => c in next.nodes);
    if (!nid) return { ok: false, error: 'Nu s-a putut genera un identificator nou.' };
    next.nodes[nid] = { id: nid, levelId, x: pt.x, y: pt.y };
    nodeIds.push(nid);
  }

  const wallIds: string[] = [];
  for (let i = 0; i < nodeIds.length; i++) {
    const a = nodeIds[i]!;
    const b = nodeIds[(i + 1) % nodeIds.length]!;
    const wid = freshId(genId, (c) => c in next.walls);
    if (!wid) return { ok: false, error: 'Nu s-a putut genera un identificator nou.' };
    next.walls[wid] = {
      id: wid,
      levelId,
      startNodeId: a,
      endNodeId: b,
      thicknessMm,
      heightMm: isOpen && i > 0 ? OPEN_BALCONY_RAILING_MM : fullHeightMm,
      baseOffsetMm: 0,
    };
    wallIds.push(wid);
  }

  const roomId = freshId(genId, (c) => c in next.rooms);
  if (!roomId) return { ok: false, error: 'Nu s-a putut genera un identificator nou.' };
  next.rooms[roomId] = {
    id: roomId,
    levelId,
    name: input.name?.trim() || 'Balcon rotund',
    type: 'other',
    nodeLoop: nodeIds,
  };

  if (!isOpen && input.withWindows !== false) {
    const footprints = analyzeGeometry(next).footprints;
    const margin = next.settings.openingEdgeMarginMm;
    const sillHeightMm = 950;
    const winHeightMm = Math.min(1500, fullHeightMm - sillHeightMm);
    for (let i = 1; i < wallIds.length; i++) {
      const wid = wallIds[i]!;
      const fp = footprints.get(wid);
      if (!fp) continue;
      const { lo, hi } = openingRange(fp, margin);
      const avail = Math.floor(hi - lo);
      if (avail < 250 || winHeightMm < 300) continue;
      const wMm = Math.max(250, Math.floor(avail / 10) * 10);
      const oid = freshId(genId, (c) => c in next.openings);
      if (!oid) continue;
      next.openings[oid] = {
        id: oid,
        wallId: wid,
        type: 'window',
        offsetMm: Math.round((lo + hi) / 2),
        widthMm: wMm,
        heightMm: winHeightMm,
        sillHeightMm,
      };
    }
  }

  return { ok: true, value: { doc: next, roomId } };
}

export interface NewRectBalconyInput {
  x: number;
  y: number;
  widthMm?: number;
  depthMm?: number;
  turns?: number;
  /** `true` = balcon deschis (balustradă 1050 mm), `false` = balcon închis cu ferestre panoramice pe 3 laturi. */
  openBalcony?: boolean;
  levelId?: string;
  name?: string;
}

/** Generează un balcon dreptunghiular (închis cu geamuri pe 3 laturi SAU deschis cu balustradă 1050 mm). */
export function addRectBalcony(
  doc: ProjectDocument,
  input: NewRectBalconyInput,
  genId: IdGenerator,
): Result<{ doc: ProjectDocument; roomId: string }> {
  const levelId =
    input.levelId && doc.levels[input.levelId]
      ? input.levelId
      : (Object.keys(doc.levels)[0] ?? null);
  if (!levelId) return { ok: false, error: 'Proiectul nu are niciun nivel.' };

  const widthMm = Math.max(1000, Math.min(10000, Math.round(input.widthMm ?? 3200)));
  const depthMm = Math.max(700, Math.min(4000, Math.round(input.depthMm ?? 1200)));
  const thicknessMm = doc.settings.defaultWallThicknessMm;
  const fullHeightMm = doc.levels[levelId]?.ceilingHeightMm ?? doc.settings.defaultWallHeightMm;
  const isOpen = input.openBalcony === true;

  const rawPts: Pt[] = [
    { x: 0, y: 0 },
    { x: widthMm, y: 0 },
    { x: widthMm, y: depthMm },
    { x: 0, y: depthMm },
  ];
  const k = (((input.turns ?? 0) % 4) + 4) % 4;
  let rotated = rawPts;
  for (let r = 0; r < k; r++) {
    rotated = rotated.map((p) => ({ x: -p.y, y: p.x }));
  }
  const minX = Math.min(...rotated.map((p) => p.x));
  const minY = Math.min(...rotated.map((p) => p.y));
  const x0 = Math.round(input.x);
  const y0 = Math.round(input.y);
  const pts = rotated.map((p) => ({ x: p.x - minX + x0, y: p.y - minY + y0 }));

  const next = cloneDocument(doc);
  const nodeIds: string[] = [];
  for (const pt of pts) {
    const nid = freshId(genId, (c) => c in next.nodes);
    if (!nid) return { ok: false, error: 'Nu s-a putut genera un identificator nou.' };
    next.nodes[nid] = { id: nid, levelId, x: pt.x, y: pt.y };
    nodeIds.push(nid);
  }

  // wallIds[0] este spatele (spre cameră, înălțime întreagă); wallIds[1..3] sunt cele 3 laturi exterioare
  const wallIds: string[] = [];
  for (let i = 0; i < nodeIds.length; i++) {
    const a = nodeIds[i]!;
    const b = nodeIds[(i + 1) % nodeIds.length]!;
    const wid = freshId(genId, (c) => c in next.walls);
    if (!wid) return { ok: false, error: 'Nu s-a putut genera un identificator nou.' };
    next.walls[wid] = {
      id: wid,
      levelId,
      startNodeId: a,
      endNodeId: b,
      thicknessMm,
      heightMm: isOpen && i > 0 ? OPEN_BALCONY_RAILING_MM : fullHeightMm,
      baseOffsetMm: 0,
    };
    wallIds.push(wid);
  }

  const roomId = freshId(genId, (c) => c in next.rooms);
  if (!roomId) return { ok: false, error: 'Nu s-a putut genera un identificator nou.' };
  next.rooms[roomId] = {
    id: roomId,
    levelId,
    name: input.name?.trim() || (isOpen ? 'Balcon deschis' : 'Balcon'),
    type: 'other',
    nodeLoop: nodeIds,
  };

  if (!isOpen) {
    const footprints = analyzeGeometry(next).footprints;
    const margin = next.settings.openingEdgeMarginMm;
    const sillHeightMm = 950;
    const winHeightMm = Math.min(1500, fullHeightMm - sillHeightMm);
    for (let i = 1; i < wallIds.length; i++) {
      const wid = wallIds[i]!;
      const fp = footprints.get(wid);
      if (!fp) continue;
      const { lo, hi } = openingRange(fp, margin);
      const avail = Math.floor(hi - lo);
      if (avail < 250 || winHeightMm < 300) continue;
      const wMm = Math.max(250, Math.floor(avail / 10) * 10);
      const oid = freshId(genId, (c) => c in next.openings);
      if (!oid) continue;
      next.openings[oid] = {
        id: oid,
        wallId: wid,
        type: 'window',
        offsetMm: Math.round((lo + hi) / 2),
        widthMm: wMm,
        heightMm: winHeightMm,
        sillHeightMm,
      };
    }
  }

  return { ok: true, value: { doc: next, roomId } };
}
