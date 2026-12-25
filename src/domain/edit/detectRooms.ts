// Detectare automată a contururilor închise din pereți (încăperi nedeclarate) + declararea lor ca Room.
// 100% TypeScript pur (fără React, DOM sau API-uri de platformă).
import { cloneDocument } from '../factory';
import { pairKey, signedArea, type Pt } from '../geometry';
import type { Result } from '../result';
import type { ProjectDocument, Room } from '../schema';
import type { IdGenerator } from './types';

export interface DetectedRoomEnclosure {
  /** Cheie canonică deterministă derivată din nodurile buclei. */
  id: string;
  levelId: string;
  /** Nodurile în ordine (orientare orară pe ecran, `signedArea > 0`). */
  nodeLoop: string[];
  /** Pereții care mărginesc acest contur închis. */
  wallIds: string[];
  /** Aria brută pe axe (m²), rotunjită la 2 zecimale. */
  areaM2: number;
  /** Centroidul geometric al poligonului (mm). */
  centroid: Pt;
}

export interface DeclareRoomInput {
  levelId: string;
  nodeLoop: readonly string[];
  name: string;
  type: Room['type'];
}

function canonicalLoopKey(nodeIds: readonly string[]): string {
  return [...nodeIds].sort().join('|');
}

function freshId(genId: IdGenerator, taken: (id: string) => boolean): string | null {
  for (let i = 0; i < 50; i++) {
    const id = genId();
    if (!taken(id)) return id;
  }
  return null;
}

/**
 * Găsește toate contururile minime închise din pereți pe un nivel care NU sunt încă declarate ca `Room`.
 * Suportă dreptunghiuri, camere în L, poligoane arbitrare și pereți despărțitori comuni între mai multe camere.
 */
export function detectUndeclaredRooms(
  doc: ProjectDocument,
  levelId?: string,
): DetectedRoomEnclosure[] {
  const targetLevel =
    levelId && doc.levels[levelId] ? levelId : (Object.keys(doc.levels)[0] ?? null);
  if (!targetLevel) return [];

  const levelWalls = Object.values(doc.walls).filter((w) => w.levelId === targetLevel);
  if (levelWalls.length < 3) return [];

  // Mapare pereche noduri -> wallId + listă de adiacență
  const wallByPair = new Map<string, string>();
  const adj = new Map<string, string[]>();
  const addEdge = (u: string, v: string) => {
    let list = adj.get(u);
    if (!list) {
      list = [];
      adj.set(u, list);
    }
    list.push(v);
  };

  for (const w of levelWalls) {
    if (!doc.nodes[w.startNodeId] || !doc.nodes[w.endNodeId]) continue;
    wallByPair.set(pairKey(w.startNodeId, w.endNodeId), w.id);
    addEdge(w.startNodeId, w.endNodeId);
    addEdge(w.endNodeId, w.startNodeId);
  }

  // Sortăm vecinii fiecărui nod după unghiul polar (atan2) pentru parcurgerea fețelor planare minime
  for (const [uId, neighbors] of adj.entries()) {
    const u = doc.nodes[uId]!;
    neighbors.sort((aId, bId) => {
      const a = doc.nodes[aId]!;
      const b = doc.nodes[bId]!;
      return Math.atan2(a.y - u.y, a.x - u.x) - Math.atan2(b.y - u.y, b.x - u.x);
    });
  }

  const existingKeys = new Set(
    Object.values(doc.rooms)
      .filter((r) => r.levelId === targetLevel)
      .map((r) => canonicalLoopKey(r.nodeLoop)),
  );

  const visitedHalfEdges = new Set<string>();
  const foundKeys = new Set<string>();
  const results: DetectedRoomEnclosure[] = [];

  for (const [uStart, neighbors] of adj.entries()) {
    for (const vStart of neighbors) {
      const startKey = `${uStart}->${vStart}`;
      if (visitedHalfEdges.has(startKey)) continue;

      const cycle: string[] = [];
      let prev = uStart;
      let curr = vStart;
      let valid = true;
      const maxSteps = levelWalls.length * 2 + 2;

      for (let step = 0; step < maxSteps; step++) {
        const heKey = `${prev}->${curr}`;
        if (visitedHalfEdges.has(heKey)) {
          valid = prev === uStart && curr === vStart && cycle.length >= 3;
          break;
        }
        visitedHalfEdges.add(heKey);
        cycle.push(prev);

        const list = adj.get(curr);
        if (!list || list.length < 2) {
          valid = false;
          break;
        }
        const backIdx = list.indexOf(prev);
        if (backIdx < 0) {
          valid = false;
          break;
        }
        // Pasul anterior în ordinea sortată după unghi urmărește fața interioară (orar pe ecran, signedArea > 0)
        const nextNode = list[(backIdx - 1 + list.length) % list.length]!;
        prev = curr;
        curr = nextNode;

        if (prev === uStart && curr === vStart) {
          break;
        }
      }

      if (!valid || cycle.length < 3) continue;
      // Respingem fețele cu noduri repetate (pereți agățați în interior / punți)
      if (new Set(cycle).size !== cycle.length) continue;

      const pts: Pt[] = cycle.map((id) => {
        const n = doc.nodes[id]!;
        return { x: n.x, y: n.y };
      });
      const areaMm2 = signedArea(pts);
      // Doar fețele interioare (areaMm2 > 0) cu suprafață utilă >= 0.25 m²
      if (areaMm2 < 250_000) continue;

      const cKey = canonicalLoopKey(cycle);
      if (existingKeys.has(cKey) || foundKeys.has(cKey)) continue;
      foundKeys.add(cKey);

      const wallIds: string[] = [];
      let allWallsExist = true;
      for (let i = 0; i < cycle.length; i++) {
        const wId = wallByPair.get(pairKey(cycle[i]!, cycle[(i + 1) % cycle.length]!));
        if (!wId) {
          allWallsExist = false;
          break;
        }
        wallIds.push(wId);
      }
      if (!allWallsExist) continue;

      const cx = Math.round(pts.reduce((s, p) => s + p.x, 0) / pts.length);
      const cy = Math.round(pts.reduce((s, p) => s + p.y, 0) / pts.length);
      results.push({
        id: cKey,
        levelId: targetLevel,
        nodeLoop: cycle,
        wallIds,
        areaM2: Math.round((areaMm2 / 1_000_000) * 100) / 100,
        centroid: { x: cx, y: cy },
      });
    }
  }

  return results.sort((a, b) => b.areaM2 - a.areaM2);
}

