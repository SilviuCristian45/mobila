// Operații de editare a planului (Etapa 2b). Pure: întorc un document NOU sau o eroare în română; nu citesc ceasul și nu
// generează ID-uri (vin din `genId`). Validitatea geometrică completă o verifică `ProjectSession.commit` (schemă + integritate
// + geometrie) — aici se verifică doar precondițiile care dau mesaje mai clare decât o listă de coduri de integritate.
import { cloneDocument } from '../factory';
import {
  analyzeGeometry,
  pointInPolygon,
  rectInteriorSize,
  resizeRectInterior,
  withNodePositions,
  type RectSide,
  rectAxesFromInterior,
  openingRange,
  pairKey,
  type Pt,
} from '../geometry';
import type { Result } from '../result';
import type { Opening, ProjectDocument, Room, Wall } from '../schema';
import { keepObjectsInRooms } from './keepInside';
import { addPolyRoomShared, addRectRoomShared, axesFromInteriorPolygon } from './shared';

export type { IdGenerator, NewRectRoom } from './types';
export {
  declareRoomFromLoop,
  detectUndeclaredRooms,
  type DeclareRoomInput,
  type DetectedRoomEnclosure,
} from './detectRooms';
export {
  OPEN_BALCONY_RAILING_MM,
  addCurvedBalcony,
  addRectBalcony,
  clearRoomExteriorWindows,
  glazeRoomExteriorWalls,
  scaleRoomToSize,
  setRoomEnclosedBalcony,
  setRoomOpenBalcony,
  type GlazeBalconyOptions,
  type NewCurvedBalconyInput,
  type NewRectBalconyInput,
} from './balcony';
import type { IdGenerator, NewRectRoom } from './types';

/** Primul ID liber (nu există în `taken`); `null` dacă generatorul nu produce valori noi. */
function freshId(genId: IdGenerator, taken: (id: string) => boolean): string | null {
  for (let i = 0; i < 50; i++) {
    const id = genId();
    if (!taken(id)) return id;
  }
  return null;
}

const levelIdOf = (doc: ProjectDocument): string | null => Object.keys(doc.levels)[0] ?? null;
const isInt = (n: number): boolean => Number.isInteger(n);
const isEvenPos = (n: number): boolean => Number.isInteger(n) && n > 0 && n % 2 === 0;

// ───────────── noduri ─────────────

/**
 * Ajustează automat golurile care ar ieși din porțiunea dreaptă a peretelui (sau din marja de capăt)
 * după unirea/mutarea unui colț (ex. la conectarea pereților unui balcon cu geamuri deja montate).
 */
function clampOpeningsToWalls(doc: ProjectDocument): ProjectDocument {
  const openings = Object.values(doc.openings);
  if (openings.length === 0) return doc;
  const footprints = analyzeGeometry(doc).footprints;
  const margin = doc.settings.openingEdgeMarginMm;
  let next: ProjectDocument | null = null;

  for (const op of openings) {
    const fp = footprints.get(op.wallId);
    if (!fp) continue;
    const { lo, hi } = openingRange(fp, margin);
    const curLo = op.offsetMm - op.widthMm / 2;
    const curHi = op.offsetMm + op.widthMm / 2;
    if (curLo >= lo - 0.5 && curHi <= hi + 0.5) continue;

    const avail = Math.floor(hi - lo);
    if (avail < 150) continue;
    const newWidth = Math.max(150, Math.min(op.widthMm, avail));
    const minC = Math.ceil(lo + newWidth / 2);
    const maxC = Math.floor(hi - newWidth / 2);
    if (minC > maxC) continue;
    const newOffset = Math.max(minC, Math.min(maxC, op.offsetMm));

    if (!next) next = cloneDocument(doc);
    next.openings[op.id] = { ...op, widthMm: newWidth, offsetMm: newOffset };
  }
  return next ?? doc;
}

/** Mută un nod în `to` (coordonate întregi, mm).
 * Dacă `to` coincide cu un alt nod existent pe același nivel, cele două colțuri se unesc automat (weld). */
export function moveNode(doc: ProjectDocument, nodeId: string, to: Pt): Result<ProjectDocument> {
  const node = doc.nodes[nodeId];
  if (!node) return { ok: false, error: 'Nodul nu mai există.' };
  if (!isInt(to.x) || !isInt(to.y))
    return { ok: false, error: 'Coordonatele trebuie să fie numere întregi (mm).' };
  if (node.x === to.x && node.y === to.y) return { ok: true, value: doc };

  const target = Object.values(doc.nodes).find(
    (n) => n.id !== nodeId && n.levelId === node.levelId && n.x === to.x && n.y === to.y,
  );
  // Unim automat (weld) doar două noduri care NU sunt deja unite printr-un perete direct (evită colapsarea unei camere)
  const directlyLinked =
    target !== undefined &&
    Object.values(doc.walls).some(
      (w) => pairKey(w.startNodeId, w.endNodeId) === pairKey(nodeId, target.id),
    );
  if (target && !directlyLinked) {
    const next = cloneDocument(doc);
    const targetId = target.id;

    // Redirectăm toți pereții legați de `nodeId` către `targetId`; eliminăm pereții degenerați sau duplicați
    const existingPairs = new Set<string>();
    for (const w of Object.values(next.walls)) {
      if (w.startNodeId !== nodeId && w.endNodeId !== nodeId) {
        existingPairs.add(pairKey(w.startNodeId, w.endNodeId));
      }
    }
    const droppedWalls = new Set<string>();
    for (const [wid, w] of Object.entries(next.walls)) {
      if (w.startNodeId !== nodeId && w.endNodeId !== nodeId) continue;
      const s = w.startNodeId === nodeId ? targetId : w.startNodeId;
      const e = w.endNodeId === nodeId ? targetId : w.endNodeId;
      const pk = pairKey(s, e);
      if (s === e || existingPairs.has(pk)) {
        delete next.walls[wid];
        droppedWalls.add(wid);
      } else {
        next.walls[wid] = { ...w, startNodeId: s, endNodeId: e };
        existingPairs.add(pk);
      }
    }
    if (droppedWalls.size > 0) {
      for (const [oid, op] of Object.entries(next.openings)) {
        if (droppedWalls.has(op.wallId)) delete next.openings[oid];
      }
      for (const [aid, a] of Object.entries(next.finishAssignments)) {
        if (a.target.kind === 'wallSide' && droppedWalls.has(a.target.wallId)) {
          delete next.finishAssignments[aid];
        }
      }
    }

    // Actualizăm buclele camerelor care treceau prin `nodeId`
    for (const [rid, r] of Object.entries(next.rooms)) {
      if (!r.nodeLoop.includes(nodeId)) continue;
      const mapped = r.nodeLoop.map((id) => (id === nodeId ? targetId : id));
      const deduped: string[] = [];
      for (const id of mapped) {
        if (deduped.length === 0 || deduped[deduped.length - 1] !== id) deduped.push(id);
      }
      if (deduped.length > 1 && deduped[0] === deduped[deduped.length - 1]) deduped.pop();
      if (deduped.length >= 3) {
        next.rooms[rid] = { ...r, nodeLoop: deduped };
      }
    }

    delete next.nodes[nodeId];
    return { ok: true, value: clampOpeningsToWalls(keepObjectsInRooms(doc, next)) };
  }

  const moved = { ...doc, nodes: { ...doc.nodes, [nodeId]: { ...node, ...to } } };
  return { ok: true, value: clampOpeningsToWalls(keepObjectsInRooms(doc, moved)) };
}

