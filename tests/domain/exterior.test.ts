import { describe, expect, it } from 'vitest';
import {
  addObject,
  analyzeGeometry,
  applyFinish,
  buildScene,
  computeBudget,
  createEmptyProject,
  defaultParams,
  exportProject,
  hasBlocking,
  importProject,
  isExteriorItem,
  suggestPlacement,
  updateObject,
  validatePlacement,
} from '@/domain';
import {
  buildMesh,
  buildParts,
  getBuiltinItem,
  isExteriorCategory,
  partsBounds,
  searchCatalog,
} from '@/catalog';
import { getBuiltinMaterial } from '@/materials';
import { studioProject } from '../reference/projects';

let seq = 0;
const genId = () => `ext-${++seq}`;

describe('Build Exterior — plasare, validare, scenă 3D și buget', () => {
  it('identifică corect itemii și categoriile de exterior', () => {
    for (const id of [
      'exterior.foundation',
      'exterior.fence-metal',
      'exterior.gate-auto',
      'exterior.parking-bay',
      'exterior.garage',
      'exterior.hall',
      'exterior.tree-deciduous',
      'exterior.car-sedan',
    ]) {
      const item = getBuiltinItem(id);
      expect(item, id).toBeDefined();
      expect(isExteriorItem(item), id).toBe(true);
      expect(isExteriorCategory(item!.category), id).toBe(true);
    }
    expect(isExteriorItem(getBuiltinItem('living.sofa-2'))).toBe(false);
    expect(isExteriorCategory('living')).toBe(false);
  });

  it('obiectele exterioare se plasează liber în afara camerelor și nu primesc eroare de cameră sau tavan', () => {
    const doc = studioProject();
    const geom = analyzeGeometry(doc);
    const hall = getBuiltinItem('exterior.hall')!;
    const place = suggestPlacement(doc, hall, hall.defaultSize, geom);
    const added = addObject(doc, hall, place, genId);
    expect(added.ok).toBe(true);
    if (!added.ok) return;

    const placedObj = added.value.doc.objects[added.value.objectId]!;
    const issues = validatePlacement(added.value.doc, analyzeGeometry(added.value.doc), placedObj);
    expect(hasBlocking(issues)).toBe(false);
    expect(issues.some((i) => i.code === 'outside-room')).toBe(false);
    expect(issues.some((i) => i.code === 'taller-than-ceiling')).toBe(false);
  });

  it('fundația plasată peste pereții casei produce cel mult avertisment (nu eroare blocantă)', () => {
    const doc = studioProject();
    const foundation = getBuiltinItem('exterior.foundation')!;
    const added = addObject(
      doc,
      foundation,
      { position: { x: 2000, y: 2000 }, rotationDeg: 0 },
      genId,
    );
    expect(added.ok).toBe(true);
    if (!added.ok) return;

    const placedObj = added.value.doc.objects[added.value.objectId]!;
    const issues = validatePlacement(added.value.doc, analyzeGeometry(added.value.doc), placedObj);
    expect(hasBlocking(issues)).toBe(false);
  });

  it('proiect exclusiv exterior (fără camere): construiește scena 3D și calculează bugetul', () => {
    let doc = createEmptyProject('p-ext', 'Curte și hală', '2026-11-27T10:00:00.000Z');
    for (const id of [
      'exterior.foundation',
      'exterior.fence-metal',
      'exterior.gate-auto',
      'exterior.parking-bay',
      'exterior.garage',
      'exterior.hall',
      'exterior.tree-deciduous',
      'exterior.car-suv',
    ]) {
      const item = getBuiltinItem(id)!;
      const place = suggestPlacement(doc, item);
      const r = addObject(doc, item, place, genId);
      expect(r.ok, id).toBe(true);
      if (r.ok) doc = r.value.doc;
    }

    const scene = buildScene(doc);
    expect(scene.boxes).toHaveLength(8);
    expect(scene.boxes.every((b) => b.recipe !== null)).toBe(true);

    const budget = computeBudget(doc);
    expect(budget.lines).toHaveLength(8);
    expect(budget.total.grossMinor).toBeGreaterThan(0);
  });

  it('materialele exterioare (gazon, asfalt, pavele) se aplică pe podea și intră în buget', () => {
    const doc = studioProject();
    const roomId = Object.keys(doc.rooms)[0]!;
    const grass = getBuiltinMaterial('mat.ext.grass')!;
    const r = applyFinish(doc, grass, { kind: 'roomFloor', roomId }, genId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    const budget = computeBudget(r.value.doc);
    expect(budget.lines.some((l) => l.key === 'finish:mat.ext.grass')).toBe(true);
  });

  it('biblioteca extinsă de uși, geamuri și acoperișuri are cel puțin 4 variații distincte per categorie cu materiale realiste', () => {
    const doors = ['door.modern', 'door.double-entrance', 'door.patio', 'door.rustic'];
    const windows = [
      'window.double',
      'window.panoramic',
      'window.arched',
      'window.bay',
      'window.attic',
    ];
    const roofs = ['roof.gable', 'roof.hip', 'roof.flat', 'roof.shed'];

    expect(searchCatalog('', 'exterior-usi').length).toBeGreaterThanOrEqual(4);
    expect(searchCatalog('', 'exterior-ferestre').length).toBeGreaterThanOrEqual(4);
    expect(searchCatalog('', 'exterior-acoperisuri').length).toBeGreaterThanOrEqual(4);

    // Uși: materiale distincte (metal, lemn, sticlă semi-transparentă unde e cazul) + pivot consistent
    for (const id of doors) {
      const item = getBuiltinItem(id)!;
      expect(item, id).toBeDefined();
      expect(item.category).toBe('exterior-usi');
      const dims: [number, number, number] = [
        item.defaultSize.widthMm / 1000,
        item.defaultSize.heightMm / 1000,
        item.defaultSize.depthMm / 1000,
      ];
      const { parts, placeholder } = buildParts(item.recipe, dims, defaultParams(item));
      expect(placeholder, id).toBe(false);
      const b = partsBounds(parts)!;
      expect(b.min[1], id).toBeCloseTo(0, 6);
      expect((b.min[0] + b.max[0]) / 2, id).toBeCloseTo(0, 6);
      expect((b.min[2] + b.max[2]) / 2, id).toBeCloseTo(0, 6);
      const mesh = buildMesh(parts, item.defaultColorHex ?? '#888888');
      expect(mesh.groups.length, id).toBeGreaterThanOrEqual(2);
      if (id === 'door.double-entrance' || id === 'door.patio') {
        expect(
          mesh.groups.some((g) => g.opacity < 1),
          `${id} glass opacity`,
        ).toBe(true);
      }
      if (id === 'door.rustic') {
        expect(
          parts.some((p) => p.color === 'wood'),
          'door.rustic wood',
        ).toBe(true);
      }
    }

    // Geamuri: toate conțin sticlă semi-transparentă și mai multe grupe de materiale
    for (const id of windows) {
      const item = getBuiltinItem(id)!;
      expect(item, id).toBeDefined();
      expect(item.category).toBe('exterior-ferestre');
      const dims: [number, number, number] = [
        item.defaultSize.widthMm / 1000,
        item.defaultSize.heightMm / 1000,
        item.defaultSize.depthMm / 1000,
      ];
      const { parts } = buildParts(item.recipe, dims, defaultParams(item));
      const mesh = buildMesh(parts, item.defaultColorHex ?? '#ece9e2');
      expect(
        mesh.groups.some((g) => g.opacity < 1),
        `${id} semi-transparent glass`,
      ).toBe(true);
      expect(mesh.groups.length, id).toBeGreaterThanOrEqual(2);
    }

    // Acoperișuri: țiglă/tablă + lemn + metal, acoperind exact cutia locală
    for (const id of roofs) {
      const item = getBuiltinItem(id)!;
      expect(item, id).toBeDefined();
      expect(item.category).toBe('exterior-acoperisuri');
      const dims: [number, number, number] = [
        item.defaultSize.widthMm / 1000,
        item.defaultSize.heightMm / 1000,
        item.defaultSize.depthMm / 1000,
      ];
      const { parts } = buildParts(item.recipe, dims, defaultParams(item));
      const mesh = buildMesh(parts, item.defaultColorHex ?? '#8c3b2e');
      expect(mesh.groups.length, id).toBeGreaterThanOrEqual(2);
      expect(
        parts.some((p) => p.color === 'metal'),
        `${id} metal`,
      ).toBe(true);
      if (id !== 'roof.flat') {
        expect(
          parts.some((p) => p.color === 'wood'),
          `${id} wood soffit`,
        ).toBe(true);
        expect(
          parts.some((p) => p.color === 'tile' || p.color === 'sheet'),
          `${id} roof covering`,
        ).toBe(true);
      }
    }
  });

  it('modelele noi suportă plasare, rotire, redimensionare, parametri și salvare/încărcare (round-trip JSON)', () => {
    let doc = createEmptyProject('p-arch', 'Casă modernă', '2026-12-01T10:00:00.000Z');
    const sampleIds = [
      'door.modern',
      'door.double-entrance',
      'door.patio',
      'door.rustic',
      'window.double',
      'window.panoramic',
      'window.arched',
      'window.bay',
      'window.attic',
      'roof.gable',
      'roof.hip',
      'roof.flat',
      'roof.shed',
    ];
    const placedIds: string[] = [];

    for (const [idx, id] of sampleIds.entries()) {
      const item = getBuiltinItem(id)!;
      const r = addObject(
        doc,
        item,
        { position: { x: idx * 2500, y: 1000 }, rotationDeg: (idx * 90) % 360 },
        genId,
      );
      expect(r.ok, id).toBe(true);
      if (!r.ok) return;
      doc = r.value.doc;
      placedIds.push(r.value.objectId);
    }

    // Rotire și redimensionare pe un model nou (window.arched)
    const archedId = placedIds[sampleIds.indexOf('window.arched')]!;
    const resized = updateObject(doc, archedId, {
      rotationDeg: 180,
      size: { widthMm: 1400, depthMm: 180, heightMm: 2100 },
      params: { panes: 2, grille: true, keystone: false, sill: true },
    });
    expect(resized.ok).toBe(true);
    if (!resized.ok) return;
    doc = resized.value;

    // Salvare / încărcare JSON fără pierdere de date
    const raw = exportProject(doc, {
      exportedAt: '2026-12-01T10:05:00.000Z',
      appVersion: 'test',
    });
    const loaded = importProject(raw);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(Object.keys(loaded.doc.objects)).toHaveLength(sampleIds.length);
    expect(loaded.doc.objects[archedId]?.size).toEqual({
      widthMm: 1400,
      depthMm: 180,
      heightMm: 2100,
    });
    expect(loaded.doc.objects[archedId]?.rotationDeg).toBe(180);
    expect(buildScene(loaded.doc).boxes).toHaveLength(sampleIds.length);
  });
});
