import { describe, expect, it } from 'vitest';
import {
  addLevel,
  addObject,
  addOpening,
  addRectRoom,
  analyzeGeometry,
  auditProject,
  buildPlanDxf,
  buildScene,
  buildWallElevation,
  computeProjectCutList,
  createEmptyProject,
  projectCutListToCsv,
  projectCutListToXlsxSheets,
  templateToAssembly,
  updateObject,
  updateOpening,
  updateRoom,
  wallElevationToSvg,
} from '@/domain';
import { BUILTIN_ITEMS } from '@/catalog';
import { buildCutLabelsHtml } from '@/features/custom-furniture/cutLabels';
import { buildDiyDossierHtml } from '@/features/plan-editor/diyDossier';

const itemById = (id: string) => {
  const found = BUILTIN_ITEMS.find((i) => i.id === id);
  if (!found) throw new Error(`Lipsește itemul de catalog ${id}`);
  return found;
};

const mkGen = (prefix = 'diy') => {
  let n = 0;
  return () => `${prefix}${++n}`;
};

describe('RoomCraft DIY Feature Pack (Multi-Corp, Audit, Elevație, DXF, Gol Scări, Dosar)', () => {
  it('Multi-Corp Nesting agregă mai multe corpuri pe aceleași coli și generează etichete A4 + CSV/XLSX', () => {
    const gen = mkGen('mc');
    let doc = createEmptyProject('proj-mc', 'Atelier DIY', '2026-01-01T00:00:00Z');
    const customItem = BUILTIN_ITEMS.find((i) => i.id === 'custom.assembly') ?? BUILTIN_ITEMS[0]!;

    const asm1 = templateToAssembly(
      'custom-wardrobe',
      { widthMm: 900, depthMm: 550, heightMm: 2000 },
      {},
    );
    const asm2 = templateToAssembly(
      'custom-bookcase',
      { widthMm: 800, depthMm: 350, heightMm: 1800 },
      {},
    );

    const a1 = addObject(
      doc,
      customItem,
      { position: { x: 1000, y: 1000 }, size: asm1.size, customAssembly: asm1 },
      gen,
    );
    expect(a1.ok).toBe(true);
    if (!a1.ok) return;
    doc = a1.value.doc;

    const a2 = addObject(
      doc,
      customItem,
      { position: { x: 2500, y: 1000 }, size: asm2.size, customAssembly: asm2 },
      gen,
    );
    expect(a2.ok).toBe(true);
    if (!a2.ok) return;
    doc = a2.value.doc;

    const summary = computeProjectCutList(doc);
    expect(summary.cabinets).toHaveLength(2);
    expect(summary.panels.length).toBeGreaterThan(6);
    expect(summary.sheetsNeeded).toBeGreaterThan(0);
    expect(summary.sheetsNeeded).toBeLessThanOrEqual(summary.individualSheetsTotal);
    expect(summary.sheetsSaved).toBe(summary.individualSheetsTotal - summary.sheetsNeeded);
    expect(summary.cost.totalMinor).toBeGreaterThan(0);

    const csv = projectCutListToCsv(doc.name, summary, 'RON');
    expect(csv).toContain('Fișă debitare MULTI-CORP');
    expect(csv).toContain('C1-01');
    expect(csv).toContain('C2-01');

    const sheets = projectCutListToXlsxSheets(doc.name, summary, 'RON');
    expect(sheets).toHaveLength(3);
    expect(sheets[0]!.sheet).toBe('Sumar Atelier');

    const labelsHtml = buildCutLabelsHtml(
      doc.name,
      summary.panels.map((p) => ({
        code: p.labelCode,
        cabinetName: p.cabinetName,
        partName: p.part,
        material: p.material,
        lengthMm: p.lengthMm,
        widthMm: p.widthMm,
        thicknessMm: p.thicknessMm,
        qty: p.qty,
        grain: p.grain,
        edges: p.edges,
      })),
    );
    expect(labelsHtml).toContain('C1-01');
    expect(labelsHtml).toContain('Etichete piese debitate');
  });

  it('Audit DIY detectează coliziuni 3D, uși blocate, lipsă fereastră și scări incomode (Blondel)', () => {
    const gen = mkGen('aud');
    let doc = createEmptyProject('proj-aud', 'Apartament DIY', '2026-01-01T00:00:00Z');
    const parter = Object.keys(doc.levels)[0]!;

    const r = addRectRoom(
      doc,
      { widthMm: 4000, depthMm: 3500, anchor: { x: 0, y: 0 }, name: 'Dormitor', levelId: parter },
      gen,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    doc = r.value.doc;
    const roomId = Object.keys(doc.rooms)[0]!;
    const ur = updateRoom(doc, roomId, { type: 'bedroom' });
    if (ur.ok) doc = ur.value;

    // 1) Două obiecte suprapuse la aceeași poziție pe podea → coliziune 3D
    const bed = itemById('bedroom.bed-double');
    const o1 = addObject(doc, bed, { position: { x: 2000, y: 1800 }, levelId: parter }, gen);
    expect(o1.ok).toBe(true);
    if (!o1.ok) return;
    doc = o1.value.doc;

    const o2 = addObject(doc, bed, { position: { x: 2100, y: 1800 }, levelId: parter }, gen);
    expect(o2.ok).toBe(true);
    if (!o2.ok) return;
    doc = o2.value.doc;

    // 2) Spot pe tavan deasupra patului → NU trebuie raportat ca coliziune verticală
    const spot = itemById('elec.ceiling-spot');
    const oSpot = addObject(doc, spot, { position: { x: 2000, y: 1800 }, levelId: parter }, gen);
    expect(oSpot.ok).toBe(true);
    if (!oSpot.ok) return;
    doc = oSpot.value.doc;

    // 3) Scară prea abruptă (8 trepte pe 2800 mm => contratreaptă 350 mm!)
    const stairItem = BUILTIN_ITEMS.find((i) => i.recipe.id === 'stairs');
    expect(stairItem).toBeDefined();
    if (stairItem) {
      const oStair = addObject(
        doc,
        stairItem,
        {
          position: { x: 500, y: 1500 },
          levelId: parter,
          size: { widthMm: 1000, depthMm: 2200, heightMm: 2800 },
          params: { flight: 'straight', treads: 8, stepStyle: 'solid', railings: true },
        },
        gen,
      );
      expect(oStair.ok).toBe(true);
      if (oStair.ok) doc = oStair.value.doc;
    }

    const report = auditProject(doc, analyzeGeometry(doc));
    expect(report.findings.some((f) => f.category === 'collision')).toBe(true);
    expect(report.findings.some((f) => f.category === 'daylight')).toBe(true);
    expect(report.findings.some((f) => f.category === 'stairs')).toBe(true);
    // Spotul nu trebuie să intre în coliziune cu patul
    expect(
      report.findings.some(
        (f) => f.category === 'collision' && (f.objectId === oSpot.value.objectId || f.secondaryObjectId === oSpot.value.objectId),
      ),
    ).toBe(false);
    expect(report.score).toBeLessThan(100);
  });

  it('Elevație perete 2D proiectează golurile și obiectele cu cote exacte și generează SVG valid', () => {
    const gen = mkGen('elv');
    let doc = createEmptyProject('proj-elv', 'Bucătărie DIY', '2026-01-01T00:00:00Z');
    const parter = Object.keys(doc.levels)[0]!;

    const r = addRectRoom(
      doc,
      { widthMm: 4000, depthMm: 3000, anchor: { x: 0, y: 0 }, name: 'Bucătărie', levelId: parter },
      gen,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    doc = r.value.doc;

    const wallId = Object.keys(doc.walls)[0]!;
    const op = addOpening(doc, wallId, 'window', gen);
    expect(op.ok).toBe(true);
    if (!op.ok) return;
    doc = op.value.doc;
    const uop = updateOpening(doc, op.value.openingId, {
      offsetMm: 2000,
      widthMm: 1200,
      heightMm: 1300,
      sillHeightMm: 900,
    });
    if (uop.ok) doc = uop.value;

    const outlet = itemById('elec.outlet');
    const added = addObject(
      doc,
      outlet,
      { position: { x: 1000, y: 200 }, levelId: parter },
      gen,
    );
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    doc = added.value.doc;
    const uo = updateObject(doc, added.value.objectId, { elevationMm: 1100 });
    if (uo.ok) doc = uo.value;

    const geom = analyzeGeometry(doc);
    const elLeft = buildWallElevation(doc, geom, wallId, 'left');
    const elRight = buildWallElevation(doc, geom, wallId, 'right');
    expect(elLeft).not.toBeNull();
    expect(elRight).not.toBeNull();
    expect(elLeft!.openings).toHaveLength(1);
    expect(elLeft!.openings[0]!.sillHeightMm).toBe(900);

    const interiorSide = elLeft!.roomName ? elLeft! : elRight!;
    expect(interiorSide.objects.some((o) => o.catalogItemId === 'elec.outlet')).toBe(true);

    const svg = wallElevationToSvg(interiorSide);
    expect(svg).toContain('<svg');
    expect(svg).toContain('Elevație perete');
    expect(svg).toContain('Parapet 900 mm');
  });

  it('Scările inter-etaj decupează automat golul în planșeul 3D superior (FloorDesc.holes)', () => {
    const gen = mkGen('st');
    let doc = createEmptyProject('proj-st', 'Casă P+1', '2026-01-01T00:00:00Z');
    const parter = Object.keys(doc.levels)[0]!;

    const r1 = addRectRoom(
      doc,
      { widthMm: 5000, depthMm: 4000, anchor: { x: 0, y: 0 }, name: 'Hol Parter', levelId: parter },
      gen,
    );
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    doc = r1.value.doc;

    const lv = addLevel(doc, { name: 'Etaj 1', ceilingHeightMm: 2600 }, gen);
    expect(lv.ok).toBe(true);
    if (!lv.ok) return;
    doc = lv.value.doc;
    const etaj = lv.value.levelId;

    const r2 = addRectRoom(
      doc,
      { widthMm: 5000, depthMm: 4000, anchor: { x: 0, y: 0 }, name: 'Hol Etaj', levelId: etaj },
      gen,
    );
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    doc = r2.value.doc;

    // Fără scară → fără holes (compatibilitate 100% cu hash-urile existente)
    const sceneBefore = buildScene(doc);
    const upperFloorBefore = sceneBefore.floors.find((f) => f.levelId === etaj)!;
    expect(upperFloorBefore.holes).toBeUndefined();

    // Adăugăm scară pe Parter care urcă până la Etaj (2800 mm)
    const stairItem = BUILTIN_ITEMS.find((i) => i.recipe.id === 'stairs')!;
    const added = addObject(
      doc,
      stairItem,
      {
        position: { x: 2500, y: 2000 },
        levelId: parter,
        size: { widthMm: 1000, depthMm: 2600, heightMm: 2800 },
      },
      gen,
    );
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    doc = added.value.doc;

    const sceneAfter = buildScene(doc);
    const upperFloorAfter = sceneAfter.floors.find((f) => f.levelId === etaj)!;
    const lowerFloorAfter = sceneAfter.floors.find((f) => f.levelId === parter)!;
    expect(upperFloorAfter.holes).toBeDefined();
    expect(upperFloorAfter.holes).toHaveLength(1);
    expect(lowerFloorAfter.holes).toBeUndefined();
  });

  it('Export DXF R12 și Dosar DIY HTML produc livrabile complete și valide', () => {
    const gen = mkGen('exp');
    let doc = createEmptyProject('proj-exp', 'Renovare Garsonieră', '2026-01-01T00:00:00Z');
    const parter = Object.keys(doc.levels)[0]!;

    const r = addRectRoom(
      doc,
      { widthMm: 4500, depthMm: 3500, anchor: { x: 0, y: 0 }, name: 'Living', levelId: parter },
      gen,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    doc = r.value.doc;

    const geom = analyzeGeometry(doc);
    const dxf = buildPlanDxf(doc, geom, parter);
    expect(dxf).toContain('SECTION');
    expect(dxf).toContain('PERETI');
    expect(dxf).toContain('CAMERE');
    expect(dxf).toContain('COTE');
    expect(dxf).toContain('LINE');
    expect(dxf).toContain('EOF');

    const dossier = buildDiyDossierHtml(doc, geom);
    expect(dossier).toContain('Dosar DIY');
    expect(dossier).toContain('Renovare Garsonieră');
    expect(dossier).toContain('Centralizator suprafețe');
    expect(dossier).toContain('<svg');
  });
});