// ───────────── pereți ─────────────

/** Un capăt de perete nou: un nod existent sau un punct (se creează un nod nou). */
export type NodeRef = { nodeId: string } | { x: number; y: number };

export interface NewWallOptions {
  thicknessMm?: number;
  heightMm?: number;
  levelId?: string;
}

/** Adaugă un perete între două capete (noduri existente sau puncte noi). */
export function addWall(
  doc: ProjectDocument,
  from: NodeRef,
  to: NodeRef,
  genId: IdGenerator,
  options: NewWallOptions = {},
): Result<{ doc: ProjectDocument; wallId: string }> {
  const levelId = options.levelId && doc.levels[options.levelId] ? options.levelId : levelIdOf(doc);
  if (!levelId) return { ok: false, error: 'Proiectul nu are niciun nivel.' };
  const thicknessMm = options.thicknessMm ?? doc.settings.defaultWallThicknessMm;
  const heightMm =
    options.heightMm ?? doc.levels[levelId]?.ceilingHeightMm ?? doc.settings.defaultWallHeightMm;
  if (!isEvenPos(thicknessMm))
    return { ok: false, error: 'Grosimea trebuie să fie un număr par pozitiv de mm.' };
  if (!isInt(heightMm) || heightMm <= 0)
    return { ok: false, error: 'Înălțimea trebuie să fie un număr întreg pozitiv de mm.' };

  const next = cloneDocument(doc);
  const ends: string[] = [];
  for (const ref of [from, to]) {
    if ('nodeId' in ref) {
      if (!next.nodes[ref.nodeId]) return { ok: false, error: 'Nodul ales nu mai există.' };
      ends.push(ref.nodeId);
      continue;
    }
    if (!isInt(ref.x) || !isInt(ref.y))
      return { ok: false, error: 'Coordonatele trebuie să fie numere întregi (mm).' };
    const existing = Object.values(next.nodes).find(
      (n) => n.levelId === levelId && n.x === ref.x && n.y === ref.y,
    );
    if (existing) {
      ends.push(existing.id);
      continue;
    }
    const id = freshId(genId, (c) => c in next.nodes);
    if (!id) return { ok: false, error: 'Nu s-a putut genera un identificator nou.' };
    next.nodes[id] = { id, levelId, x: ref.x, y: ref.y };
    ends.push(id);
  }
  const [a, b] = ends as [string, string];
  if (a === b) return { ok: false, error: 'Peretele are începutul și sfârșitul în același punct.' };
  const dup = Object.values(next.walls).find(
    (w) => pairKey(w.startNodeId, w.endNodeId) === pairKey(a, b),
  );
  if (dup) return { ok: false, error: 'Există deja un perete între aceste două puncte.' };
  const wallId = freshId(genId, (c) => c in next.walls);
  if (!wallId) return { ok: false, error: 'Nu s-a putut genera un identificator nou.' };
  next.walls[wallId] = {
    id: wallId,
    levelId,
    startNodeId: a,
    endNodeId: b,
    thicknessMm,
    heightMm,
    baseOffsetMm: 0,
  };
  return { ok: true, value: { doc: clampOpeningsToWalls(next), wallId } };
}

export interface WallPatch {
  thicknessMm?: number;
  heightMm?: number;
}

/** Schimbă grosimea (pară) și/sau înălțimea unui perete. Golurile și camerele se revalidează la `commit`. */
export function updateWall(
  doc: ProjectDocument,
  wallId: string,
  patch: WallPatch,
): Result<ProjectDocument> {
  const wall = doc.walls[wallId];
  if (!wall) return { ok: false, error: 'Peretele nu mai există.' };
  if (patch.thicknessMm !== undefined && !isEvenPos(patch.thicknessMm))
    return { ok: false, error: 'Grosimea trebuie să fie un număr par pozitiv de mm.' };
  if (patch.heightMm !== undefined && (!isInt(patch.heightMm) || patch.heightMm <= 0))
    return { ok: false, error: 'Înălțimea trebuie să fie un număr întreg pozitiv de mm.' };
  const updated: Wall = { ...wall, ...patch };
  return { ok: true, value: { ...doc, walls: { ...doc.walls, [wallId]: updated } } };
}

