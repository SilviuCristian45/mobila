import { describe, expect, it } from 'vitest';
import {
  addWall,
  analyzeGeometry,
  createEmptyProject,
  declareRoomFromLoop,
  detectUndeclaredRooms,
} from '@/domain';

function makeGen() {
  let i = 1;
  return () => `id-${i++}`;
}

describe('detectUndeclaredRooms & declareRoomFromLoop', () => {
  it('detectează automat un dreptunghi închis din 4 pereți și permite declararea ca Bucătărie', () => {
    const gen = makeGen();
    let doc = createEmptyProject('p1', 'Test Pereți', '2026-01-01T00:00:00Z');

    const w1 = addWall(doc, { x: 0, y: 0 }, { x: 4000, y: 0 }, gen);
    expect(w1.ok).toBe(true);
    if (w1.ok) doc = w1.value.doc;

    const w2 = addWall(doc, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, gen);
    expect(w2.ok).toBe(true);
    if (w2.ok) doc = w2.value.doc;

    const w3 = addWall(doc, { x: 4000, y: 3000 }, { x: 0, y: 3000 }, gen);
    expect(w3.ok).toBe(true);
    if (w3.ok) doc = w3.value.doc;

    // Încă deschis: 0 contururi
    expect(detectUndeclaredRooms(doc)).toHaveLength(0);

    // Închidem al 4-lea perete
    const w4 = addWall(doc, { x: 0, y: 3000 }, { x: 0, y: 0 }, gen);
    expect(w4.ok).toBe(true);
    if (w4.ok) doc = w4.value.doc;

    const detected = detectUndeclaredRooms(doc);
    expect(detected).toHaveLength(1);
    expect(detected[0]!.areaM2).toBeCloseTo(12, 1);
    expect(detected[0]!.wallIds).toHaveLength(4);

    // Declarăm conturul ca Bucătărie
    const declared = declareRoomFromLoop(
      doc,
      {
        levelId: detected[0]!.levelId,
        nodeLoop: detected[0]!.nodeLoop,
        name: 'Bucătărie',
        type: 'kitchen',
      },
      gen,
    );
    expect(declared.ok).toBe(true);
    if (!declared.ok) return;

    const nextDoc = declared.value.doc;
    expect(nextDoc.rooms[declared.value.roomId]?.name).toBe('Bucătărie');
    expect(nextDoc.rooms[declared.value.roomId]?.type).toBe('kitchen');
    // Geometria recunoaște noua cameră
    const geom = analyzeGeometry(nextDoc);
    expect(geom.rooms.has(declared.value.roomId)).toBe(true);
    // Nu mai apare ca nedeclarată
    expect(detectUndeclaredRooms(nextDoc)).toHaveLength(0);
  });

  it('detectează 2 camere separate când un contur mare este împărțit cu un perete despărțitor', () => {
    const gen = makeGen();
    let doc = createEmptyProject('p2', 'Două Camere', '2026-01-01T00:00:00Z');
    const walls: Array<[{ x: number; y: number }, { x: number; y: number }]> = [
      [
        { x: 0, y: 0 },
        { x: 3000, y: 0 },
      ],
      [
        { x: 3000, y: 0 },
        { x: 6000, y: 0 },
      ],
      [
        { x: 6000, y: 0 },
        { x: 6000, y: 4000 },
      ],
      [
        { x: 6000, y: 4000 },
        { x: 3000, y: 4000 },
      ],
      [
        { x: 3000, y: 4000 },
        { x: 0, y: 4000 },
      ],
      [
        { x: 0, y: 4000 },
        { x: 0, y: 0 },
      ],
      // Perete despărțitor la mijloc
      [
        { x: 3000, y: 0 },
        { x: 3000, y: 4000 },
      ],
    ];
    for (const [a, b] of walls) {
      const r = addWall(doc, a, b, gen);
      expect(r.ok).toBe(true);
      if (r.ok) doc = r.value.doc;
    }

    const detected = detectUndeclaredRooms(doc);
    expect(detected).toHaveLength(2);
    expect(detected[0]!.areaM2).toBeCloseTo(12, 1);
    expect(detected[1]!.areaM2).toBeCloseTo(12, 1);
  });
});
