import { describe, expect, it } from 'vitest';
import {
  addObject,
  analyzeGeometry,
  buildScene,
  computeBudget,
  defaultParams,
  exportProject,
  hasBlocking,
  importProject,
  isExteriorItem,
  suggestPlacement,
  updateObject,
  validatePlacement,
} from '@/domain';
import { buildMesh, buildParts, getBuiltinItem, partsBounds, searchCatalog } from '@/catalog';
import { studioProject } from '../reference/projects';

let seq = 0;
const genId = () => `mep-${++seq}`;

describe('Instalații ale casei (MEP): electrice, termice, HVAC, sanitare și exterior/energie', () => {
  it('toate cele 5 categorii de instalații au modele distincte cu geometrie validă și materiale PBR', () => {
    const categories = [
      'instalatii-electrice',
      'instalatii-termice',
      'instalatii-climatizare',
      'instalatii-sanitare',
      'exterior-instalatii',
    ];
    for (const cat of categories) {
      const list = searchCatalog('', cat);
      expect(list.length, cat).toBeGreaterThanOrEqual(4);
      for (const item of list) {
        const dims: [number, number, number] = [
          item.defaultSize.widthMm / 1000,
          item.defaultSize.heightMm / 1000,
          item.defaultSize.depthMm / 1000,
        ];
        const { parts, placeholder } = buildParts(item.recipe, dims, defaultParams(item));
        expect(placeholder, item.id).toBe(false);
        const b = partsBounds(parts)!;
        expect(b.min[1], item.id).toBeCloseTo(0, 6);
        expect(b.max[1], item.id).toBeCloseTo(dims[1], 6);
        const mesh = buildMesh(parts, item.defaultColorHex ?? '#cccccc');
        expect(mesh.triangles, item.id).toBeGreaterThan(10);
        expect(mesh.groups.length, item.id).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('echipamentele interioare pe perete (priză, tablou, calorifer, centrală, AC intern) se lipesc de pereți, iar cele de tavan stau la cota tavanului', () => {
    let doc = studioProject();
    doc = {
      ...doc,
      objects: {},
      catalogSnapshot: { ...doc.catalogSnapshot, items: {} },
      budget: { overrides: {}, manualLines: {} },
    };

    const wallItems = [
      'elec.panel',
      'elec.outlet',
      'heat.radiator',
      'heat.boiler',
      'hvac.ac-indoor',
    ];
    for (const id of wallItems) {
      const item = getBuiltinItem(id)!;
      expect(isExteriorItem(item), id).toBe(false);
      const geom = analyzeGeometry(doc);
      const place = suggestPlacement(doc, item, item.defaultSize, geom);
      const r = addObject(doc, item, place, genId);
      expect(r.ok, id).toBe(true);
      if (!r.ok) return;
      doc = r.value.doc;
      const placed = doc.objects[r.value.objectId]!;
      expect(placed.elevationMm, id).toBe(item.defaultElevationMm);
      expect(placed.wallId, id).toBeDefined();
      expect(hasBlocking(validatePlacement(doc, analyzeGeometry(doc), placed)), id).toBe(false);
    }

    // Echipamente de tavan (spot LED, senzor fum, casetă AC)
    const ceilingItems = ['elec.ceiling-spot', 'elec.smoke-detector', 'hvac.ac-cassette'];
    const levelCeiling = Object.values(doc.levels)[0]!.ceilingHeightMm;
    for (const id of ceilingItems) {
      const item = getBuiltinItem(id)!;
      const geom = analyzeGeometry(doc);
      const place = suggestPlacement(doc, item, item.defaultSize, geom);
      const r = addObject(doc, item, place, genId);
      expect(r.ok, id).toBe(true);
      if (!r.ok) return;
      doc = r.value.doc;
      const placed = doc.objects[r.value.objectId]!;
      expect(placed.elevationMm, id).toBe(levelCeiling - item.defaultSize.heightMm);
    }

    expect(buildScene(doc).boxes).toHaveLength(wallItems.length + ceilingItems.length);
    const budget = computeBudget(doc);
    expect(budget.total.grossMinor).toBeGreaterThan(0);
  });

  it('echipamentele exterioare (AC extern, pompă căldură, panouri PV, Wallbox EV, cutie branșament) se plasează liber, se redimensionează și trec round-trip JSON', () => {
    let doc = studioProject();
    doc = {
      ...doc,
      objects: {},
      catalogSnapshot: { ...doc.catalogSnapshot, items: {} },
      budget: { overrides: {}, manualLines: {} },
    };

    const outdoorIds = [
      'extmep.ac-outdoor',
      'extmep.heat-pump',
      'extmep.solar-panel',
      'extmep.ev-charger',
      'extmep.meter-box',
    ];
    const placedIds: string[] = [];

    for (const [i, id] of outdoorIds.entries()) {
      const item = getBuiltinItem(id)!;
      expect(isExteriorItem(item), id).toBe(true);
      const r = addObject(
        doc,
        item,
        { position: { x: 8000 + i * 2000, y: 2000 }, rotationDeg: (i * 90) % 360 },
        genId,
      );
      expect(r.ok, id).toBe(true);
      if (!r.ok) return;
      doc = r.value.doc;
      placedIds.push(r.value.objectId);
      const placed = doc.objects[r.value.objectId]!;
      expect(hasBlocking(validatePlacement(doc, analyzeGeometry(doc), placed)), id).toBe(false);
    }

    // Redimensionare + schimbare parametri pe panouri fotovoltaice
    const pvId = placedIds[outdoorIds.indexOf('extmep.solar-panel')]!;
    const updated = updateObject(doc, pvId, {
      size: { widthMm: 5000, depthMm: 1800, heightMm: 420 },
      params: { panels: 5, tilted: false },
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    doc = updated.value;

    const raw = exportProject(doc, {
      exportedAt: '2026-12-01T17:35:00.000Z',
      appVersion: 'test',
    });
    const loaded = importProject(raw);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(Object.keys(loaded.doc.objects)).toHaveLength(outdoorIds.length);
    expect(loaded.doc.objects[pvId]?.params).toMatchObject({ panels: 5, tilted: false });
  });
});