/** Ce se șterge odată cu un perete / o cameră (pentru confirmarea utilizatorului). */
export interface DeletionImpact {
  rooms: Room[];
  openings: Opening[];
  /** Atribuiri de finisaj care dispar. */
  assignmentIds: string[];
  /** Motive pentru care ștergerea este refuzată (nu se pot rezolva automat). */
  blockers: string[];
}

function impactOf(
  doc: ProjectDocument,
  wallIds: ReadonlySet<string>,
  roomIds: ReadonlySet<string>,
): DeletionImpact {
  const rooms = [...roomIds].map((id) => doc.rooms[id]).filter((r): r is Room => Boolean(r));
  const openings = Object.values(doc.openings).filter((o) => wallIds.has(o.wallId));
  const assignmentIds = Object.values(doc.finishAssignments)
    .filter((a) =>
      a.target.kind === 'roomFloor'
        ? roomIds.has(a.target.roomId)
        : a.target.kind === 'wallSide'
          ? wallIds.has(a.target.wallId)
          : false,
    )
    .map((a) => a.id);
  const blockers: string[] = [];
  const attached = Object.values(doc.objects).filter((o) => o.wallId && wallIds.has(o.wallId));
  if (attached.length > 0)
    blockers.push(
      `${attached.length} obiecte sunt atașate de acest perete; mută sau șterge-le întâi.`,
    );
  const gone = new Set(assignmentIds);
  const lines = Object.values(doc.budget.manualLines).filter(
    (l) =>
      (l.roomId && roomIds.has(l.roomId)) ||
      (l.binding && 'roomId' in l.binding && roomIds.has(l.binding.roomId)) ||
      (l.binding?.kind === 'assignmentArea' && gone.has(l.binding.assignmentId)),
  );
  if (lines.length > 0)
    blockers.push(`${lines.length} linii manuale de buget sunt legate de ce ai vrea să ștergi.`);
  return { rooms, openings, assignmentIds, blockers };
}

/** Camerele a căror buclă folosește peretele. */
export function roomsUsingWall(doc: ProjectDocument, wallId: string): Room[] {
  const wall = doc.walls[wallId];
  if (!wall) return [];
  const key = pairKey(wall.startNodeId, wall.endNodeId);
  return Object.values(doc.rooms).filter((r) =>
    r.nodeLoop.some((id, i) => pairKey(id, r.nodeLoop[(i + 1) % r.nodeLoop.length]!) === key),
  );
}

export const wallDeletionImpact = (doc: ProjectDocument, wallId: string): DeletionImpact =>
  impactOf(doc, new Set([wallId]), new Set(roomsUsingWall(doc, wallId).map((r) => r.id)));

export const roomDeletionImpact = (doc: ProjectDocument, roomId: string): DeletionImpact =>
  impactOf(doc, new Set(), new Set([roomId]));

/** Elimină nodurile pe care nu le mai folosește niciun perete sau cameră. */
function pruneOrphanNodes(doc: ProjectDocument): void {
  const used = new Set<string>();
  for (const w of Object.values(doc.walls)) {
    used.add(w.startNodeId);
    used.add(w.endNodeId);
  }
  for (const r of Object.values(doc.rooms)) for (const id of r.nodeLoop) used.add(id);
  for (const id of Object.keys(doc.nodes)) if (!used.has(id)) delete doc.nodes[id];
}

function dropDependents(
  doc: ProjectDocument,
  impact: DeletionImpact,
  wallIds: ReadonlySet<string>,
): void {
  for (const o of impact.openings) delete doc.openings[o.id];
  for (const id of impact.assignmentIds) delete doc.finishAssignments[id];
  for (const r of impact.rooms) delete doc.rooms[r.id];
  for (const id of wallIds) delete doc.walls[id];
  const finishesInUse = new Set(Object.values(doc.finishAssignments).map((a) => a.finishId));
  for (const key of Object.keys(doc.budget.overrides)) {
    const i = key.indexOf(':');
    if (key.slice(0, i) === 'finish' && !finishesInUse.has(key.slice(i + 1)))
      delete doc.budget.overrides[key];
  }
  pruneOrphanNodes(doc);
}

/**
 * Șterge un perete împreună cu golurile lui. Dacă peretele face parte din camere, ștergerea e refuzată în afara cazului în
 * care `removeRooms` este `true` (atunci și camerele — fără pereți nu mai sunt camere — și finisajele lor dispar).
 * Refuză și când ar rămâne referințe pe care nu le putem repara singuri (obiecte atașate, linii manuale de buget).
 */
export function removeWall(
  doc: ProjectDocument,
  wallId: string,
  options: { removeRooms?: boolean } = {},
): Result<ProjectDocument> {
  if (!doc.walls[wallId]) return { ok: false, error: 'Peretele nu mai există.' };
  const impact = wallDeletionImpact(doc, wallId);
  if (impact.rooms.length > 0 && !options.removeRooms)
    return {
      ok: false,
      error: `Peretele delimitează ${impact.rooms.length === 1 ? 'o cameră' : `${impact.rooms.length} camere`}: confirmă ștergerea camerei.`,
    };
  if (impact.blockers.length > 0) return { ok: false, error: impact.blockers.join(' ') };
  const next = cloneDocument(doc);
  dropDependents(next, impact, new Set([wallId]));
  return { ok: true, value: next };
}

// ───────────── camere ─────────────

export interface RoomPatch {
  name?: string;
  type?: Room['type'];
  /** `null` = revine la înălțimea nivelului. */
  ceilingHeightMm?: number | null;
}

