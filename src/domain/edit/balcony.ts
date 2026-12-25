// Operații pure pentru balcoane rotunde / poligonale cu geamuri panoramice:
// 1) `glazeRoomExteriorWalls`: pune automat ferestre potrivite pe toți pereții exteriori liberi ai unei camere/balcon.
// 2) `addCurvedBalcony`: generează un balcon semirotund (arc din 5 segmente) cu geamuri deja montate pe tot arcul.
import { cloneDocument } from '../factory';
import { analyzeGeometry, openingRange, pairKey, signedArea, type Pt } from '../geometry';
import type { Result } from '../result';
import type { Opening, ProjectDocument } from '../schema';
import type { IdGenerator } from './types';

function freshId(genId: IdGenerator, taken: (id: string) => boolean): string | null {
  for (let i = 0; i < 50; i++) {
    const id = genId();
    if (!taken(id)) return id;
  }
  return null;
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

  // Identificăm pereții buclei camerei
  const loopPairs = new Set<string>();
  for (let i = 0; i < room.nodeLoop.length; i++) {
    const a = room.nodeLoop[i]!;
    const b = room.nodeLoop[(i + 1) % room.nodeLoop.length]!;
    loopPairs.add(pairKey(a, b));
  }

  // Pereții folosiți și de alte camere sunt pereți interiori (comuni) — nu punem geam exterior pe ei
  const sharedPairs = new Set<string>();
  for (const other of Object.values(doc.rooms)) {
    if (other.id === roomId || other.levelId !== room.levelId) continue;
    for (let i = 0; i < other.nodeLoop.length; i++) {
      const a = other.nodeLoop[i]!;
      const b = other.nodeLoop[(i + 1) % other.nodeLoop.length]!;
      sharedPairs.add(pairKey(a, b));
    }
  }

  const wallsWithOpenings = new Set(Object.values(doc.openings).map((o) => o.wallId));
  const footprints = analyzeGeometry(doc).footprints;
  const margin = doc.settings.openingEdgeMarginMm;

  const next = cloneDocument(doc);
  let addedCount = 0;

  for (const wall of Object.values(doc.walls)) {
    if (wall.levelId !== room.levelId) continue;
    const pk = pairKey(wall.startNodeId, wall.endNodeId);
    if (!loopPairs.has(pk) || sharedPairs.has(pk)) continue;
    if (wallsWithOpenings.has(wall.id)) continue;

    const fp = footprints.get(wall.id);
    if (!fp) continue;
    const { lo, hi } = openingRange(fp, margin);
    const availableMm = Math.floor(hi - lo);
    if (availableMm < minWidthMm) continue;

    // Lățime curată, rotunjită la 10 mm, care umple frumos segmentul fără să atingă colțurile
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
        'Nu există pereți exteriori liberi suficient de lungi pe această cameră (sau au deja ferestre).',
    };
  }
  return { ok: true, value: { doc: next, addedCount } };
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
  /** Nivelul pe care se adaugă (implicit primul nivel). */
  levelId?: string;
  /** Numele încăperii (implicit „Balcon rotund”). */
  name?: string;
}

/**
 * Generează un balcon rotund/semirotund gata desenat (spate drept + arc poligonal neted din 5 segmente)
 * cu ferestre panoramice montate automat pe tot arcul exterior.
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

  const widthMm = Math.max(1800, Math.min(8000, Math.round(input.widthMm ?? 3200)));
  const depthMm = Math.max(900, Math.min(4000, Math.round(input.depthMm ?? 1500)));
  const segs = Math.max(3, Math.min(8, Math.round(input.arcSegments ?? 5)));
  const thicknessMm = doc.settings.defaultWallThicknessMm;
  const heightMm = doc.levels[levelId]?.ceilingHeightMm ?? doc.settings.defaultWallHeightMm;

  // Construim poligonul orar pe ecran (Y jos):
  // Spatele drept este sus (y = y0, de la x0 la x0 + widthMm), apoi pereți laterali scurți (35% din adâncime),
  // apoi semielipsă netedă din `segs` segmente spre jos (y0 + depthMm).
  const x0 = Math.round(input.x);
  const y0 = Math.round(input.y);
  const straightSide = Math.round(depthMm * 0.35);
  const arcRy = depthMm - straightSide;
  const arcRx = widthMm / 2;
  const rawPts: Pt[] = [
    { x: 0, y: 0 },
    { x: widthMm, y: 0 },
  ];
  // Arc de la unghiul 0 (dreapta) la π (stânga), prin +Y (jos)
  for (let i = 0; i <= segs; i++) {
    const theta = (Math.PI * i) / segs;
    const px = Math.round(arcRx + Math.cos(theta) * arcRx);
    const py = Math.round(straightSide + Math.sin(theta) * arcRy);
    const last = rawPts[rawPts.length - 1]!;
    if (Math.hypot(px - last.x, py - last.y) >= 100) {
      rawPts.push({ x: px, y: py });
    }
  }

  // Rotire în sferturi de cerc (0–3) și translatare la (x0, y0)
  const k = (((input.turns ?? 0) % 4) + 4) % 4;
  let rotated = rawPts;
  for (let r = 0; r < k; r++) {
    rotated = rotated.map((p) => ({ x: -p.y, y: p.x }));
  }
  const minX = Math.min(...rotated.map((p) => p.x));
  const minY = Math.min(...rotated.map((p) => p.y));
  const shifted = rotated.map((p) => ({ x: p.x - minX + x0, y: p.y - minY + y0 }));

  // Asigurăm orientarea orară (signedArea > 0) păstrând peretele drept din spate pe index 0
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
      heightMm,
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

  if (input.withWindows !== false) {
    // Montăm ferestre panoramice pe toți pereții curbi (excludem peretele drept din spate wallIds[0] — cel spre cameră)
    const footprints = analyzeGeometry(next).footprints;
    const margin = next.settings.openingEdgeMarginMm;
    const sillHeightMm = 950;
    const winHeightMm = Math.min(1500, heightMm - sillHeightMm);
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
