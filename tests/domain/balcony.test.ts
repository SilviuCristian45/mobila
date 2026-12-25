import { describe, expect, it } from 'vitest';
import {
  addCurvedBalcony,
  addOpening,
  addWall,
  analyzeGeometry,
  createEmptyProject,
  declareRoomFromLoop,
  detectUndeclaredRooms,
  glazeRoomExteriorWalls,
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
});