export function updateRoom(
  doc: ProjectDocument,
  roomId: string,
  patch: RoomPatch,
): Result<ProjectDocument> {
  const room = doc.rooms[roomId];
  if (!room) return { ok: false, error: 'Camera nu mai există.' };
  if (patch.name !== undefined && patch.name.trim() === '')
    return { ok: false, error: 'Numele camerei nu poate fi gol.' };
  if (
    patch.ceilingHeightMm != null &&
    (!isInt(patch.ceilingHeightMm) || patch.ceilingHeightMm <= 0)
  )
    return { ok: false, error: 'Înălțimea trebuie să fie un număr întreg pozitiv de mm.' };
  const { ceilingHeightMm, ...rest } = patch;
  const updated: Room = { ...room, ...rest };
  if (ceilingHeightMm === null) delete updated.ceilingHeightMm;
  else if (ceilingHeightMm !== undefined) updated.ceilingHeightMm = ceilingHeightMm;
  return { ok: true, value: { ...doc, rooms: { ...doc.rooms, [roomId]: updated } } };
}

/**
 * Pereții buclei unei camere pe care nu-i folosește nicio altă cameră: acești pereți ar rămâne „orfani” după ștergerea
 * camerei. Pereții comuni cu alte camere nu sunt incluși (ei rămân vecinilor).
 */
export function roomOwnWalls(doc: ProjectDocument, roomId: string): string[] {
  const room = doc.rooms[roomId];
  if (!room) return [];
  const used = new Set<string>();
  for (const other of Object.values(doc.rooms)) {
    if (other.id === roomId) continue;
    const l = other.nodeLoop;
    l.forEach((n, i) => used.add(pairKey(n, l[(i + 1) % l.length]!)));
  }
  const l = room.nodeLoop;
  const own = new Set<string>();
  l.forEach((n, i) => {
    const key = pairKey(n, l[(i + 1) % l.length]!);
    if (used.has(key)) return;
    const wall = Object.values(doc.walls).find((w) => pairKey(w.startNodeId, w.endNodeId) === key);
    if (wall) own.add(wall.id);
  });
  return [...own];
}

/**
 * Șterge camera. Finisajele ei dispar. Implicit pereții și nodurile rămân (o cameră ștearsă nu desface planul); cu
 * `withWalls` se șterg și pereții pe care nu-i folosește nicio altă cameră (cu golurile și finisajele lor, iar nodurile
 * rămase fără pereți dispar), iar pereții comuni cu vecinii rămân, fără finisajele feței dinspre camera ștearsă.
 */
export function removeRoom(
  doc: ProjectDocument,
  roomId: string,
  options: { withWalls?: boolean } = {},
): Result<ProjectDocument> {
  const room = doc.rooms[roomId];
  if (!room) return { ok: false, error: 'Camera nu mai există.' };
  if (!options.withWalls) {
    const impact = roomDeletionImpact(doc, roomId);
    if (impact.blockers.length > 0) return { ok: false, error: impact.blockers.join(' ') };
    const next = cloneDocument(doc);
    dropDependents(next, impact, new Set());
    return { ok: true, value: next };
  }
  const walls = new Set(roomOwnWalls(doc, roomId));
  const impact = impactOf(doc, walls, new Set([roomId]));
  if (impact.blockers.length > 0) return { ok: false, error: impact.blockers.join(' ') };
  // fețele pereților comuni dinspre camera ștearsă nu mai dau în nicio cameră: finisajele lor dispar
  const faces = (analyzeGeometry(doc).rooms.get(roomId)?.edges ?? []).filter(
    (e) => !walls.has(e.wallId),
  );
  const next = cloneDocument(doc);
  for (const a of Object.values(next.finishAssignments)) {
    if (
      a.target.kind === 'wallSide' &&
      faces.some(
        (f) =>
          a.target.kind === 'wallSide' && f.wallId === a.target.wallId && f.side === a.target.side,
      )
    )
      delete next.finishAssignments[a.id];
  }
  dropDependents(next, impact, walls);
  return { ok: true, value: next };
}

/** Cameră dreptunghiulară nouă: 4 noduri, 4 pereți și camera, după dimensiunile interioare (A.4). */
export function addRectRoom(
  doc: ProjectDocument,
  spec: NewRectRoom,
  genId: IdGenerator,
): Result<{ doc: ProjectDocument; roomId: string }> {
  const levelId = spec.levelId && doc.levels[spec.levelId] ? spec.levelId : levelIdOf(doc);
  if (!levelId) return { ok: false, error: 'Proiectul nu are niciun nivel.' };
  const t = spec.thicknessMm ?? doc.settings.defaultWallThicknessMm;
  const axes = rectAxesFromInterior(
    spec.widthMm,
    spec.depthMm,
    { n: t, e: t, s: t, w: t },
    spec.anchor,
  );
  if (!axes.ok) return axes;
  const next = cloneDocument(doc);
  const nodeIds: string[] = [];
  for (const p of axes.value) {
    const id = freshId(genId, (c) => c in next.nodes);
    if (!id) return { ok: false, error: 'Nu s-a putut genera un identificator nou.' };
    next.nodes[id] = { id, levelId, x: p.x, y: p.y };
    nodeIds.push(id);
  }
  for (let i = 0; i < 4; i++) {
    const id = freshId(genId, (c) => c in next.walls);
    if (!id) return { ok: false, error: 'Nu s-a putut genera un identificator nou.' };
    next.walls[id] = {
      id,
      levelId,
      startNodeId: nodeIds[i]!,
      endNodeId: nodeIds[(i + 1) % 4]!,
      thicknessMm: t,
      heightMm: next.levels[levelId]?.ceilingHeightMm ?? next.settings.defaultWallHeightMm,
      baseOffsetMm: 0,
    };
  }
  const roomId = freshId(genId, (c) => c in next.rooms);
  if (!roomId) return { ok: false, error: 'Nu s-a putut genera un identificator nou.' };
  next.rooms[roomId] = {
    id: roomId,
    levelId,
    name: spec.name ?? `Cameră ${Object.keys(next.rooms).length + 1}`,
    type: 'other',
    nodeLoop: nodeIds,
  };
  return { ok: true, value: { doc: next, roomId } };
}

// ───────────── goluri (uși și ferestre) ─────────────

export type OpeningType = Opening['type'];

