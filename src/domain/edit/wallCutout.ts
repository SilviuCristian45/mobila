// Decupare automată a golului în perete pentru ușile și ferestrele 3D plasate pe / lângă un perete.
import { cloneDocument } from '../factory';
import { analyzeGeometry, dot, openingRange, sub } from '../geometry';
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

export function openingKindForCatalogItem(
  item: { id: string; category: string } | undefined,
): 'door' | 'window' | null {
  if (!item) return null;
  if (item.category === 'exterior-usi' || item.id.startsWith('door.')) return 'door';
  if (item.category === 'exterior-ferestre' || item.id.startsWith('window.')) return 'window';
  return null;
}

/**
 * Găsește cel mai apropiat perete de pe același nivel cu ușa/fereastra 3D `objectId`, aliniază obiectul pe axa
 * peretelui și decupează (sau actualizează) golul (`Opening`) corespunzător astfel încât geamurile semi-transparente
 * și tocurile 3D să lase lumina să treacă prin perete.
 */
export function cutWallOpeningForObject(
  doc: ProjectDocument,
  objectId: string,
  genId: IdGenerator,
): Result<{ doc: ProjectDocument; openingId: string; wallId: string }> {
  const obj = doc.objects[objectId];
  if (!obj) return { ok: false, error: 'Obiectul nu mai există.' };
  const item = doc.catalogSnapshot.items[obj.catalogItemId];
  const kind = openingKindForCatalogItem(item);
  if (!kind) {
    return {
      ok: false,
      error: 'Decuparea automată în perete este disponibilă doar pentru uși și ferestre 3D.',
    };
  }

  const geom = analyzeGeometry(doc);
  let best: {
    wallId: string;
    s: number;
    perp: number;
  } | null = null;

  for (const w of Object.values(doc.walls)) {
    if (w.levelId !== obj.levelId) continue;
    const fp = geom.footprints.get(w.id);
    if (!fp) continue;
    const rel = sub(obj.position, fp.frame.start);
    const s = dot(rel, fp.frame.d);
    const perp = Math.abs(dot(rel, fp.frame.nL));
    const maxPerp = w.thicknessMm / 2 + Math.max(obj.size.depthMm / 2, 220) + 350;
    if (perp > maxPerp) continue;
    if (s < -150 || s > fp.frame.length + 150) continue;
    if (!best || perp < best.perp) {
      best = { wallId: w.id, s, perp };
    }
  }

  if (!best) {
    return {
      ok: false,
      error: 'Apropie ușa sau fereastra de un perete de pe același nivel pentru a decupa golul.',
    };
  }

  const wall = doc.walls[best.wallId]!;
  const fp = geom.footprints.get(wall.id)!;
  const { lo, hi } = openingRange(fp, doc.settings.openingEdgeMarginMm);
  const avail = Math.floor(hi - lo);
  if (avail < 200) {
    return { ok: false, error: 'Peretele este prea scurt pentru a decupa un gol.' };
  }

  const widthMm = Math.max(200, Math.min(Math.round(obj.size.widthMm), avail));
  const minOff = Math.ceil(lo + widthMm / 2);
  const maxOff = Math.floor(hi - widthMm / 2);
  if (minOff > maxOff) {
    return { ok: false, error: 'Peretele este prea scurt pentru lățimea acestui obiect.' };
  }
  const offsetMm = Math.max(minOff, Math.min(maxOff, Math.round(best.s)));

  const sillHeightMm =
    kind === 'door' ? 0 : Math.max(0, Math.min(wall.heightMm - 200, Math.round(obj.elevationMm)));
  const heightMm = Math.max(
    200,
    Math.min(Math.round(obj.size.heightMm), wall.heightMm - sillHeightMm),
  );

  const gap = doc.settings.openingGapMm;
  const wallOpenings = Object.values(doc.openings).filter((o) => o.wallId === wall.id);
  const overlapping = wallOpenings.filter(
    (o) => Math.abs(o.offsetMm - offsetMm) < (o.widthMm + widthMm) / 2 + gap,
  );

  // Dacă există deja un singur gol exact sub obiect (ex. redimensionare sau re-decupare), îl actualizăm.
  let reuseId: string | null = null;
  if (overlapping.length === 1 && overlapping[0]!.type === kind) {
    reuseId = overlapping[0]!.id;
  } else if (overlapping.length > 0) {
    return {
      ok: false,
      error: 'Există deja un alt gol care se suprapune în această zonă a peretelui.',
    };
  }

  const next = cloneDocument(doc);
  const openingId = reuseId ?? freshId(genId, (c) => c in next.openings);
  if (!openingId) return { ok: false, error: 'Nu s-a putut genera un identificator nou.' };

  const opening: Opening = {
    id: openingId,
    wallId: wall.id,
    type: kind,
    offsetMm,
    widthMm,
    heightMm,
    sillHeightMm,
    catalogItemId: obj.catalogItemId,
    ...(kind === 'door' ? { swing: { hinge: 'start' as const, side: 'left' as const } } : {}),
  };
  next.openings[openingId] = opening;

  // Aliniază obiectul 3D exact pe centrul golului din perete pentru suprapunere perfectă 2D/3D.
  const cx = Math.round(fp.frame.start.x + fp.frame.d.x * offsetMm);
  const cy = Math.round(fp.frame.start.y + fp.frame.d.y * offsetMm);
  const wallAngleDeg =
    ((Math.round((Math.atan2(fp.frame.d.y, fp.frame.d.x) * 180) / Math.PI) % 360) + 360) % 360;
  next.objects[objectId] = {
    ...obj,
    position: { x: cx, y: cy },
    rotationDeg: wallAngleDeg,
    elevationMm: kind === 'door' ? 0 : sillHeightMm,
  };

  return { ok: true, value: { doc: next, openingId, wallId: wall.id } };
}
