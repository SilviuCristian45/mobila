import { describe, expect, it } from 'vitest';
import {
  OPEN_BALCONY_RAILING_MM,
  addCurvedBalcony,
  addOpening,
  addRectBalcony,
  addWall,
  analyzeGeometry,
  clearRoomExteriorWindows,
  createEmptyProject,
  declareRoomFromLoop,
  detectUndeclaredRooms,
  glazeRoomExteriorWalls,
  moveNode,
  scaleRoomToSize,
  setRoomEnclosedBalcony,
  setRoomOpenBalcony,
} from '@/domain';

function makeGen() {
  let i = 1;
  return () => `id-${i++}`;
}

describe('balcon rotund & ferestre auto-fit pe segmente scurte', () => {
  it('adaptează automat lățimea ferestrei pe un perete scurt de 60 cm fără să depășească colțurile', () => {
    const gen = makeGen();
    let doc = createEmptyProject('p1', 'Perete Scurt', '2026-01-01T00:00:00Z');
    const w = addWall(doc, { x: 0, y: 0 }, { x: 600, y: 0 }, gen);
    expect(w.ok).toBe(true);
    if (!w.ok) return;
    doc = w.value.doc;

    const op = addOpening(doc, w.value.wallId, 'window', gen);
    expect(op.ok).toBe(true);
    if (!op.ok) return;

    const win = op.value.doc.openings[op.value.openingId]!;
    expect(win.widthMm).toBeGreaterThanOrEqual(250);
    expect(win.widthMm).toBeLessThan(600);
    expect(analyzeGeometry(op.value.doc).issues).toHaveLength(0);
  });

  it('generează un balcon rotund gata închis cu geamuri panoramice pe tot arcul', () => {
    const gen = makeGen();
    const doc = createEmptyProject('p2', 'Balcon Rotund', '2026-01-01T00:00:00Z');
    const res = addCurvedBalcony(
      doc,
      { x: 0, y: 0, widthMm: 3200, depthMm: 1500, arcSegments: 5, withWindows: true },
      gen,
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const next = res.value.doc;
    expect(next.rooms[res.value.roomId]?.name).toBe('Balcon rotund');
    expect(Object.keys(next.openings).length).toBeGreaterThanOrEqual(5);
    const geom = analyzeGeometry(next);
    expect(geom.issues).toHaveLength(0);
    expect(geom.rooms.has(res.value.roomId)).toBe(true);
  });

  it('închide automat cu geamuri pereții exteriori ai unui balcon poligonal desenat manual', () => {
    const gen = makeGen();
    let doc = createEmptyProject('p3', 'Balcon Manual', '2026-01-01T00:00:00Z');
    const pts = [
      { x: 0, y: 0 },
      { x: 930, y: 0 },
      { x: 1280, y: 500 },
      { x: 1450, y: 1100 },
      { x: 1450, y: 2080 },
      { x: 1200, y: 2650 },
      { x: 800, y: 3000 },
      { x: 0, y: 3000 },
    ];
    for (let i = 0; i < pts.length; i++) {
      const r = addWall(doc, pts[i]!, pts[(i + 1) % pts.length]!, gen);
      expect(r.ok).toBe(true);
      if (r.ok) doc = r.value.doc;
    }
    const enc = detectUndeclaredRooms(doc)[0]!;
    expect(enc).toBeDefined();
    const roomRes = declareRoomFromLoop(
      doc,
      { levelId: enc.levelId, nodeLoop: enc.nodeLoop, name: 'Balcon', type: 'other' },
      gen,
    );
    expect(roomRes.ok).toBe(true);
    if (!roomRes.ok) return;

    const glazed = glazeRoomExteriorWalls(roomRes.value.doc, roomRes.value.roomId, gen);
    expect(glazed.ok).toBe(true);
    if (!glazed.ok) return;

    expect(glazed.value.addedCount).toBeGreaterThanOrEqual(6);
    expect(analyzeGeometry(glazed.value.doc).issues).toHaveLength(0);
  });

  it('redimensionează un balcon rotund împreună cu ferestrele și suportă comutarea Deschis ↔ Închis + Balcon dreptunghiular', () => {
    const gen = makeGen();
    const doc = createEmptyProject('p4', 'Balcon Complet', '2026-01-01T00:00:00Z');
    const curved = addCurvedBalcony(
      doc,
      { x: 0, y: 0, widthMm: 3200, depthMm: 1500, arcSegments: 5, withWindows: true },
      gen,
    );
    expect(curved.ok).toBe(true);
    if (!curved.ok) return;

    // 1. Redimensionare numerică 4000 × 1800 mm
    const scaled = scaleRoomToSize(curved.value.doc, curved.value.roomId, 4000, 1800);
    expect(scaled.ok).toBe(true);
    if (!scaled.ok) return;
    expect(analyzeGeometry(scaled.value).issues).toHaveLength(0);

    // 2. Comutare în balcon deschis (balustradă 1050 mm, 0 ferestre)
    const opened = setRoomOpenBalcony(scaled.value, curved.value.roomId);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(Object.keys(opened.value.openings)).toHaveLength(0);
    expect(
      Object.values(opened.value.walls).every((w) => w.heightMm === OPEN_BALCONY_RAILING_MM),
    ).toBe(true);

    // 3. Re-închidere cu geamuri (ridică pereții + pune ferestre la loc)
    const enclosed = setRoomEnclosedBalcony(opened.value, curved.value.roomId, gen);
    expect(enclosed.ok).toBe(true);
    if (!enclosed.ok) return;
    expect(enclosed.value.addedCount).toBeGreaterThanOrEqual(5);

    // 4. Șterge toate geamurile (pereții rămân înalți)
    const cleared = clearRoomExteriorWindows(enclosed.value.doc, curved.value.roomId);
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(Object.keys(cleared.value.doc.openings)).toHaveLength(0);

    // 5. Balcon dreptunghiular deschis & închis
    const rectClosed = addRectBalcony(
      doc,
      { x: 0, y: 0, widthMm: 3200, depthMm: 1200, openBalcony: false },
      gen,
    );
    expect(rectClosed.ok).toBe(true);
    if (rectClosed.ok) {
      expect(Object.keys(rectClosed.value.doc.openings)).toHaveLength(3);
      expect(analyzeGeometry(rectClosed.value.doc).issues).toHaveLength(0);
    }
    const rectOpen = addRectBalcony(
      doc,
      { x: 0, y: 0, widthMm: 3200, depthMm: 1200, openBalcony: true },
      gen,
    );
    expect(rectOpen.ok).toBe(true);
    if (rectOpen.ok) {
      expect(Object.keys(rectOpen.value.doc.openings)).toHaveLength(0);
      expect(analyzeGeometry(rectOpen.value.doc).issues).toHaveLength(0);
    }
  });

  it('unește (weld) două noduri când tragi un colț peste altul și adaptează automat geamurile vecine fără eroare', () => {
    const gen = makeGen();
    let doc = createEmptyProject('p5', 'Weld Balcon', '2026-01-01T00:00:00Z');
    const w1 = addWall(doc, { x: 0, y: 0 }, { x: 1000, y: 0 }, gen);
    if (!w1.ok) throw new Error('w1');
    doc = w1.value.doc;
    const w2 = addWall(doc, { x: 1100, y: 100 }, { x: 1400, y: 800 }, gen);
    if (!w2.ok) throw new Error('w2');
    doc = w2.value.doc;
    const op = addOpening(doc, w2.value.wallId, 'window', gen);
    if (!op.ok) throw new Error('op');
    doc = op.value.doc;

    // Găsim nodul liber (1100, 100) și îl tragem exact peste (1000, 0)
    const looseNode = Object.values(doc.nodes).find((n) => n.x === 1100 && n.y === 100)!;
    const merged = moveNode(doc, looseNode.id, { x: 1000, y: 0 });
    expect(merged.ok).toBe(true);
    if (!merged.ok) return;

    expect(Object.keys(merged.value.nodes)).toHaveLength(3);
    expect(analyzeGeometry(merged.value).issues).toHaveLength(0);
  });
});