/** Dimensiuni implicite ale editorului pentru un gol nou (mm); înălțimea se limitează la peretele ales. */
export const DEFAULT_OPENING: Record<
  OpeningType,
  { widthMm: number; heightMm: number; sillHeightMm: number }
> = {
  door: { widthMm: 900, heightMm: 2100, sillHeightMm: 0 },
  window: { widthMm: 1200, heightMm: 1200, sillHeightMm: 900 },
};

/** Intervalul admis pentru CENTRUL unui gol de lățime `widthMm` pe perete (A.5), sau `null` dacă nu încape. */
export function openingCenterRange(
  doc: ProjectDocument,
  wallId: string,
  widthMm: number,
): { min: number; max: number } | null {
  const fp = analyzeGeometry(doc).footprints.get(wallId);
  if (!fp) return null;
  const { lo, hi } = openingRange(fp, doc.settings.openingEdgeMarginMm);
  const min = Math.ceil(lo + widthMm / 2);
  const max = Math.floor(hi - widthMm / 2);
  return min <= max ? { min, max } : null;
}

/** Adaugă un gol în cel mai apropiat de mijloc loc liber al peretelui (respectă marja și distanța între goluri).
 * Pentru ferestre pe segmente scurte (ex. balcoane rotunde / poligonale), adaptează automat lățimea la spațiul disponibil. */
export function addOpening(
  doc: ProjectDocument,
  wallId: string,
  type: OpeningType,
  genId: IdGenerator,
): Result<{ doc: ProjectDocument; openingId: string }> {
  const wall = doc.walls[wallId];
  if (!wall) return { ok: false, error: 'Peretele nu mai există.' };
  const base = DEFAULT_OPENING[type];
  const heightMm = Math.min(base.heightMm, wall.heightMm - base.sillHeightMm);
  if (heightMm <= 0) return { ok: false, error: 'Peretele este prea jos pentru acest gol.' };
  let widthMm = base.widthMm;
  let range = openingCenterRange(doc, wallId, widthMm);
  if (!range && type === 'window') {
    const fp = analyzeGeometry(doc).footprints.get(wallId);
    if (fp) {
      const { lo, hi } = openingRange(fp, doc.settings.openingEdgeMarginMm);
      const maxFit = Math.floor((hi - lo) / 10) * 10;
      if (maxFit >= 250) {
        widthMm = Math.min(base.widthMm, maxFit);
        range = openingCenterRange(doc, wallId, widthMm);
      }
    }
  }
  if (!range) return { ok: false, error: 'Peretele este prea scurt pentru acest gol.' };
  const gap = doc.settings.openingGapMm;
  const others = Object.values(doc.openings)
    .filter((o) => o.wallId === wallId)
    .sort((a, b) => a.offsetMm - b.offsetMm);
  const fits = (c: number) =>
    others.every((o) => Math.abs(o.offsetMm - c) >= (o.widthMm + widthMm) / 2 + gap);
  // candidați: mijlocul, apoi lipit de fiecare vecin (în ambele părți), apoi capetele intervalului
  const mid = Math.round((range.min + range.max) / 2);
  const candidates = [
    mid,
    range.min,
    range.max,
    ...others.flatMap((o) => {
      const d = Math.ceil((o.widthMm + widthMm) / 2 + gap);
      return [o.offsetMm - d, o.offsetMm + d];
    }),
  ]
    .filter((c) => c >= range.min && c <= range.max && fits(c))
    .sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b);
  const offsetMm = candidates[0];
  if (offsetMm === undefined) return { ok: false, error: 'Nu mai este loc liber pe acest perete.' };
  const openingId = freshId(genId, (c) => c in doc.openings);
  if (!openingId) return { ok: false, error: 'Nu s-a putut genera un identificator nou.' };
  const opening: Opening = {
    id: openingId,
    wallId,
    type,
    offsetMm,
    widthMm,
    heightMm,
    sillHeightMm: base.sillHeightMm,
    ...(type === 'door' ? { swing: { hinge: 'start' as const, side: 'left' as const } } : {}),
  };
  return {
    ok: true,
    value: { doc: { ...doc, openings: { ...doc.openings, [openingId]: opening } }, openingId },
  };
}

export interface OpeningPatch {
  offsetMm?: number;
  widthMm?: number;
  heightMm?: number;
  sillHeightMm?: number;
  /** Doar pentru uși. */
  swing?: NonNullable<Opening['swing']>;
}

/** Repoziționează / redimensionează un gol pe același perete. Suprapunerile și limitele se verifică la `commit`. */
export function updateOpening(
  doc: ProjectDocument,
  openingId: string,
  patch: OpeningPatch,
): Result<ProjectDocument> {
  const opening = doc.openings[openingId];
  if (!opening) return { ok: false, error: 'Golul nu mai există.' };
  for (const [k, v] of Object.entries(patch))
    if (k !== 'swing' && !isInt(v as number))
      return { ok: false, error: 'Valorile trebuie să fie numere întregi (mm).' };
  if (
    (patch.widthMm !== undefined && patch.widthMm <= 0) ||
    (patch.heightMm !== undefined && patch.heightMm <= 0)
  )
    return { ok: false, error: 'Lățimea și înălțimea trebuie să fie pozitive.' };
  if (patch.sillHeightMm !== undefined && patch.sillHeightMm < 0)
    return { ok: false, error: 'Pragul nu poate fi negativ.' };
  if (patch.swing && opening.type !== 'door')
    return { ok: false, error: 'Sensul de deschidere se setează doar la uși.' };
  const updated: Opening = { ...opening, ...patch };
  return { ok: true, value: { ...doc, openings: { ...doc.openings, [openingId]: updated } } };
}

export function removeOpening(doc: ProjectDocument, openingId: string): Result<ProjectDocument> {
  if (!doc.openings[openingId]) return { ok: false, error: 'Golul nu mai există.' };
  const openings = { ...doc.openings };
  delete openings[openingId];
  return { ok: true, value: { ...doc, openings } };
}