/** Declară un contur închis existent de pereți ca o încăpere (`Room`) cu nume și tip (ex. Bucătărie, Baie, Living). */
export function declareRoomFromLoop(
  doc: ProjectDocument,
  input: DeclareRoomInput,
  genId: IdGenerator,
): Result<{ doc: ProjectDocument; roomId: string }> {
  const { levelId, type } = input;
  const name = input.name.trim();
  if (!name) return { ok: false, error: 'Introdu un nume pentru încăpere.' };
  if (!doc.levels[levelId]) return { ok: false, error: 'Nivelul selectat nu mai există.' };

  const loop = [...input.nodeLoop];
  if (loop.length < 3) {
    return { ok: false, error: 'O încăpere are nevoie de cel puțin 3 pereți uniți.' };
  }
  if (new Set(loop).size !== loop.length) {
    return { ok: false, error: 'Conturul pereților conține noduri duplicate.' };
  }

  const pts: Pt[] = [];
  for (const nid of loop) {
    const n = doc.nodes[nid];
    if (!n || n.levelId !== levelId) {
      return { ok: false, error: 'Unul dintre nodurile conturului nu mai există.' };
    }
    pts.push({ x: n.x, y: n.y });
  }

  const area = signedArea(pts);
  if (Math.abs(area) < 100_000) {
    return { ok: false, error: 'Aria conturului este prea mică pentru o încăpere.' };
  }
  // Normalizăm orientarea la orar pe ecran (signedArea > 0)
  const orderedLoop = area > 0 ? loop : [...loop].reverse();

  // Verificăm că există pereți între fiecare pereche consecutivă de noduri
  const wallPairs = new Set(
    Object.values(doc.walls)
      .filter((w) => w.levelId === levelId)
      .map((w) => pairKey(w.startNodeId, w.endNodeId)),
  );
  for (let i = 0; i < orderedLoop.length; i++) {
    const a = orderedLoop[i]!;
    const b = orderedLoop[(i + 1) % orderedLoop.length]!;
    if (!wallPairs.has(pairKey(a, b))) {
      return {
        ok: false,
        error: 'Conturul nu este complet închis: lipsește un perete între două colțuri.',
      };
    }
  }

  const key = canonicalLoopKey(orderedLoop);
  const alreadyExists = Object.values(doc.rooms).some(
    (r) => r.levelId === levelId && canonicalLoopKey(r.nodeLoop) === key,
  );
  if (alreadyExists) {
    return { ok: false, error: 'Acest contur de pereți este deja declarat ca încăpere.' };
  }

  const next = cloneDocument(doc);
  const roomId = freshId(genId, (c) => c in next.rooms);
  if (!roomId) return { ok: false, error: 'Nu s-a putut genera un identificator nou.' };

  next.rooms[roomId] = {
    id: roomId,
    levelId,
    name,
    type,
    nodeLoop: orderedLoop,
  };
  return { ok: true, value: { doc: next, roomId } };
}