// ───────────── mutarea și plasarea camerelor ─────────────

/**
 * Nodurile buclei unei camere, doar dacă ea le deține singură: refuză o cameră ai cărei pereți sau noduri sunt comune cu
 * alte camere sau pereți (mutarea sau rotirea ei întreagă ar deforma vecinii; acolo nodurile se mută separat).
 */
function ownedLoopNodes(doc: ProjectDocument, roomId: string): Result<Set<string>> {
  const room = doc.rooms[roomId];
  if (!room) return { ok: false, error: 'Camera nu mai există.' };
  const loop = room.nodeLoop;
  const own = new Set(loop);
  const loopEdges = new Set(loop.map((n, i) => pairKey(n, loop[(i + 1) % loop.length]!)));
  for (const w of Object.values(doc.walls)) {
    const touches = own.has(w.startNodeId) || own.has(w.endNodeId);
    if (touches && !loopEdges.has(pairKey(w.startNodeId, w.endNodeId)))
      return {
        ok: false,
        error: 'Camera are pereți sau noduri comune cu alte elemente; mută-i nodurile separat.',
      };
  }
  for (const other of Object.values(doc.rooms))
    if (other.id !== roomId && other.nodeLoop.some((n) => own.has(n)))
      return {
        ok: false,
        error: 'Camera împarte noduri cu o altă cameră; mută-i nodurile separat.',
      };
  return { ok: true, value: own };
}

/**
 * Mută o cameră întreagă cu `delta` (mm întregi): nodurile buclei ei și obiectele aflate în interiorul ei (golurile
 * merg cu pereții). Nodurile comune cu alte camere se mută odată cu ea: pereții vecinilor care pleacă din ele se întind
 * (vecinii se deformează), iar dacă planul rezultat e invalid îl respinge commit-ul sesiunii, ca la orice editare.
 */
export function moveRoom(doc: ProjectDocument, roomId: string, delta: Pt): Result<ProjectDocument> {
  const room = doc.rooms[roomId];
  if (!room) return { ok: false, error: 'Camera nu mai există.' };
  if (!isInt(delta.x) || !isInt(delta.y))
    return { ok: false, error: 'Deplasarea trebuie să fie în milimetri întregi.' };
  if (delta.x === 0 && delta.y === 0) return { ok: true, value: doc };
  const interior = analyzeGeometry(doc).rooms.get(roomId)?.polygon;
  const next = cloneDocument(doc);
  for (const id of new Set(room.nodeLoop)) {
    const n = next.nodes[id];
    if (n) next.nodes[id] = { ...n, x: n.x + delta.x, y: n.y + delta.y };
  }
  if (interior)
    for (const o of Object.values(next.objects))
      if (o.levelId === room.levelId && pointInPolygon(o.position, interior))
        next.objects[o.id] = {
          ...o,
          position: { x: o.position.x + delta.x, y: o.position.y + delta.y },
        };
  return { ok: true, value: keepObjectsInRooms(doc, next) };
}

/**
 * Rotește o cameră întreagă cu `quarterTurns` sferturi de cerc (pozitiv = în sensul acelor de ceasornic pe ecran) în
 * jurul centrului ei (rotunjit la mm): nodurile buclei și obiectele din interior (poziție și orientare). Golurile și
 * finisajele rămân legate de pereți, deci se rotesc odată cu ei. Refuză camere cu pereți sau noduri comune.
 */
export function rotateRoom(
  doc: ProjectDocument,
  roomId: string,
  quarterTurns: number,
): Result<ProjectDocument> {
  const room = doc.rooms[roomId];
  if (!room) return { ok: false, error: 'Camera nu mai există.' };
  if (!Number.isInteger(quarterTurns))
    return { ok: false, error: 'Rotirea se face în pași de 90°.' };
  const k = ((quarterTurns % 4) + 4) % 4;
  if (k === 0) return { ok: true, value: doc };
  const owned = ownedLoopNodes(doc, roomId);
  if (!owned.ok) return owned;
  const pts = room.nodeLoop.map((id) => doc.nodes[id]).filter((n) => n !== undefined);
  if (pts.length === 0) return { ok: false, error: 'Camera nu are noduri.' };
  const xs = pts.map((n) => n.x);
  const ys = pts.map((n) => n.y);
  const px = Math.round((Math.min(...xs) + Math.max(...xs)) / 2);
  const py = Math.round((Math.min(...ys) + Math.max(...ys)) / 2);
  const rot = (p: Pt): Pt => {
    let dx = p.x - px;
    let dy = p.y - py;
    for (let i = 0; i < k; i++) [dx, dy] = [-dy, dx];
    return { x: px + dx, y: py + dy };
  };
  const interior = analyzeGeometry(doc).rooms.get(roomId)?.polygon;
  const next = cloneDocument(doc);
  for (const id of owned.value) {
    const n = next.nodes[id];
    if (n) next.nodes[id] = { ...n, ...rot(n) };
  }
  if (interior)
    for (const o of Object.values(next.objects))
      if (o.levelId === room.levelId && pointInPolygon(o.position, interior))
        next.objects[o.id] = {
          ...o,
          position: rot(o.position),
          rotationDeg: (((o.rotationDeg + 90 * k) % 360) + 360) % 360,
        };
  return { ok: true, value: next };
}

export interface RoomSnap {
  /** Colțul interior stânga-sus după lipire. */
  anchor: Pt;
  /** Lipit de elemente existente pe X / pe Y (față exterioară la față exterioară sau aliniere). */
  snappedX: boolean;
  snappedY: boolean;
}

/**
 * Lipirea unei camere dreptunghiulare noi: întâi grila (colțul interior), apoi axa unui perete al camerei se aliniază cu
 * axa unui nod existent, în limita a `thresholdMm`, ca să împartă peretele cu vecinul (vezi `addRectRoomShared`). Fiecare
 * candidat, de la cel mai apropiat, e validat prin construcție (geometria întreagă); cel dintâi valid câștigă, iar dacă
 * niciunul nu e valid rămâne poziția de pe grilă. Funcție pură.
 */
export function snapRoomAnchor(
  doc: ProjectDocument,
  spec: {
    widthMm: number;
    depthMm: number;
    thicknessMm?: number;
    /** Poligonul interior față de colțul stânga-sus al casetei (pentru camere care nu sunt dreptunghiuri, ex. L). */
    shape?: readonly Pt[];
  },
  raw: Pt,
  gridMm: number,
  thresholdMm: number,
): RoomSnap {
  const t = spec.thicknessMm ?? doc.settings.defaultWallThicknessMm;
  const g = gridMm > 0 ? gridMm : 1;
  const ax = Math.round(raw.x / g) * g;
  const ay = Math.round(raw.y / g) * g;
  const xs = new Set<number>();
  const ys = new Set<number>();
  for (const n of Object.values(doc.nodes)) {
    xs.add(n.x);
    ys.add(n.y);
  }
  let probe = 0;
  const gen = () => `snap${++probe}`;
  const valid = (x: number, y: number): boolean => {
    const r = spec.shape
      ? addPolyRoomShared(
          doc,
          { interior: spec.shape.map((p) => ({ x: p.x + x, y: p.y + y })), thicknessMm: t },
          gen,
        )
      : addRectRoomShared(
          doc,
          { widthMm: spec.widthMm, depthMm: spec.depthMm, anchor: { x, y }, thicknessMm: t },
          gen,
        );
    return r.ok && analyzeGeometry(r.value.doc).issues.length === 0;
  };
  // axele camerei față de colțul ei: capetele casetei (dreptunghi) sau toate vârfurile conturului (formă)
  const rel = spec.shape ? axesFromInteriorPolygon(spec.shape, t) : null;
  const axesX = rel?.ok ? [...new Set(rel.value.map((p) => p.x))] : [-t / 2, spec.widthMm + t / 2];
  const axesY = rel?.ok ? [...new Set(rel.value.map((p) => p.y))] : [-t / 2, spec.depthMm + t / 2];
  /** Deplasările care aduc o axă a camerei pe o axă existentă, de la cea mai mică. */
  const shifts = (edges: number[], candidates: Set<number>): number[] =>
    [...new Set(edges.flatMap((e) => [...candidates].map((c) => c - e)))]
      .filter((s) => Math.abs(s) <= thresholdMm)
      .sort((p, q) => Math.abs(p) - Math.abs(q));
  // combinații (deplasare pe X, deplasare pe Y): întâi cele care aliniază ambele axe, apoi doar una; de la cele mai mici
  const sx = shifts(
    axesX.map((v) => ax + v),
    xs,
  );
  const sy = shifts(
    axesY.map((v) => ay + v),
    ys,
  );
  const combos: Array<{ dx: number | null; dy: number | null; cost: number }> = [];
  for (const dx of sx)
    for (const dy of sy) combos.push({ dx, dy, cost: Math.abs(dx) + Math.abs(dy) });
  const both = combos.sort((p, q) => p.cost - q.cost);
  const onlyX = sx.map((dx) => ({ dx, dy: null, cost: Math.abs(dx) }));
  const onlyY = sy.map((dy) => ({ dx: null, dy, cost: Math.abs(dy) }));
  for (const cand of [...both, ...onlyX, ...onlyY]) {
    const x = ax + (cand.dx ?? 0);
    const y = ay + (cand.dy ?? 0);
    if (valid(x, y)) {
      return { anchor: { x, y }, snappedX: cand.dx !== null, snappedY: cand.dy !== null };
    }
  }
  const snappedX = false;
  const snappedY = false;
  return { anchor: { x: ax, y: ay }, snappedX, snappedY };
}

/** Dimensiunea interioară minimă la redimensionarea din mânere (mm); sub ea o cameră nu mai are sens practic. */
export const MIN_ROOM_SIDE_MM = 600;

/**
 * Redimensionează o cameră dreptunghiulară mutând latura `side` (latura opusă rămâne fixă) până când dimensiunea
 * interioară pe acea direcție devine `lengthMm`. Nodurile comune cu alte camere se mută odată cu latura (vecinii se
 * deformează); dacă rezultatul e invalid, îl respinge commit-ul sesiunii, ca la orice altă editare.
 */
export function resizeRoomSide(
  doc: ProjectDocument,
  roomId: string,
  side: RectSide,
  lengthMm: number,
): Result<ProjectDocument> {
  if (!Number.isInteger(lengthMm))
    return { ok: false, error: 'Dimensiunea trebuie să fie în milimetri întregi.' };
  if (lengthMm < MIN_ROOM_SIDE_MM)
    return {
      ok: false,
      error: `Camera nu poate fi mai mică de ${MIN_ROOM_SIDE_MM} mm pe o latură.`,
    };
  const size = rectInteriorSize(doc, roomId);
  if (!size.ok)
    return { ok: false, error: 'Doar camerele dreptunghiulare se redimensionează din mânere.' };
  const r = resizeRectInterior(doc, roomId, side, lengthMm);
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, value: keepObjectsInRooms(doc, withNodePositions(doc, r.value)) };
}

export interface PlanSettingsPatch {
  displayUnit?: 'mm' | 'cm' | 'm';
  gridMm?: number;
  defaultWallHeightMm?: number;
}

/** Modifică setările rapide de plan (unitate afișare, pas grilă, înălțime implicită pereți). */
export function updatePlanSettings(
  doc: ProjectDocument,
  patch: PlanSettingsPatch,
): Result<ProjectDocument> {
  const next = { ...doc.settings };
  if (patch.displayUnit !== undefined) next.displayUnit = patch.displayUnit;
  if (patch.gridMm !== undefined) {
    if (!Number.isInteger(patch.gridMm) || patch.gridMm < 10 || patch.gridMm > 1000)
      return { ok: false, error: 'Pasul grilei trebuie să fie între 10 și 1000 mm.' };
    next.gridMm = patch.gridMm;
  }
  if (patch.defaultWallHeightMm !== undefined) {
    if (
      !Number.isInteger(patch.defaultWallHeightMm) ||
      patch.defaultWallHeightMm < 1500 ||
      patch.defaultWallHeightMm > 10000
    )
      return { ok: false, error: 'Înălțimea implicită trebuie să fie între 1500 și 10000 mm.' };
    next.defaultWallHeightMm = patch.defaultWallHeightMm;
  }
  return { ok: true, value: { ...doc, settings: next } };
}

// ───────────── niveluri (multi-etaj: Subsol, Parter, Etaj, Mansardă) ─────────────

export interface NewLevelSpec {
  name: string;
  /** Cota podelei față de 0 (mm). Dacă lipsește, se așază deasupra celui mai înalt nivel + placă de 200 mm. */
  elevationMm?: number;
  ceilingHeightMm?: number;
}

/** Nivelurile proiectului, ordonate crescător după elevație (de jos în sus). */
export function sortedLevels(doc: ProjectDocument) {
  return Object.values(doc.levels).sort(
    (a, b) => a.elevationMm - b.elevationMm || a.id.localeCompare(b.id),
  );
}

/** Adaugă un nivel nou (etaj, mansardă sau subsol). */
export function addLevel(
  doc: ProjectDocument,
  spec: NewLevelSpec,
  genId: IdGenerator,
): Result<{ doc: ProjectDocument; levelId: string }> {
  const name = spec.name.trim();
  if (!name) return { ok: false, error: 'Denumirea nivelului nu poate fi goală.' };
  const ceilingHeightMm = spec.ceilingHeightMm ?? doc.settings.defaultWallHeightMm;
  if (!isInt(ceilingHeightMm) || ceilingHeightMm < 1800 || ceilingHeightMm > 8000) {
    return { ok: false, error: 'Înălțimea nivelului trebuie să fie între 1800 și 8000 mm.' };
  }
  const existing = sortedLevels(doc);
  const top = existing[existing.length - 1];
  const elevationMm = spec.elevationMm ?? (top ? top.elevationMm + top.ceilingHeightMm + 200 : 0);
  if (!isInt(elevationMm)) {
    return { ok: false, error: 'Elevația nivelului trebuie să fie un număr întreg de mm.' };
  }
  const next = cloneDocument(doc);
  const levelId = freshId(genId, (c) => c in next.levels);
  if (!levelId) return { ok: false, error: 'Nu s-a putut genera un identificator nou.' };
  next.levels[levelId] = { id: levelId, name, elevationMm, ceilingHeightMm };
  return { ok: true, value: { doc: next, levelId } };
}

/** Modifică denumirea, elevația sau înălțimea unui nivel. */
export function updateLevel(
  doc: ProjectDocument,
  levelId: string,
  patch: Partial<NewLevelSpec>,
): Result<ProjectDocument> {
  const lvl = doc.levels[levelId];
  if (!lvl) return { ok: false, error: 'Nivelul nu mai există.' };
  const name = patch.name !== undefined ? patch.name.trim() : lvl.name;
  if (!name) return { ok: false, error: 'Denumirea nivelului nu poate fi goală.' };
  const elevationMm = patch.elevationMm ?? lvl.elevationMm;
  const ceilingHeightMm = patch.ceilingHeightMm ?? lvl.ceilingHeightMm;
  if (!isInt(elevationMm))
    return { ok: false, error: 'Elevația trebuie să fie un număr întreg de mm.' };
  if (!isInt(ceilingHeightMm) || ceilingHeightMm < 1800 || ceilingHeightMm > 8000)
    return { ok: false, error: 'Înălțimea nivelului trebuie să fie între 1800 și 8000 mm.' };
  const next = cloneDocument(doc);
  next.levels[levelId] = { id: levelId, name, elevationMm, ceilingHeightMm };
  return { ok: true, value: next };
}

/** Șterge un nivel și toate elementele lui (noduri, pereți, goluri, camere, obiecte, finisaje). Nu șterge ultimul nivel. */
export function removeLevel(doc: ProjectDocument, levelId: string): Result<ProjectDocument> {
  if (!doc.levels[levelId]) return { ok: false, error: 'Nivelul nu mai există.' };
  if (Object.keys(doc.levels).length <= 1)
    return { ok: false, error: 'Proiectul trebuie să păstreze cel puțin un nivel.' };
  const next = cloneDocument(doc);
  const delWalls = new Set(
    Object.values(next.walls)
      .filter((w) => w.levelId === levelId)
      .map((w) => w.id),
  );
  const delRooms = new Set(
    Object.values(next.rooms)
      .filter((r) => r.levelId === levelId)
      .map((r) => r.id),
  );
  const delObjs = new Set(
    Object.values(next.objects)
      .filter((o) => o.levelId === levelId)
      .map((o) => o.id),
  );
  for (const n of Object.values(next.nodes)) if (n.levelId === levelId) delete next.nodes[n.id];
  for (const id of delWalls) delete next.walls[id];
  for (const o of Object.values(next.openings))
    if (delWalls.has(o.wallId)) delete next.openings[o.id];
  for (const id of delRooms) delete next.rooms[id];
  for (const id of delObjs) delete next.objects[id];
  for (const a of Object.values(next.finishAssignments)) {
    if (
      (a.target.kind === 'roomFloor' && delRooms.has(a.target.roomId)) ||
      (a.target.kind === 'wallSide' && delWalls.has(a.target.wallId)) ||
      (a.target.kind === 'objectSlot' && delObjs.has(a.target.objectId))
    ) {
      delete next.finishAssignments[a.id];
    }
  }
  delete next.levels[levelId];
  return { ok: true, value: next };
}

export * from './shared';
export { keepObjectsInRooms } from './keepInside';
export * from './roomEdges';
export * from './wallCutout';
